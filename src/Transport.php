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
interface Transport
{
    public function request(string $method, string $path, ?array $body = null): array;
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
