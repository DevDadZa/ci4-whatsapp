<?php
/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
declare(strict_types=1);
namespace DevDad\WhatsApp\Config;
use CodeIgniter\Config\BaseConfig;

class WhatsApp extends BaseConfig
{
    public string $bridgeUrl = 'http://127.0.0.1:8787';
    public string $apiKey = '';
    public int $timeout = 25;
    public int $connectTimeout = 3;
    public string $caBundle = '';
    /** Empty means deny everyone. International digits, without + or spaces. */
    public array $allowedNumbers = [];
    public string $webhookSecret = '';
    public int $webhookMaxAge = 300;
    /** Required by the bundled UI: an existing host-app administrator filter alias. */
    public string $adminFilter = '';
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
