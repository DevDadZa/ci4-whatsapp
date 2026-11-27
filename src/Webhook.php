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
final class Webhook
{
    public function __construct(private WhatsApp $config) {}
    /** Verify the exact raw body before decoding. Consumer must deduplicate eventId. */
    public function verify(string $body, string $timestamp, string $signature, ?int $now = null): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{32,256}$/D', $this->config->webhookSecret)
            || !preg_match('/^[0-9]{10}$/D', $timestamp) || abs(($now ?? time()) - (int) $timestamp) > max(1, $this->config->webhookMaxAge)
            || strlen($body) > 65536 || !preg_match('/^sha256=[a-f0-9]{64}$/D', $signature)
            || !hash_equals('sha256=' . hash_hmac('sha256', $timestamp . '.' . $body, $this->config->webhookSecret), $signature)) {
            throw new WhatsAppException('Webhook authentication failed.', 401);
        }
        try { $event = json_decode($body, true, 16, JSON_THROW_ON_ERROR); }
        catch (\JsonException) { throw new WhatsAppException('Invalid webhook JSON.', 400); }
        if (!is_array($event) || ($event['type'] ?? null) !== 'message.received' || !is_string($event['eventId'] ?? null)
            || strlen($event['eventId']) > 128 || !is_string($event['number'] ?? null) || !in_array($event['number'], $this->config->allowedNumbers, true)
            || !is_string($event['text'] ?? null) || mb_strlen($event['text']) > 4096) { throw new WhatsAppException('Invalid or unauthorized webhook event.', 400); }
        return $event;
    }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
