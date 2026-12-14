<?php
declare(strict_types=1);

use KocoUI\RunView;

return static function (): void {
    $view = RunView::fromHermes([
        'run_id' => 'run_1',
        'status' => 'failed',
        'error' => "provider down\nretry",
        'turn_exit_reason' => 'max_iterations_reached(60/60)',
        'partial' => true,
        'pending_steer' => '  try again  ',
        'url' => 'https://secret.example',
        'output' => 'partial text',
    ], 'fallback');
    TestCase::assertSame('run_1', $view['run_id'] ?? null, 'run id');
    TestCase::assertSame('provider down retry', $view['error'] ?? null, 'error is one line');
    TestCase::assertSame('max_iterations_reached(60/60)', $view['turn_exit_reason'] ?? null, 'reason');
    TestCase::assertTrue($view['partial'] ?? false, 'partial');
    TestCase::assertSame('try again', $view['pending_steer'] ?? null, 'steer trimmed');
    TestCase::assertTrue(!isset($view['url']), 'drops extra keys');
    TestCase::assertSame('partial text', $view['output'] ?? null, 'output kept');

    $clean = RunView::fromHermes([
        'status' => 'running',
        'pending_steer' => '   ',
        'partial' => 'yes',
        'turn_exit_reason' => "bad\x01reason",
        'admission_id' => 'adm_1',
        'execution_generation' => 2,
    ], 'run_2');
    TestCase::assertSame('run_2', $clean['run_id'] ?? null, 'fallback run id');
    TestCase::assertTrue(!isset($clean['pending_steer']), 'blank steer omitted');
    TestCase::assertTrue(!isset($clean['partial']), 'non-bool partial omitted');
    TestCase::assertTrue(!isset($clean['turn_exit_reason']), 'control character dropped');
    TestCase::assertTrue(!isset($clean['admission_id']), 'admission only on unknown');

    $lost = RunView::fromHermes([
        'status' => 'unknown',
        'admission_id' => 'adm_9',
        'execution_generation' => 4,
    ], 'run_9');
    TestCase::assertSame('adm_9', $lost['admission_id'] ?? null, 'admission id');
    TestCase::assertSame(4, $lost['execution_generation'] ?? null, 'generation');

    $bad = RunView::fromHermes([
        'status' => 'unknown',
        'admission_id' => '../etc',
        'execution_generation' => 4,
    ], 'run_9');
    TestCase::assertTrue(!isset($bad['admission_id']), 'rejects a path-like admission id');

    TestCase::assertSame('adm_ok', RunView::admissionId('adm_ok'), 'admission id');
    TestCase::assertNull(RunView::admissionId(''), 'empty admission id');
};
