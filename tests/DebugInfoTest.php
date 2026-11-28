<?php
declare(strict_types=1);

use KocoUI\Hermes\HermesClient;
use KocoUI\Http\Request;

return static function (): void {
    $public = Request::fake('GET', '/api/capabilities', [], ['SERVER_ADDR' => '203.0.113.10']);
    TestCase::assertSame('203.0.113.10', $public->serverAddress(), 'public ipv4');

    $v6 = Request::fake('GET', '/api/capabilities', [], ['SERVER_ADDR' => '2001:db8::1']);
    TestCase::assertSame('2001:db8::1', $v6->serverAddress(), 'public ipv6');

    $loop = Request::fake('GET', '/api/capabilities', [], ['SERVER_ADDR' => '127.0.0.1']);
    TestCase::assertNull($loop->serverAddress(), 'ipv4 loopback');

    $loop6 = Request::fake('GET', '/api/capabilities', [], ['SERVER_ADDR' => '::1']);
    TestCase::assertNull($loop6->serverAddress(), 'ipv6 loopback');

    $missing = Request::fake('GET', '/api/capabilities', [], []);
    TestCase::assertNull($missing->serverAddress(), 'missing address');

    $host = Request::fake('GET', '/api/capabilities', [], ['SERVER_ADDR' => 'ui.example.com']);
    TestCase::assertNull($host->serverAddress(), 'hostname rejected');

    TestCase::assertSame('0.23.5', HermesClient::acceptVersion('0.23.5'), 'base version');
    TestCase::assertSame('0.23.5-rc1', HermesClient::acceptVersion('0.23.5-rc1'), 'pre-release');
    TestCase::assertSame('0.22.5+canary', HermesClient::acceptVersion('0.22.5+canary'), 'build suffix');
    TestCase::assertNull(HermesClient::acceptVersion('v0.23.5'), 'leading v');
    TestCase::assertNull(HermesClient::acceptVersion(str_repeat('1', 33)), 'too long');
    TestCase::assertNull(HermesClient::acceptVersion('<script>'), 'markup');
    TestCase::assertNull(HermesClient::acceptVersion(null), 'missing');

    TestCase::assertNull((new HermesClient())->version(), 'down gateway');
};
