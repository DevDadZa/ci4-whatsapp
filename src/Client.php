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
final class Client
{
    public function __construct(private WhatsApp $config, private Transport $transport) {}
    public function status(): array { return $this->transport->request('GET', '/v1/status'); }
    public function qr(): array { return $this->transport->request('GET', '/v1/qr'); }
    public function connect(): array { return $this->transport->request('POST', '/v1/connect', []); }
    public function logout(): array { return $this->transport->request('POST', '/v1/logout', []); }
    public function sendText(string $number, string $text): array
    {
        $this->authorize($number);
        if (trim($text) === '' || !mb_check_encoding($text, 'UTF-8') || mb_strlen($text) > 4096) { throw new \InvalidArgumentException('Text must contain 1–4096 UTF-8 characters.'); }
        return $this->transport->request('POST', '/v1/messages', ['number' => $number, 'type' => 'text', 'text' => $text]);
    }
    public function sendDocument(string $number, string $path, string $filename = '', string $caption = ''): array
    {
        $this->authorize($number);
        $filename = $filename !== '' ? $filename : basename($path);
        if (!is_file($path) || !is_readable($path) || filesize($path) < 1 || filesize($path) > 5 * 1024 * 1024) { throw new \InvalidArgumentException('Document must be a readable local file, 1 byte to 5 MiB.'); }
        if (!preg_match('/^[\pL\pN _().-]{1,100}$/uD', $filename) || in_array($filename, ['.', '..'], true)) { throw new \InvalidArgumentException('Use a safe document filename.'); }
        if (!mb_check_encoding($caption, 'UTF-8') || mb_strlen($caption) > 1024) { throw new \InvalidArgumentException('Caption must be at most 1024 UTF-8 characters.'); }
        $bytes = file_get_contents($path);
        if ($bytes === false || strlen($bytes) < 1 || strlen($bytes) > 5 * 1024 * 1024) { throw new \InvalidArgumentException('Document could not be read or changed size.'); }
        return $this->transport->request('POST', '/v1/messages', ['number' => $number, 'type' => 'document', 'filename' => $filename, 'caption' => $caption, 'data' => base64_encode($bytes)]);
    }
    private function authorize(string $number): void
    {
        if (!preg_match('/^[1-9][0-9]{7,14}$/D', $number)) { throw new \InvalidArgumentException('Use international digits only, for example 27821234567.'); }
        if (!in_array($number, $this->config->allowedNumbers, true)) { throw new WhatsAppException('Recipient is not allowlisted.'); }
    }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
