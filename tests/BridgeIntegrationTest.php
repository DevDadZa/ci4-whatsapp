<?php
/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
declare(strict_types=1);
namespace DevDad\WhatsApp\Tests;
use PHPUnit\Framework\TestCase;
use DevDad\WhatsApp\{Client, CurlTransport, WhatsAppException};
use DevDad\WhatsApp\Config\WhatsApp;
final class BridgeIntegrationTest extends TestCase
{
    private static array $fixtures = [];
    public static function setUpBeforeClass(): void
    {
        foreach (['qr', 'connected', 'errors'] as $mode) {
            $socket = stream_socket_server('tcp://127.0.0.1:0', $errno, $error); $address = stream_socket_get_name($socket, false); fclose($socket);
            $port = (int) substr(strrchr($address, ':'), 1);
            $log = tempnam(sys_get_temp_dir(), 'wa-fixture-'); $pipes = []; $env = getenv(); $env['FIXTURE_PORT'] = (string) $port; $env['FIXTURE_MODE'] = $mode;
            $process = proc_open(['node', dirname(__DIR__) . '/bridge/test/fixture.mjs'], [0 => ['pipe', 'r'], 1 => ['file', $log, 'a'], 2 => ['file', $log, 'a']], $pipes, null, $env);
            if (!is_resource($process)) { throw new \RuntimeException('Node 24 is required for integration tests.'); }
            fclose($pipes[0]);
            self::$fixtures[$mode] = [$process, $log, $port];
            $ready = false;
            for ($i = 0; $i < 100; $i++) { $output = file_get_contents($log); if (str_contains($output, 'READY')) { $ready = true; break; } usleep(50000); }
            if (!$ready) { $error = file_get_contents($log); self::tearDownAfterClass(); throw new \RuntimeException('Fixture did not start: ' . $error); }
        }
    }
    public static function tearDownAfterClass(): void
    { foreach (self::$fixtures as [$process, $log]) { proc_terminate($process); proc_close($process); @unlink($log); } self::$fixtures = []; }
    private function client(string $mode, ?string $key = null): Client
    {
        $config = new WhatsApp(); $config->bridgeUrl = 'http://127.0.0.1:' . self::$fixtures[$mode][2]; $config->apiKey = $key ?? str_repeat('T', 48); $config->allowedNumbers = ['27821234567'];
        return new Client($config, new CurlTransport($config));
    }
    public function testQrLifecycleAcrossRealHttp(): void
    {
        $client = $this->client('qr'); self::assertSame('idle', $client->status()['state']);
        self::assertSame('qr', $client->connect()['state']); $qr = $client->qr(); self::assertStringStartsWith('data:image/png;base64,iVBOR', $qr['dataUrl']);
        self::assertSame('idle', $client->logout()['state']);
    }
    public function testTextAndDocumentCrossPhpToNodeOverHttp(): void
    {
        $client = $this->client('connected'); $client->connect(); self::assertSame('connected', $client->status()['state']);
        self::assertSame('offline-text', $client->sendText('27821234567', 'Hello from PHP')['messageId']);
        $file = tempnam(sys_get_temp_dir(), 'wa-http-doc-'); file_put_contents($file, 'offline document');
        try { self::assertSame('offline-document', $client->sendDocument('27821234567', $file, 'Test.txt')['messageId']); } finally { unlink($file); }
    }
    public function testBadKeyReturnsSanitizedException(): void
    {
        try { $this->client('qr', str_repeat('Z', 48))->status(); self::fail('Must reject bad key'); }
        catch (WhatsAppException $e) { self::assertSame(401, $e->httpStatus); self::assertStringNotContainsString(str_repeat('Z', 48), $e->getMessage()); self::assertFalse($e->outcomeUnknown); }
    }
    public function testMissingQrIsAnExplicitSafeError(): void
    { $this->expectException(WhatsAppException::class); $this->expectExceptionMessage('qr_unavailable'); $client = $this->client('connected'); $client->connect(); $client->qr(); }
    public function testMaximumDocumentCrossesRealHttpWithoutOverflow(): void
    {
        $client = $this->client('connected'); $client->connect();
        $file = tempnam(sys_get_temp_dir(), 'wa-max-doc-'); file_put_contents($file, str_repeat('a', 5 * 1024 * 1024));
        try { self::assertSame('offline-document', $client->sendDocument('27821234567', $file, 'Maximum.bin')['messageId']); } finally { unlink($file); }
    }
    public static function ambiguousResponses(): array { return [['invalid-json'], ['missing-id'], ['redirect'], ['send-error']]; }
    #[\PHPUnit\Framework\Attributes\DataProvider('ambiguousResponses')]
    public function testAmbiguousResponsesAreFlaggedAndSanitized(string $text): void
    {
        try { $this->client('errors')->sendText('27821234567', $text); self::fail('Must reject ambiguous response.'); }
        catch (WhatsAppException $e) { self::assertTrue($e->outcomeUnknown); self::assertStringNotContainsString('private-test-detail', $e->getMessage()); }
    }
    public function testExplicitRecipientRejectionIsNotAmbiguous(): void
    {
        try { $this->client('errors')->sendText('27821234567', 'rejected'); self::fail('Must reject.'); }
        catch (WhatsAppException $e) { self::assertSame(403, $e->httpStatus); self::assertFalse($e->outcomeUnknown); self::assertStringNotContainsString('private-test-detail', $e->getMessage()); }
    }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
