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
final class WhatsAppException extends \RuntimeException
{
    public function __construct(string $message, public readonly int $httpStatus = 0, public readonly bool $outcomeUnknown = false)
    { parent::__construct($message); }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
