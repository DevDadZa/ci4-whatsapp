<?php
/**
 * @package     Callcentre Management
 * @author      Alwyn C. Joubert
 * @title       IT operations manager
 * @copyright   Copyright (c) 2024
 * @license     Proprietary License
 */
declare(strict_types=1);
namespace DevDad\WhatsApp\Controllers;
use CodeIgniter\Controller;
use DevDad\WhatsApp\WhatsAppException;
final class LinkController extends Controller
{
    private function protect(): bool
    {
        $this->response->setHeader('Cache-Control', 'no-store, private')->setHeader('Pragma', 'no-cache')
            ->setHeader('X-Content-Type-Options', 'nosniff')->setHeader('Referrer-Policy', 'no-referrer')
            ->setHeader('X-Frame-Options', 'DENY');
        $filter = config('WhatsApp')->adminFilter;
        if ($filter === '' || !preg_match('/^[A-Za-z0-9_-]+$/D', $filter) || !in_array($filter, service('filters')->getFilters()['before'], true)) {
            $this->response->setStatusCode(403)->setBody('Configure and apply your administrator filter to these routes.');
            return false;
        }
        if (strtolower($this->request->getMethod()) === 'post' && !in_array('csrf', service('filters')->getFilters()['before'], true)) {
            $this->response->setStatusCode(403)->setBody('Apply the csrf filter to linking actions.');
            return false;
        }
        return true;
    }
    public function index()
    {
        if (!$this->protect()) { return $this->response; }
        $this->response->setHeader('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
        $notice = session()->getFlashdata('whatsappNotice');
        $status = ['state' => 'unavailable']; $qr = null; $error = null;
        try {
            $status = service('whatsapp')->status();
            if ($status['state'] === 'qr') { $qr = service('whatsapp')->qr()['dataUrl'] ?? null; }
        } catch (WhatsAppException) { $error = 'Connection service unavailable or QR expired. Refresh to try again.'; }
        if (!is_string($qr) || !preg_match('#^data:image/png;base64,[A-Za-z0-9+/=]+$#D', $qr)) { $qr = null; }
        return $this->response->setBody(view('DevDad\\WhatsApp\\Views\\link', compact('status', 'qr', 'error', 'notice')));
    }
    public function connect()
    {
        if (strtolower($this->request->getMethod()) !== 'post') { return $this->response->setStatusCode(405)->setBody('POST required.'); }
        if (!$this->protect()) { return $this->response; }
        try { service('whatsapp')->connect(); return $this->backToPage('Linking started. Refresh if the QR is not visible yet.'); }
        catch (WhatsAppException) { return $this->backToPage('Could not start connection. Check the bridge status.'); }
    }
    public function logout()
    {
        if (strtolower($this->request->getMethod()) !== 'post') { return $this->response->setStatusCode(405)->setBody('POST required.'); }
        if (!$this->protect()) { return $this->response; }
        try { service('whatsapp')->logout(); return $this->backToPage('Disconnected. Check Linked Devices on your phone.'); }
        catch (WhatsAppException) { return $this->backToPage('Logout could not be confirmed. Unlink from your phone.'); }
    }
    private function backToPage(string $message)
    {
        return redirect()->to(site_url('admin/whatsapp'), 303)->with('whatsappNotice', $message)->setHeader('Cache-Control', 'no-store, private');
    }
}

// Colossians 3:23 - Whatever you do, work at it with all your heart.
