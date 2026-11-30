<?php
declare(strict_types=1);

namespace KocoUI\Controllers;

use KocoUI\Config;
use KocoUI\Files;
use KocoUI\Http\HttpError;
use KocoUI\Http\Request;
use KocoUI\Http\Response;
use KocoUI\Work;

final class WorkController
{
    public static function listing(Request $req): never
    {
        $rel = self::path($req);
        $offset = max(0, (int) ($req->query['offset'] ?? 0));
        $page = Work::listing($rel, $offset) ?? throw new HttpError(404, 'not_found', 'Folder not found');
        Response::json($page);
    }

    public static function file(Request $req): never
    {
        $rel = self::path($req);
        $real = Work::file($rel) ?? throw new HttpError(404, 'not_found', 'File not found');
        $mime = Files::mime($real);
        $wantDownload = ($req->query['download'] ?? '') === '1';
        $oversize = !Work::withinPreviewLimit((int) filesize($real));
        // HTML is inline only here (frameable /_work_html/), not via Files::inlineSafe for chat.
        $canInline = Files::inlineSafe($mime) || $mime === 'text/html';
        $download = $wantDownload || !$canInline || $oversize;
        $type = (!$download && $canInline) ? $mime : 'application/octet-stream';
        $location = match (true) {
            $mime === 'application/pdf' && !$download => '/_work_pdf/',
            $mime === 'text/html' && !$download => '/_work_html/',
            default => '/_work/',
        };
        $name = basename($real);
        $ascii = preg_replace('/[^\x20-\x7E]|["\\\\]/', '_', $name);
        $relative = Work::relativeOf($real);

        header_remove('Cache-Control');
        header('Content-Type: ' . $type);
        header(sprintf('Content-Disposition: %s; filename="%s"; filename*=UTF-8\'\'%s',
            $download ? 'attachment' : 'inline', $ascii, rawurlencode($name)));
        header('X-Accel-Redirect: ' . $location . implode('/', array_map('rawurlencode', explode('/', $relative))));
        exit;
    }

    public static function text(Request $req): never
    {
        $rel = self::path($req);
        $real = Work::file($rel) ?? throw new HttpError(404, 'not_found', 'File not found');
        $size = (int) filesize($real);
        if (!Work::withinPreviewLimit($size)) {
            throw new HttpError(413, 'preview_too_large', 'This file is too large to preview', [
                'max_bytes' => Work::previewMaxBytes(),
            ]);
        }
        $body = Work::readText($real) ?? throw new HttpError(415, 'not_text', 'This file cannot be previewed as text');
        Response::json($body);
    }

    public static function thumb(Request $req): never
    {
        $rel = self::path($req);
        $real = Work::file($rel) ?? throw new HttpError(404, 'not_found', 'File not found');
        if (!Work::withinPreviewLimit((int) filesize($real))) {
            throw new HttpError(413, 'preview_too_large', 'This file is too large to preview', [
                'max_bytes' => Work::previewMaxBytes(),
            ]);
        }
        $width = (int) ($req->query['w'] ?? 480);
        if (!Files::thumbable(Files::mime($real))) {
            throw new HttpError(415, 'no_thumbnail', 'No thumbnail for this file type');
        }
        Files::sendThumbnail($real, $width, '/_work/', Work::relativeOf($real));
    }

    public static function mkdir(Request $req): never
    {
        self::requireWork();
        Response::json(Work::createDirectory(self::jsonPath($req)), 201);
    }

    public static function createFile(Request $req): never
    {
        self::requireWork();
        $json = $req->json();
        $text = $json['text'] ?? '';
        if (!is_string($text)) {
            throw new HttpError(400, 'invalid_input', 'Invalid text');
        }
        Response::json(Work::createFile(self::jsonPath($req, $json), $text), 201);
    }

    public static function saveText(Request $req): never
    {
        self::requireWork();
        $json = $req->json();
        $text = $json['text'] ?? null;
        $sha = $json['base_sha256'] ?? '';
        if (!is_string($text) || !is_string($sha)) {
            throw new HttpError(400, 'invalid_input', 'Invalid text');
        }
        $force = ($json['force'] ?? false) === true;
        Response::json(Work::saveText(self::jsonPath($req, $json), $text, $sha, $force));
    }

    public static function rename(Request $req): never
    {
        self::requireWork();
        $json = $req->json();
        $name = $json['name'] ?? null;
        if (!is_string($name)) {
            throw new HttpError(400, 'invalid_input', 'Invalid name');
        }
        Response::json(Work::renameEntry(self::jsonPath($req, $json), $name));
    }

    public static function move(Request $req): never
    {
        self::requireWork();
        $json = $req->json();
        Response::json(Work::moveEntry(self::jsonPath($req, $json), self::jsonTo($json)));
    }

    public static function copy(Request $req): never
    {
        self::requireWork();
        $json = $req->json();
        $name = $json['name'] ?? null;
        if ($name !== null && !is_string($name)) {
            throw new HttpError(400, 'invalid_input', 'Invalid name');
        }
        Response::json(Work::copyEntry(self::jsonPath($req, $json), self::jsonTo($json), $name));
    }

    public static function delete(Request $req): never
    {
        self::requireWork();
        Response::json(Work::deleteEntry(self::jsonPath($req)));
    }

    /** Raw body, same as chat uploads, so PHP file_uploads stays off. */
    public static function upload(Request $req): never
    {
        self::requireWork();
        $raw = $req->query['path'] ?? '';
        if (!is_string($raw)) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        $folder = Work::relative($raw) ?? throw new HttpError(400, 'invalid_input', 'Invalid path');
        $name = Files::sanitizeName(rawurldecode($req->header('X-File-Name') ?? ''));
        $max = max(1, (int) Config::get('files.max_upload_mb', 50)) * 1024 * 1024;
        $length = (int) ($_SERVER['CONTENT_LENGTH'] ?? -1);
        if ($length > $max) {
            throw new HttpError(413, 'file_too_large', 'File exceeds the upload limit', ['max_bytes' => $max]);
        }
        $in = fopen('php://input', 'rb');
        if ($in === false) {
            throw new HttpError(400, 'invalid_input', 'Invalid upload');
        }
        try {
            $saved = Work::writeUpload($folder, $name, $in, $max);
        } finally {
            fclose($in);
        }
        Response::json($saved, 201);
    }

    private static function path(Request $req): string
    {
        if (Work::root() === null) {
            throw new HttpError(503, 'work_unavailable', 'The work directory is not set up');
        }
        $raw = $req->query['path'] ?? '';
        if (!is_string($raw)) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        return Work::relative($raw) ?? throw new HttpError(400, 'invalid_input', 'Invalid path');
    }

    private static function requireWork(): void
    {
        if (Work::root() === null) {
            throw new HttpError(503, 'work_unavailable', 'The work directory is not set up');
        }
    }

    /** @param array<string, mixed>|null $json */
    private static function jsonPath(Request $req, ?array $json = null): string
    {
        $json ??= $req->json();
        $raw = $json['path'] ?? null;
        if (!is_string($raw)) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        return Work::relative($raw) ?? throw new HttpError(400, 'invalid_input', 'Invalid path');
    }

    /** @param array<string, mixed> $json */
    private static function jsonTo(array $json): string
    {
        $raw = $json['to'] ?? null;
        if (!is_string($raw)) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        return Work::relative($raw) ?? throw new HttpError(400, 'invalid_input', 'Invalid path');
    }
}
