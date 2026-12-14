<?php
declare(strict_types=1);

use KocoUI\Gateway;

return static function (): void {
    TestCase::assertSame(1700000000, Gateway::acceptRestartedAt("1700000000\n"), 'finish time');
    TestCase::assertSame(0, Gateway::acceptRestartedAt('0'), 'zero');
    TestCase::assertSame(0, Gateway::acceptRestartedAt('1700000000 extra'), 'trailing text');
    TestCase::assertSame(0, Gateway::acceptRestartedAt("1700000000\nmore"), 'second line');
    TestCase::assertSame(0, Gateway::acceptRestartedAt('1e10'), 'exponent');
    TestCase::assertSame(0, Gateway::acceptRestartedAt('-1'), 'negative');
    TestCase::assertSame(0, Gateway::acceptRestartedAt(''), 'empty');
    TestCase::assertSame(0, Gateway::acceptRestartedAt(null), 'missing');
    TestCase::assertSame(0, Gateway::acceptRestartedAt(1700000000), 'non-string');
    TestCase::assertSame(180, Gateway::RESTART_WAIT_SECONDS, 'chat polls for three minutes');
};
