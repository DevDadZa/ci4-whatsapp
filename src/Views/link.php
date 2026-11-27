<?php
/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
?>
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link WhatsApp · DevDad</title>
<style>body{font:17px/1.6 system-ui,sans-serif;background:#102021;color:#edf8f4;margin:0;padding:clamp(16px,4vw,32px)}main{max-width:680px;margin:auto;background:#193031;padding:clamp(18px,4vw,32px);border-radius:18px}h1{line-height:1.2}img{background:white;max-width:100%;height:auto;image-rendering:pixelated;border-radius:12px}button,a{font:inherit;color:#a2f2cd}button{background:#214c3b;padding:10px 16px;border:1px solid #67bc94;border-radius:8px;cursor:pointer}form{display:inline-block;margin:8px}small{color:#bfd1ca}</style></head>
<body><main><small>DEVDAD · CI4 WHATSAPP</small><h1>Link your WhatsApp account</h1>
<?php if (is_string($notice) && $notice !== ''): ?><p role="status"><?= esc($notice) ?></p><?php endif ?>
<p>Status: <strong><?= esc($status['state'] ?? 'unavailable') ?></strong></p>
<?php if ($error): ?><p><?= esc($error) ?></p><?php endif ?>
<?php if ($qr): ?><img src="<?= esc($qr, 'attr') ?>" width="320" height="320" alt="WhatsApp device-linking QR code"><p>On your phone: WhatsApp → Settings (or ⋮) → Linked Devices → Link a Device. Scan this QR code.</p>
<?php elseif (($status['state'] ?? '') === 'connected'): ?><p>Your account is connected. You can send messages to approved recipients.</p>
<?php else: ?><p>Choose Start linking, then return here and refresh to display the QR. A new QR may take a few seconds.</p><?php endif ?>
<p><a href="<?= esc(current_url(), 'attr') ?>">Refresh status / QR</a></p>
<form method="post" action="<?= esc(current_url() . '/connect', 'attr') ?>"><?= csrf_field() ?><button type="submit">Start linking</button></form>
<form method="post" action="<?= esc(current_url() . '/logout', 'attr') ?>"><?= csrf_field() ?><button type="submit">Disconnect account</button></form>
<p><small>Keep this page private. Scanning grants this service access as a linked device. QR codes expire; refresh if scanning fails. Disconnect here or unlink the device from your phone when finished.</small></p>
</main></body></html>
<?php

// Colossians 3:23 - Whatever you do, work at it with all your heart.
