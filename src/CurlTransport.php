<?php
/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
declare(strict_types=1);
namespace DevDad\WhatsApp;
use DevDad\WhatsApp\Config\WhatsApp;
final class CurlTransport implements Transport
{
    public function __construct(private WhatsApp $config) {}
    public function request(string $method, string $path, ?array $body = null): array
    {
        $parts = parse_url($this->config->bridgeUrl);
        $host = strtolower($parts['host'] ?? '');
        $scheme = $parts['scheme'] ?? '';
        if (!$parts || isset($parts['user'], $parts['pass']) || isset($parts['user']) || isset($parts['query']) || isset($parts['fragment'])
            || !in_array($scheme, ['http', 'https'], true) || ($scheme === 'http' && !in_array($host, ['127.0.0.1', 'localhost', '[::1]'], true))
            || !in_array($parts['path'] ?? '', ['', '/'], true)) {
            throw new WhatsAppException('Bridge URL must be loopback HTTP or HTTPS, without credentials, path or query.');
        }
        if (!preg_match('/^[A-Za-z0-9_-]{32,256}$/D', $this->config->apiKey)) { throw new WhatsAppException('Set a strong bridge API key.'); }
        if (!in_array($method . ' ' . $path, ['GET /v1/status', 'GET /v1/qr', 'POST /v1/connect', 'POST /v1/logout', 'POST /v1/messages'], true)) {
            throw new WhatsAppException('Unsupported bridge operation.');
        }
        $handle = curl_init(rtrim($this->config->bridgeUrl, '/') . $path);
        $response = '';
        curl_setopt_array($handle, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $this->config->apiKey, 'Content-Type: application/json', 'Accept: application/json'],
            CURLOPT_CONNECTTIMEOUT => max(1, $this->config->connectTimeout), CURLOPT_TIMEOUT => max(1, $this->config->timeout),
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_PROXY => '',
            CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$response): int {
                if (strlen($response) + strlen($chunk) > 262144) { return 0; }
                $response .= $chunk; return strlen($chunk);
            }]);
        if ($body !== null) { curl_setopt($handle, CURLOPT_POSTFIELDS, json_encode($body, JSON_THROW_ON_ERROR)); }
        if ($this->config->caBundle !== '') { curl_setopt($handle, CURLOPT_CAINFO, $this->config->caBundle); }
        $ok = curl_exec($handle);
        $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
        curl_close($handle);
        $sending = $path === '/v1/messages';
        if ($ok === false) { throw new WhatsAppException('Bridge request failed or timed out. Do not automatically retry a send.', $status, $sending); }
        try { $data = json_decode($response, true, 32, JSON_THROW_ON_ERROR); }
        catch (\JsonException) { throw new WhatsAppException('Bridge returned invalid JSON.', $status, $sending); }
        if ($status < 200 || $status >= 300 || !is_array($data) || ($data['ok'] ?? false) !== true) {
            $code = is_array($data) ? ($data['error'] ?? '') : '';
            $safe = ['not_connected', 'recipient_not_allowed', 'recipient_not_found', 'invalid_request', 'busy', 'send_failed', 'unauthorized', 'qr_unavailable', 'operation_failed', 'shutting_down'];
            throw new WhatsAppException('Bridge rejected request: ' . (in_array($code, $safe, true) ? $code : 'unexpected_response'), $status, $sending && ($status >= 500 || ($data['outcomeUnknown'] ?? false) || !in_array($code, $safe, true)));
        }
        if ($sending && (!is_string($data['messageId'] ?? null) || $data['messageId'] === '')) {
            throw new WhatsAppException('Bridge returned an incomplete send confirmation.', $status, true);
        }
        return $data;
    }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
