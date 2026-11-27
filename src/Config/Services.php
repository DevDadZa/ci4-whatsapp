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
use CodeIgniter\Config\BaseService;
use DevDad\WhatsApp\{Client, CurlTransport, Webhook};
class Services extends BaseService
{
    public static function whatsapp(bool $getShared = true): Client
    {
        if ($getShared) { return static::getSharedInstance('whatsapp'); }
        $config = config('WhatsApp');
        return new Client($config, new CurlTransport($config));
    }
    public static function whatsappWebhook(bool $getShared = true): Webhook
    {
        if ($getShared) { return static::getSharedInstance('whatsappWebhook'); }
        return new Webhook(config('WhatsApp'));
    }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
