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
use PHPUnit\Framework\Attributes\DataProvider;
use DevDad\WhatsApp\{Client, CurlTransport, Transport, Webhook, WhatsAppException};
use DevDad\WhatsApp\Config\{WhatsApp, Services};
final class RecordingTransport implements Transport
{
    public array $calls = [];
    public function request(string $method, string $path, ?array $body = null): array { $this->calls[] = [$method, $path, $body]; return ['ok' => true, 'messageId' => 'test']; }
}
final class PackageTest extends TestCase
{
    private WhatsApp $config;
    private RecordingTransport $transport;
    private Client $client;
    protected function setUp(): void
    {
        $this->config = new WhatsApp(); $this->config->allowedNumbers = ['27821234567'];
        $this->transport = new RecordingTransport(); $this->client = new Client($this->config, $this->transport);
    }
    public function testDefaultsArePrivateAndDenyRecipients(): void
    {
        $config = new WhatsApp(); self::assertSame('http://127.0.0.1:8787', $config->bridgeUrl);
        self::assertSame([], $config->allowedNumbers); self::assertSame('', $config->adminFilter); self::assertSame('', $config->apiKey);
    }
    public function testTextIsSentToBridgeWithUnicodeUnchanged(): void
    {
        $text = 'Hello ' . mb_chr(0x1f44b); self::assertTrue($this->client->sendText('27821234567', $text)['ok']);
        self::assertSame(['POST', '/v1/messages', ['number' => '27821234567', 'type' => 'text', 'text' => $text]], $this->transport->calls[0]);
    }
    public static function invalidTexts(): array { return [[''], ['  '], [str_repeat('a', 4097)], ["\xff"]]; }
    #[DataProvider('invalidTexts')]
    public function testInvalidTextIsRejectedBeforeNetwork(string $text): void
    { $this->expectException(\InvalidArgumentException::class); try { $this->client->sendText('27821234567', $text); } finally { self::assertSame([], $this->transport->calls); } }
    public function testUnicodeLimitCountsCharacters(): void
    { $this->client->sendText('27821234567', str_repeat(mb_chr(0x1f44b), 4096)); self::assertCount(1, $this->transport->calls); }
    public static function deniedNumbers(): array { return [['+27821234567'], ['0821234567'], ['27829999999'], ['27821234567@s.whatsapp.net'], [''], ['012345678'], ['1234567890123456']]; }
    #[DataProvider('deniedNumbers')]
    public function testUnapprovedOrInvalidNumberCannotSend(string $number): void
    { $this->expectException(\Throwable::class); try { $this->client->sendText($number, 'hello'); } finally { self::assertSame([], $this->transport->calls); } }
    public function testDocumentReadsLocalBytesAndUsesSafeName(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'wa-doc-'); file_put_contents($file, 'PDF test');
        try { $this->client->sendDocument('27821234567', $file, 'Report.pdf', 'Attached'); $body = $this->transport->calls[0][2]; self::assertSame('PDF test', base64_decode($body['data'], true)); self::assertSame('Report.pdf', $body['filename']); }
        finally { unlink($file); }
    }
    public static function invalidNames(): array { return [['../secret'], ['a/b'], ['a\\b'], ['.'], ['..'], [str_repeat('a', 101)], ["bad\r\nname"]]; }
    #[DataProvider('invalidNames')]
    public function testUnsafeDocumentNameIsDenied(string $name): void
    {
        $file = tempnam(sys_get_temp_dir(), 'wa-doc-'); file_put_contents($file, 'test');
        $this->expectException(\InvalidArgumentException::class);
        try { $this->client->sendDocument('27821234567', $file, $name); } finally { unlink($file); self::assertSame([], $this->transport->calls); }
    }
    public function testEmptyDocumentIsDenied(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'wa-doc-'); $this->expectException(\InvalidArgumentException::class);
        try { $this->client->sendDocument('27821234567', $file); } finally { unlink($file); }
    }
    public function testOversizedDocumentIsDenied(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'wa-doc-'); $handle = fopen($file, 'wb'); ftruncate($handle, 5 * 1024 * 1024 + 1); fclose($handle);
        $this->expectException(\InvalidArgumentException::class); try { $this->client->sendDocument('27821234567', $file); } finally { unlink($file); }
    }
    public function testLifecycleMapsToFixedEndpoints(): void
    { $this->client->status(); $this->client->qr(); $this->client->connect(); $this->client->logout(); self::assertSame(['/v1/status', '/v1/qr', '/v1/connect', '/v1/logout'], array_column($this->transport->calls, 1)); }
    public static function unsafeUrls(): array
    { return [['http://example.com'], ['http://127.0.0.1.evil.test'], ['file:///etc/passwd'], ['https://user:pass@example.com'], ['https://example.com?key=secret'], ['https://example.com/#fragment'], ['https://example.com/api']]; }
    #[DataProvider('unsafeUrls')]
    public function testUnsafeBridgeUrlIsRejectedBeforeRequest(string $url): void
    { $this->config->bridgeUrl = $url; $this->config->apiKey = str_repeat('K', 48); $this->expectException(WhatsAppException::class); (new CurlTransport($this->config))->request('GET', '/v1/status'); }
    public function testMissingApiKeyIsDenied(): void
    { $this->expectException(WhatsAppException::class); (new CurlTransport($this->config))->request('GET', '/v1/status'); }
    public function testArbitraryEndpointIsDenied(): void
    { $this->config->apiKey = str_repeat('K', 48); $this->expectException(WhatsAppException::class); (new CurlTransport($this->config))->request('GET', '/secret'); }
    private function signed(string $body, int $time): array
    { return [$body, (string) $time, 'sha256=' . hash_hmac('sha256', $time . '.' . $body, $this->config->webhookSecret), $time]; }
    public function testWebhookVerifiesExactSignedBodyAndAllowlist(): void
    {
        $this->config->webhookSecret = str_repeat('W', 48); $body = json_encode(['type' => 'message.received', 'eventId' => str_repeat('a', 64), 'number' => '27821234567', 'text' => 'hello']);
        $event = (new Webhook($this->config))->verify(...$this->signed($body, 1800000000)); self::assertSame('hello', $event['text']);
    }
    public static function webhookFailures(): array { return [['body'], ['signature'], ['old'], ['future'], ['number'], ['type'], ['secret'], ['json']]; }
    #[DataProvider('webhookFailures')]
    public function testForgedStaleOrInvalidWebhookIsDenied(string $change): void
    {
        $this->config->webhookSecret = str_repeat('W', 48); $body = json_encode(['type' => $change === 'type' ? 'other' : 'message.received', 'eventId' => 'e1', 'number' => $change === 'number' ? '27829999999' : '27821234567', 'text' => 'hello']);
        if ($change === 'json') { $body = '{bad'; } $args = $this->signed($body, 1800000000);
        if ($change === 'body') { $args[0] .= ' '; } if ($change === 'signature') { $args[2] = 'sha256=' . str_repeat('0', 64); }
        if ($change === 'old') { $args[3] += 301; } if ($change === 'future') { $args[3] -= 301; } if ($change === 'secret') { $this->config->webhookSecret = ''; }
        $this->expectException(WhatsAppException::class); (new Webhook($this->config))->verify(...$args);
    }
    public function testDiscoveredServicesAreUsableAndShared(): void
    { self::assertInstanceOf(Client::class, service('whatsapp')); self::assertSame(service('whatsapp'), service('whatsapp')); self::assertInstanceOf(Webhook::class, service('whatsappWebhook')); self::assertNotSame(Services::whatsapp(false), Services::whatsapp(false)); }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
