<?php
declare(strict_types=1);

namespace KocoUI;

use KocoUI\Http\HttpError;

/**
 * One operator-configured directory the agent and the signed-in user share.
 * Paths from the browser are relative to that root. realpath must stay inside
 * it, and symlinks are not followed. Chat files stay on Files::resolve().
 */
final class Work
{
    /** Max entries returned per folder listing page (keeps the UI from flooding thumbs/requests). */
    public const LIST_LIMIT = 50;
    public const TEXT_LIMIT = 262144;
    public const NODE_LIMIT = 2000;
    public const TMP_PREFIX = '.kocoui-tmp-';

    /** Source files the in-app preview and editor may return. HTML and SVG are not included. */
    private const TEXT_EXTENSIONS = [
        'md', 'markdown', 'txt', 'text', 'log', 'csv', 'tsv',
        'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'conf', 'cfg',
        'css', 'scss', 'less',
        'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
        'php', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'kts', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs',
        'sql', 'sh', 'bash', 'zsh', 'ps1',
        'vue', 'svelte', 'rst', 'adoc',
        'gitignore', 'dockerignore', 'editorconfig',
    ];

    public static function enabled(): bool
    {
        return self::root() !== null;
    }

    /** Max bytes for in-app preview (text, media, thumbs). Download is unlimited. */
    public static function previewMaxBytes(): int
    {
        return max(0, (int) Config::get('files.work_preview_max_mb', 50)) * 1024 * 1024;
    }

    /** Max bytes the editor may load or save. Zero disables editing. */
    public static function editMaxBytes(): int
    {
        return max(0, (int) Config::get('files.work_edit_max_mb', 2)) * 1024 * 1024;
    }

    public static function withinPreviewLimit(int $size): bool
    {
        $max = self::previewMaxBytes();
        return $max === 0 ? false : $size <= $max;
    }

    /** Whether the UI may load an inline preview for this listing row. */
    public static function previewable(string $kind, bool $text, int $size): bool
    {
        if (!self::withinPreviewLimit($size)) {
            return false;
        }
        return $text || in_array($kind, ['image', 'audio', 'video', 'pdf', 'html'], true);
    }

    public static function root(): ?string
    {
        $configured = Config::get('files.work_root', '');
        if (!is_string($configured) || $configured === '') {
            return null;
        }
        $real = realpath($configured);
        if ($real === false || !is_dir($real) || !is_readable($real)) {
            return null;
        }
        return self::norm($real);
    }

    /** Empty string is the work root. Null means the path is not usable. */
    public static function relative(string $input): ?string
    {
        if ($input === '' || $input === '.') {
            return '';
        }
        if (strlen($input) > 1024 || str_contains($input, "\0") || str_contains($input, '\\') || str_starts_with($input, '/')) {
            return null;
        }
        foreach (explode('/', $input) as $part) {
            if ($part === '' || $part === '.' || $part === '..') {
                return null;
            }
        }
        return $input;
    }

    /** One path segment. Null means the name must be rejected, not rewritten. */
    public static function entryName(string $name): ?string
    {
        if ($name === '' || $name === '.' || $name === '..' || strlen($name) > 255) {
            return null;
        }
        if (str_contains($name, '/') || str_contains($name, '\\') || str_contains($name, "\0")) {
            return null;
        }
        if (preg_match('/[\x00-\x1F\x7F]/', $name) || str_starts_with($name, self::TMP_PREFIX)) {
            return null;
        }
        return $name;
    }

    public static function directory(string $input): ?string
    {
        $root = self::root();
        $rel = self::relative($input);
        if ($root === null || $rel === null) {
            return null;
        }
        $path = $rel === '' ? $root : $root . '/' . $rel;
        if (is_link($path) || !self::within($root, $path) || !is_dir($path)) {
            return null;
        }
        $real = realpath($path);
        return $real === false ? null : self::norm($real);
    }

    public static function file(string $input): ?string
    {
        $root = self::root();
        $rel = self::relative($input);
        if ($root === null || $rel === null || $rel === '') {
            return null;
        }
        $path = $root . '/' . $rel;
        if (is_link($path) || !self::within($root, $path) || !is_file($path) || !is_readable($path)) {
            return null;
        }
        $real = realpath($path);
        return $real === false ? null : self::norm($real);
    }

    public static function relativeOf(string $real): string
    {
        $root = self::root();
        $real = self::norm($real);
        if ($root === null || ($real !== $root && !str_starts_with($real, $root . '/'))) {
            return '';
        }
        return $real === $root ? '' : substr($real, strlen($root) + 1);
    }

    public static function isText(string $name): bool
    {
        $base = basename(str_replace('\\', '/', $name));
        if ($base === '' || $base === '.' || $base === '..') {
            return false;
        }
        $ext = strtolower(pathinfo($base, PATHINFO_EXTENSION));
        if ($ext === '') {
            return true;
        }
        return in_array($ext, self::TEXT_EXTENSIONS, true);
    }

    /**
     * @return array{text:string,truncated:bool,complete:bool,editable:bool,sha256:?string}|null
     */
    public static function readText(string $real): ?array
    {
        if (!self::isText($real)) {
            return null;
        }
        $size = (int) filesize($real);
        if (!self::withinPreviewLimit($size)) {
            return null;
        }
        $editMax = self::editMaxBytes();
        $wantFull = $editMax > 0 && $size <= $editMax;
        $fh = fopen($real, 'rb');
        if ($fh === false) {
            return null;
        }
        if ($wantFull) {
            $data = $size === 0 ? '' : fread($fh, $size);
            fclose($fh);
            if (!is_string($data) || strlen($data) !== $size || str_contains($data, "\0")) {
                return null;
            }
            if (!mb_check_encoding($data, 'UTF-8')) {
                $preview = mb_scrub(substr($data, 0, self::TEXT_LIMIT), 'UTF-8');
                return [
                    'text' => $preview,
                    'truncated' => strlen($data) > self::TEXT_LIMIT,
                    'complete' => false,
                    'editable' => false,
                    'sha256' => null,
                ];
            }
            return [
                'text' => $data,
                'truncated' => false,
                'complete' => true,
                'editable' => true,
                'sha256' => hash('sha256', $data),
            ];
        }
        $data = fread($fh, self::TEXT_LIMIT + 1);
        fclose($fh);
        if ($data === false || str_contains($data, "\0")) {
            return null;
        }
        $cut = strlen($data) > self::TEXT_LIMIT;
        if ($cut) {
            $data = substr($data, 0, self::TEXT_LIMIT);
        }
        if (!mb_check_encoding($data, 'UTF-8')) {
            $data = mb_scrub($data, 'UTF-8');
        }
        return [
            'text' => $data,
            'truncated' => $cut || $size > strlen($data),
            'complete' => false,
            'editable' => false,
            'sha256' => null,
        ];
    }

    /** @return array{path:string,type:string} */
    public static function createDirectory(string $input): array
    {
        $rel = self::requireRelative($input);
        if ($rel === '') {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        $name = self::entryName(self::baseName($rel)) ?? throw new HttpError(400, 'invalid_input', 'Invalid name');
        $parent = self::directory(self::parentRel($rel)) ?? throw new HttpError(404, 'not_found', 'Folder not found');
        $dest = $parent . '/' . $name;
        if (is_link($dest)) {
            throw new HttpError(409, 'work_link', 'A link is in the way');
        }
        if (file_exists($dest)) {
            throw new HttpError(409, 'work_exists', 'That name is already used');
        }
        if (!mkdir($dest, 0770)) {
            throw new HttpError(500, 'work_failed', 'Could not create the folder');
        }
        @chmod($dest, 0770);
        self::assertCreated($dest);
        return ['path' => $rel, 'type' => 'dir'];
    }

    /** @return array{path:string,type:string,sha256:string} */
    public static function createFile(string $input, string $text): array
    {
        self::assertTextBody($text);
        $rel = self::requireRelative($input);
        if ($rel === '') {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        $name = self::entryName(self::baseName($rel)) ?? throw new HttpError(400, 'invalid_input', 'Invalid name');
        $parent = self::directory(self::parentRel($rel)) ?? throw new HttpError(404, 'not_found', 'Folder not found');
        $dest = $parent . '/' . $name;
        if (is_link($dest)) {
            throw new HttpError(409, 'work_link', 'A link is in the way');
        }
        if (file_exists($dest)) {
            throw new HttpError(409, 'work_exists', 'That name is already used');
        }
        self::replaceFile($dest, $text);
        return ['path' => $rel, 'type' => 'file', 'sha256' => hash('sha256', $text)];
    }

    /** @return array{path:string,sha256:string} */
    public static function saveText(string $input, string $text, string $baseSha, bool $force): array
    {
        self::assertTextBody($text);
        $real = self::file($input) ?? throw new HttpError(404, 'not_found', 'File not found');
        if (!self::isText($real)) {
            throw new HttpError(415, 'not_text', 'This file cannot be edited as text');
        }
        $max = self::editMaxBytes();
        $size = (int) filesize($real);
        if ($max === 0 || $size > $max) {
            throw new HttpError(413, 'work_too_large', 'This file is too large to edit', ['max_bytes' => $max]);
        }
        if (!$force) {
            if (!preg_match('/^[a-f0-9]{64}$/', $baseSha)) {
                throw new HttpError(400, 'invalid_input', 'Invalid file version');
            }
            $current = hash_file('sha256', $real);
            if (!is_string($current) || !hash_equals($current, $baseSha)) {
                throw new HttpError(409, 'work_conflict', 'The file changed on disk');
            }
        }
        self::replaceFile($real, $text);
        return ['path' => self::relativeOf($real), 'sha256' => hash('sha256', $text)];
    }

    /** @return array{path:string,type:string} */
    public static function renameEntry(string $input, string $name): array
    {
        $name = self::entryName($name) ?? throw new HttpError(400, 'invalid_input', 'Invalid name');
        $rel = self::requireRelative($input);
        $node = self::node($rel) ?? throw new HttpError(404, 'not_found', 'Not found');
        $type = is_dir($node) ? 'dir' : 'file';
        $parentRel = self::parentRel($rel);
        $destRel = ($parentRel === '' ? '' : $parentRel . '/') . $name;
        if ($destRel === $rel) {
            return ['path' => $rel, 'type' => $type];
        }
        $dest = self::norm(dirname($node)) . '/' . $name;
        self::assertAbsent($dest);
        if (!@rename($node, $dest)) {
            throw new HttpError(500, 'work_failed', 'Could not rename');
        }
        @chmod($dest, $type === 'dir' ? 0770 : 0660);
        self::assertCreated($dest);
        return ['path' => $destRel, 'type' => $type];
    }

    /** @return array{path:string,type:string} */
    public static function moveEntry(string $input, string $to): array
    {
        return self::transfer($input, $to, null, false);
    }

    /** @return array{path:string,type:string} */
    public static function copyEntry(string $input, string $to, ?string $name = null): array
    {
        return self::transfer($input, $to, $name, true);
    }

    /** @return array{deleted:true} */
    public static function deleteEntry(string $input): array
    {
        $rel = self::requireRelative($input);
        if ($rel === '') {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        $node = self::node($rel) ?? throw new HttpError(404, 'not_found', 'Not found');
        $count = 0;
        self::assertTree($node, $count);
        $paths = [];
        self::collect($node, $paths);
        for ($i = count($paths) - 1; $i >= 0; $i--) {
            $path = $paths[$i];
            if (is_link($path) || !self::inside($path)) {
                throw new HttpError(409, 'work_link', 'A link is in the way');
            }
            $ok = is_dir($path) ? @rmdir($path) : @unlink($path);
            if (!$ok) {
                throw new HttpError(500, 'work_failed', 'Could not delete');
            }
        }
        return ['deleted' => true];
    }

    /**
     * @param resource $in
     * @return array{path:string,name:string,size:int}
     */
    public static function writeUpload(string $folderRel, string $name, $in, int $max): array
    {
        if (!is_resource($in)) {
            throw new HttpError(400, 'invalid_input', 'Invalid upload');
        }
        $name = self::entryName($name) ?? throw new HttpError(400, 'invalid_input', 'Invalid name');
        $dir = self::directory($folderRel) ?? throw new HttpError(404, 'not_found', 'Folder not found');
        $dest = $dir . '/' . $name;
        self::assertAbsent($dest);
        $tmp = $dir . '/' . self::TMP_PREFIX . bin2hex(random_bytes(8));
        $out = fopen($tmp, 'xb');
        if ($out === false) {
            throw new HttpError(500, 'work_failed', 'Could not store the file');
        }
        $size = 0;
        try {
            while (!feof($in)) {
                $chunk = fread($in, 1 << 20);
                if ($chunk === false) {
                    break;
                }
                if ($chunk === '') {
                    continue;
                }
                $size += strlen($chunk);
                if ($size > $max) {
                    throw new HttpError(413, 'file_too_large', 'File exceeds the upload limit', ['max_bytes' => $max]);
                }
                if (fwrite($out, $chunk) === false) {
                    throw new HttpError(500, 'work_failed', 'Could not store the file');
                }
            }
        } catch (HttpError $e) {
            fclose($out);
            @unlink($tmp);
            throw $e;
        }
        fclose($out);
        @chmod($tmp, 0660);
        if (!@rename($tmp, $dest)) {
            @unlink($tmp);
            throw new HttpError(500, 'work_failed', 'Could not store the file');
        }
        @chmod($dest, 0660);
        self::assertCreated($dest);
        $rel = self::relativeOf($dest);
        return ['path' => $rel, 'name' => $name, 'size' => $size];
    }

    /**
     * @return array{
     *   path:string,
     *   absolute:string,
     *   entries:list<array<string,mixed>>,
     *   truncated:bool,
     *   offset:int,
     *   limit:int,
     *   total:int
     * }|null
     */
    public static function listing(string $input, int $offset = 0): ?array
    {
        $rel = self::relative($input);
        $dir = self::directory($input);
        if ($rel === null || $dir === null) {
            return null;
        }
        $names = scandir($dir);
        if ($names === false) {
            return null;
        }
        $entries = [];
        foreach ($names as $name) {
            if ($name === '.' || $name === '..' || str_starts_with($name, self::TMP_PREFIX)) {
                continue;
            }
            $path = $dir . '/' . $name;
            $child = $rel === '' ? $name : $rel . '/' . $name;
            if (is_link($path)) {
                $entries[] = ['name' => $name, 'type' => 'link', 'path' => $child];
                continue;
            }
            if (is_dir($path)) {
                $realDir = realpath($path);
                $entries[] = [
                    'name' => $name,
                    'type' => 'dir',
                    'path' => $child,
                    'absolute' => $realDir === false ? '' : self::norm($realDir),
                ];
                continue;
            }
            if (!is_file($path) || !is_readable($path)) {
                continue;
            }
            $mime = Files::mime($path);
            $kind = Files::kind($mime);
            $size = (int) filesize($path);
            $text = self::isText($name);
            $realFile = realpath($path);
            $row = [
                'name' => $name,
                'type' => 'file',
                'path' => $child,
                'absolute' => $realFile === false ? '' : self::norm($realFile),
                'size' => $size,
                'mime' => $mime,
                'kind' => $kind,
                'modified' => (int) filemtime($path),
                'text' => $text,
                'oversized' => !self::withinPreviewLimit($size),
                'previewable' => self::previewable($kind, $text, $size),
                'url' => '/api/work/file?path=' . rawurlencode($child),
            ];
            if (Files::thumbable($mime) && self::withinPreviewLimit($size)) {
                $row['thumb'] = '/api/work/thumb?path=' . rawurlencode($child);
            }
            $entries[] = $row;
        }
        usort($entries, static function (array $a, array $b): int {
            $rank = static fn (array $row): int => $row['type'] === 'dir' ? 0 : 1;
            $byType = $rank($a) <=> $rank($b);
            return $byType !== 0 ? $byType : strnatcasecmp($a['name'], $b['name']);
        });
        $total = count($entries);
        $offset = max(0, min($offset, $total));
        $page = array_slice($entries, $offset, self::LIST_LIMIT);
        $next = $offset + count($page);
        return [
            'path' => $rel,
            'absolute' => $dir,
            'entries' => array_values($page),
            'truncated' => $next < $total,
            'offset' => $offset,
            'limit' => self::LIST_LIMIT,
            'total' => $total,
        ];
    }

    /** @return array{path:string,type:string} */
    private static function transfer(string $input, string $to, ?string $name, bool $copy): array
    {
        $rel = self::requireRelative($input);
        $toRel = self::relative($to);
        if ($toRel === null) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
        $node = self::node($rel) ?? throw new HttpError(404, 'not_found', 'Not found');
        $type = is_dir($node) ? 'dir' : 'file';
        if ($type === 'dir' && ($toRel === $rel || str_starts_with($toRel, $rel . '/'))) {
            throw new HttpError(400, 'invalid_input', 'Cannot put a folder inside itself');
        }
        $destDir = self::directory($toRel) ?? throw new HttpError(404, 'not_found', 'Folder not found');
        $destName = $name === null ? self::baseName($rel) : $name;
        $destName = self::entryName($destName) ?? throw new HttpError(400, 'invalid_input', 'Invalid name');
        $destRel = ($toRel === '' ? '' : $toRel . '/') . $destName;
        if ($destRel === $rel) {
            if ($copy) {
                throw new HttpError(409, 'work_exists', 'That name is already used');
            }
            return ['path' => $rel, 'type' => $type];
        }
        $dest = $destDir . '/' . $destName;
        self::assertAbsent($dest);
        if ($copy) {
            $count = 0;
            self::assertTree($node, $count);
            try {
                self::copyTree($node, $dest);
            } catch (HttpError $e) {
                if (file_exists($dest) || is_link($dest)) {
                    $paths = [];
                    if (!is_link($dest) && self::inside($dest)) {
                        self::collect($dest, $paths);
                        for ($i = count($paths) - 1; $i >= 0; $i--) {
                            is_dir($paths[$i]) ? @rmdir($paths[$i]) : @unlink($paths[$i]);
                        }
                    }
                }
                throw $e;
            }
        } elseif (!@rename($node, $dest)) {
            throw new HttpError(500, 'work_failed', 'Could not move');
        }
        @chmod($dest, $type === 'dir' ? 0770 : 0660);
        self::assertCreated($dest);
        return ['path' => $destRel, 'type' => $type];
    }

    private static function copyTree(string $src, string $dest): void
    {
        if (is_link($src) || is_link($dest)) {
            throw new HttpError(409, 'work_link', 'A link is in the way');
        }
        if (is_dir($src)) {
            if (!mkdir($dest, 0770)) {
                throw new HttpError(500, 'work_failed', 'Could not copy');
            }
            @chmod($dest, 0770);
            $names = scandir($src);
            if ($names === false) {
                throw new HttpError(500, 'work_failed', 'Could not copy');
            }
            foreach ($names as $name) {
                if ($name === '.' || $name === '..') {
                    continue;
                }
                self::copyTree($src . '/' . $name, $dest . '/' . $name);
            }
            return;
        }
        if (!is_file($src) || !@copy($src, $dest)) {
            throw new HttpError(500, 'work_failed', 'Could not copy');
        }
        @chmod($dest, 0660);
    }

    private static function assertTree(string $path, int &$count): void
    {
        if (is_link($path)) {
            throw new HttpError(409, 'work_link', 'A link is in the way');
        }
        $count++;
        if ($count > self::NODE_LIMIT) {
            throw new HttpError(413, 'work_too_many', 'That folder has too many entries');
        }
        if (is_dir($path)) {
            $names = scandir($path);
            if ($names === false) {
                throw new HttpError(500, 'work_failed', 'Could not read the folder');
            }
            foreach ($names as $name) {
                if ($name === '.' || $name === '..') {
                    continue;
                }
                self::assertTree($path . '/' . $name, $count);
            }
            return;
        }
        if (!is_file($path)) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
    }

    /** @param list<string> $out */
    private static function collect(string $path, array &$out): void
    {
        $out[] = $path;
        if (!is_dir($path) || is_link($path)) {
            return;
        }
        $names = scandir($path) ?: [];
        foreach ($names as $name) {
            if ($name === '.' || $name === '..') {
                continue;
            }
            self::collect($path . '/' . $name, $out);
        }
    }

    private static function replaceFile(string $dest, string $data): void
    {
        if (is_link($dest)) {
            throw new HttpError(409, 'work_link', 'A link is in the way');
        }
        $dir = self::norm(dirname($dest));
        $tmp = $dir . '/' . self::TMP_PREFIX . bin2hex(random_bytes(8));
        if (file_put_contents($tmp, $data, LOCK_EX) === false) {
            throw new HttpError(500, 'work_failed', 'Could not write the file');
        }
        @chmod($tmp, 0660);
        if (PHP_OS_FAMILY === 'Windows' && is_file($dest) && !is_link($dest) && !@unlink($dest)) {
            @unlink($tmp);
            throw new HttpError(500, 'work_failed', 'Could not write the file');
        }
        if (!@rename($tmp, $dest)) {
            @unlink($tmp);
            throw new HttpError(500, 'work_failed', 'Could not write the file');
        }
        @chmod($dest, 0660);
        self::assertCreated($dest);
    }

    private static function assertTextBody(string $text): void
    {
        if (str_contains($text, "\0") || !mb_check_encoding($text, 'UTF-8')) {
            throw new HttpError(400, 'invalid_input', 'Invalid text');
        }
        $max = self::editMaxBytes();
        if ($max === 0 || strlen($text) > $max) {
            throw new HttpError(413, 'work_too_large', 'This file is too large to edit', ['max_bytes' => $max]);
        }
    }

    private static function assertAbsent(string $dest): void
    {
        if (is_link($dest)) {
            throw new HttpError(409, 'work_link', 'A link is in the way');
        }
        if (file_exists($dest)) {
            throw new HttpError(409, 'work_exists', 'That name is already used');
        }
    }

    private static function assertCreated(string $dest): void
    {
        $real = realpath($dest);
        if ($real === false || is_link($dest) || !self::inside($real)) {
            throw new HttpError(400, 'invalid_input', 'Invalid path');
        }
    }

    private static function requireRelative(string $input): string
    {
        if (self::root() === null) {
            throw new HttpError(503, 'work_unavailable', 'The work directory is not set up');
        }
        return self::relative($input) ?? throw new HttpError(400, 'invalid_input', 'Invalid path');
    }

    private static function node(string $rel): ?string
    {
        if ($rel === '') {
            return null;
        }
        return self::file($rel) ?? self::directory($rel);
    }

    private static function parentRel(string $rel): string
    {
        $slash = strrpos($rel, '/');
        return $slash === false ? '' : substr($rel, 0, $slash);
    }

    private static function baseName(string $rel): string
    {
        $slash = strrpos($rel, '/');
        return $slash === false ? $rel : substr($rel, $slash + 1);
    }

    private static function inside(string $real): bool
    {
        $root = self::root();
        if ($root === null) {
            return false;
        }
        $real = self::norm($real);
        return $real === $root || str_starts_with($real, $root . '/');
    }

    private static function within(string $root, string $path): bool
    {
        $root = self::norm($root);
        $path = self::norm($path);
        if ($path !== $root && !str_starts_with($path, $root . '/')) {
            return false;
        }
        if (is_link($root)) {
            return false;
        }
        $acc = $root;
        if ($path !== $root) {
            foreach (explode('/', substr($path, strlen($root) + 1)) as $part) {
                if ($part === '' || $part === '.' || $part === '..') {
                    return false;
                }
                $acc .= '/' . $part;
                if (is_link($acc) || !file_exists($acc)) {
                    return false;
                }
            }
        }
        $real = realpath($path);
        if ($real === false) {
            return false;
        }
        $real = self::norm($real);
        return $real === $root || str_starts_with($real, $root . '/');
    }

    private static function norm(string $path): string
    {
        $path = str_replace('\\', '/', $path);
        return strlen($path) > 1 ? rtrim($path, '/') : $path;
    }
}
