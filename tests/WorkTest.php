<?php
declare(strict_types=1);

use KocoUI\Http\HttpError;
use KocoUI\Work;

return static function (): void {
    TestCase::assertNull(Work::relative("a\0b"), 'nul');
    TestCase::assertNull(Work::relative('/etc/passwd'), 'absolute');
    TestCase::assertNull(Work::relative('..'), 'dotdot');
    TestCase::assertNull(Work::relative('notes/../../etc/passwd'), 'traversal');
    TestCase::assertNull(Work::relative('a//b'), 'empty segment');
    TestCase::assertNull(Work::relative('a/./b'), 'dot segment');
    TestCase::assertSame('', Work::relative(''), 'root relative');
    TestCase::assertSame('notes/today.md', Work::relative('notes/today.md'), 'nested relative');

    $root = Work::root();
    TestCase::assertTrue(is_string($root) && $root !== '', 'work root configured');
    if (!is_string($root)) {
        return;
    }

    mkdir($root . '/notes');
    file_put_contents($root . '/notes/today.md', 'hello');
    file_put_contents($root . '/page.html', '<p>x</p>');
    file_put_contents($root . '/b.txt', 'bee');
    file_put_contents($root . '/icon.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    TestCase::assertNull(Work::file('notes'), 'directory is not a file');
    TestCase::assertNull(Work::file('notes/../../etc/passwd'), 'file traversal');
    $md = Work::file('notes/today.md');
    TestCase::assertTrue(is_string($md) && str_ends_with($md, 'notes/today.md'), 'file inside root');
    $text = is_string($md) ? Work::readText($md) : null;
    TestCase::assertSame('hello', $text['text'] ?? null, 'text preview');
    TestCase::assertFalse($text['truncated'] ?? true, 'short text is complete');
    $html = Work::file('page.html');
    TestCase::assertTrue(is_string($html), 'html file resolves');
    TestCase::assertNull(is_string($html) ? Work::readText($html) : 'skip', 'html is not previewed as text');
    $svg = Work::file('icon.svg');
    TestCase::assertTrue(is_string($svg), 'svg file resolves');
    TestCase::assertNull(is_string($svg) ? Work::readText($svg) : 'skip', 'svg is not previewed as text');
    TestCase::assertFalse(Work::isText('icon.svg'), 'svg extension is not text');

    $list = Work::listing('');
    TestCase::assertSame('', $list['path'] ?? 'missing', 'listing root path');
    TestCase::assertSame($root, $list['absolute'] ?? '', 'listing absolute root');
    $names = array_map(static fn (array $row): string => $row['type'] . ':' . $row['name'], $list['entries'] ?? []);
    TestCase::assertSame(['dir:notes', 'file:b.txt', 'file:icon.svg', 'file:page.html'], $names, 'dirs first, then names');
    $htmlRow = null;
    $txtRow = null;
    $svgRow = null;
    $notesRow = null;
    foreach ($list['entries'] ?? [] as $row) {
        if ($row['name'] === 'page.html') {
            $htmlRow = $row;
        }
        if ($row['name'] === 'b.txt') {
            $txtRow = $row;
        }
        if ($row['name'] === 'icon.svg') {
            $svgRow = $row;
        }
        if ($row['name'] === 'notes') {
            $notesRow = $row;
        }
    }
    TestCase::assertFalse($htmlRow['text'] ?? true, 'html row is not text');
    TestCase::assertSame('html', $htmlRow['kind'] ?? '', 'html kind');
    TestCase::assertTrue(($htmlRow['previewable'] ?? false) === true, 'html is previewable');
    TestCase::assertFalse($htmlRow['oversized'] ?? true, 'small html is not oversized');
    TestCase::assertTrue(($txtRow['text'] ?? false) === true, 'txt row is text');
    TestCase::assertTrue(($txtRow['previewable'] ?? false) === true, 'txt is previewable');
    TestCase::assertTrue(str_ends_with((string) ($txtRow['absolute'] ?? ''), 'b.txt'), 'file absolute path');
    TestCase::assertSame('image', $svgRow['kind'] ?? '', 'svg kind is image');
    TestCase::assertTrue(($svgRow['previewable'] ?? false) === true, 'svg is previewable as image');
    TestCase::assertTrue(str_ends_with((string) ($notesRow['absolute'] ?? ''), 'notes'), 'dir absolute path');
    TestCase::assertFalse($list['truncated'] ?? true, 'listing not truncated');
    TestCase::assertSame(0, $list['offset'] ?? -1, 'listing offset');
    TestCase::assertSame(Work::LIST_LIMIT, $list['limit'] ?? -1, 'listing limit');
    TestCase::assertSame(4, $list['total'] ?? -1, 'listing total');
    TestCase::assertNull(Work::listing('missing'), 'missing folder');

    $bulk = $root . '/bulk';
    mkdir($bulk);
    for ($i = 0; $i < Work::LIST_LIMIT + 5; $i++) {
        file_put_contents($bulk . '/f' . str_pad((string) $i, 3, '0', STR_PAD_LEFT) . '.txt', 'x');
    }
    $page1 = Work::listing('bulk');
    TestCase::assertSame(Work::LIST_LIMIT + 5, $page1['total'] ?? -1, 'bulk total');
    TestCase::assertTrue($page1['truncated'] ?? false, 'bulk truncated');
    TestCase::assertSame(Work::LIST_LIMIT, count($page1['entries'] ?? []), 'bulk page size');
    TestCase::assertSame('file:f000.txt', ($page1['entries'][0]['type'] ?? '') . ':' . ($page1['entries'][0]['name'] ?? ''), 'bulk first');
    $page2 = Work::listing('bulk', Work::LIST_LIMIT);
    TestCase::assertSame(5, count($page2['entries'] ?? []), 'bulk remainder');
    TestCase::assertFalse($page2['truncated'] ?? true, 'bulk last page');
    TestCase::assertSame(Work::LIST_LIMIT, $page2['offset'] ?? -1, 'bulk page2 offset');
    TestCase::assertSame('file:f050.txt', ($page2['entries'][0]['type'] ?? '') . ':' . ($page2['entries'][0]['name'] ?? ''), 'bulk page2 first');
    foreach (scandir($bulk) ?: [] as $name) {
        if ($name === '.' || $name === '..') {
            continue;
        }
        unlink($bulk . '/' . $name);
    }
    rmdir($bulk);

    kocoui_write_config(['files' => ['work_preview_max_mb' => 0]]);
    TestCase::assertFalse(Work::withinPreviewLimit(1), 'zero max blocks preview');
    TestCase::assertNull(Work::readText($md), 'oversize text not previewed');
    $blocked = Work::listing('');
    $blockedTxt = null;
    foreach ($blocked['entries'] ?? [] as $row) {
        if ($row['name'] === 'b.txt') {
            $blockedTxt = $row;
        }
    }
    TestCase::assertFalse($blockedTxt['previewable'] ?? true, 'listing marks oversize not previewable');
    kocoui_write_config();

    $outside = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'kocoui-work-out-' . getmypid() . '.txt';
    file_put_contents($outside, 'nope');
    $link = $root . '/escape.txt';
    if (@symlink($outside, $link)) {
        TestCase::assertNull(Work::file('escape.txt'), 'symlink escape');
        $linked = Work::listing('');
        $escape = null;
        foreach ($linked['entries'] ?? [] as $row) {
            if ($row['name'] === 'escape.txt') {
                $escape = $row;
            }
        }
        TestCase::assertSame('link', $escape['type'] ?? '', 'symlink is not opened');
        unlink($link);
    } else {
        echo "skip  work symlink escape\n";
    }
    unlink($outside);

    $code = static function (callable $fn): string {
        try {
            $fn();
        } catch (HttpError $e) {
            return $e->errorCode;
        }
        return '';
    };

    TestCase::assertNull(Work::entryName(''), 'empty name');
    TestCase::assertNull(Work::entryName('..'), 'dotdot name');
    TestCase::assertNull(Work::entryName('a/b'), 'slash name');
    TestCase::assertNull(Work::entryName("a\nb"), 'control name');
    TestCase::assertNull(Work::entryName('.kocoui-tmp-x'), 'temp prefix name');
    TestCase::assertSame('notes.md', Work::entryName('notes.md'), 'plain name');
    TestCase::assertTrue(Work::isText('LICENSE'), 'extensionless file is text');
    TestCase::assertFalse(Work::isText('archive.tar.gz'), 'gz is not text');
    TestCase::assertFalse(Work::isText('pixel.bin'), 'unknown extension is not text');

    TestCase::assertSame('not_found', $code(static fn () => Work::createDirectory('missing/child')), 'mkdir parent missing');
    TestCase::assertSame('invalid_input', $code(static fn () => Work::createDirectory('../outside')), 'mkdir traversal');
    TestCase::assertSame('invalid_input', $code(static fn () => Work::deleteEntry('')), 'root delete refused');
    TestCase::assertSame('invalid_input', $code(static fn () => Work::deleteEntry('..')), 'delete traversal');

    $made = Work::createDirectory('fresh');
    TestCase::assertSame('fresh', $made['path'] ?? '', 'mkdir');
    TestCase::assertSame('work_exists', $code(static fn () => Work::createDirectory('fresh')), 'mkdir exists');

    $created = Work::createFile('fresh/a.txt', 'alpha');
    TestCase::assertSame('fresh/a.txt', $created['path'] ?? '', 'create file');
    $read = Work::readText((string) Work::file('fresh/a.txt'));
    TestCase::assertTrue(($read['editable'] ?? false) === true, 'created file editable');
    TestCase::assertTrue(($read['complete'] ?? false) === true, 'created file complete');
    TestCase::assertSame($created['sha256'] ?? '', $read['sha256'] ?? '', 'sha matches');
    TestCase::assertSame('work_conflict', $code(static fn () => Work::saveText('fresh/a.txt', 'beta', str_repeat('ab', 32), false)), 'hash mismatch');
    $saved = Work::saveText('fresh/a.txt', 'beta', (string) ($read['sha256'] ?? ''), false);
    TestCase::assertSame('beta', Work::readText((string) Work::file('fresh/a.txt'))['text'] ?? '', 'saved text');
    TestCase::assertSame(hash('sha256', 'beta'), $saved['sha256'] ?? '', 'save returns new sha');
    Work::saveText('fresh/a.txt', 'gamma', 'nope', true);
    TestCase::assertSame('gamma', Work::readText((string) Work::file('fresh/a.txt'))['text'] ?? '', 'force overwrite');

    file_put_contents($root . '/.kocoui-tmp-secret', 'hidden');
    $hidden = Work::listing('');
    $hiddenNames = array_map(static fn (array $row): string => $row['name'], $hidden['entries'] ?? []);
    TestCase::assertFalse(in_array('.kocoui-tmp-secret', $hiddenNames, true), 'temp names hidden');
    @unlink($root . '/.kocoui-tmp-secret');

    TestCase::assertSame('invalid_input', $code(static fn () => Work::renameEntry('fresh/a.txt', '../x')), 'rename traversal');
    TestCase::assertSame('invalid_input', $code(static fn () => Work::renameEntry('fresh/a.txt', '..')), 'rename dotdot');
    $renamed = Work::renameEntry('fresh/a.txt', 'moved.txt');
    TestCase::assertSame('fresh/moved.txt', $renamed['path'] ?? '', 'rename');

    $moved = Work::moveEntry('fresh/moved.txt', '');
    TestCase::assertSame('moved.txt', $moved['path'] ?? '', 'move to root');
    TestCase::assertNull(Work::file('fresh/moved.txt'), 'moved file left the folder');
    $copied = Work::copyEntry('moved.txt', 'fresh', 'moved-copy.txt');
    TestCase::assertSame('fresh/moved-copy.txt', $copied['path'] ?? '', 'copy with a new name');
    TestCase::assertSame('gamma', Work::readText((string) Work::file('fresh/moved-copy.txt'))['text'] ?? '', 'copy keeps bytes');
    TestCase::assertSame('work_exists', $code(static fn () => Work::copyEntry('moved.txt', '', null)), 'copy onto itself');

    $mem = fopen('php://memory', 'r+');
    fwrite($mem, 'xyz');
    rewind($mem);
    $uploaded = Work::writeUpload('fresh', 'up.txt', $mem, 100);
    fclose($mem);
    TestCase::assertSame('fresh/up.txt', $uploaded['path'] ?? '', 'upload path');
    TestCase::assertSame(3, $uploaded['size'] ?? 0, 'upload size');
    $big = fopen('php://memory', 'r+');
    fwrite($big, 'abcdef');
    rewind($big);
    TestCase::assertSame('file_too_large', $code(static fn () => Work::writeUpload('', 'too-big.txt', $big, 3)), 'upload oversize');
    fclose($big);
    TestCase::assertNull(Work::file('too-big.txt'), 'oversize upload is not kept');

    Work::createDirectory('fresh/nested');
    file_put_contents($root . '/fresh/nested/keep.txt', 'keep');
    file_put_contents($outside, 'nope');
    $linkInside = $root . '/fresh/nested/escape.txt';
    $linkOk = @symlink($outside, $linkInside);
    if ($linkOk) {
        TestCase::assertSame('work_link', $code(static fn () => Work::deleteEntry('fresh/nested')), 'symlink blocks delete');
        TestCase::assertTrue(is_file($root . '/fresh/nested/keep.txt'), 'delete stopped before removing files');
        unlink($linkInside);
    } else {
        echo "skip  work symlink delete\n";
    }
    TestCase::assertSame(['deleted' => true], Work::deleteEntry('fresh/nested'), 'delete folder');
    TestCase::assertNull(Work::directory('fresh/nested'), 'deleted folder is gone');
    @unlink($outside);

    kocoui_write_config(['files' => ['work_edit_max_mb' => 0]]);
    $locked = Work::readText((string) Work::file('b.txt'));
    TestCase::assertFalse($locked['editable'] ?? true, 'zero edit max is not editable');
    TestCase::assertSame('work_too_large', $code(static fn () => Work::saveText('b.txt', 'nope', (string) ($locked['sha256'] ?? ''), true)), 'oversize save refused');
    kocoui_write_config();

    kocoui_write_config(['files' => ['work_root' => '']]);
    TestCase::assertNull(Work::root(), 'empty config');
    TestCase::assertFalse(Work::enabled(), 'disabled when unset');
    kocoui_write_config();
};
