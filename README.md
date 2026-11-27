# DevDad CI4 WhatsApp

[![Tests](https://github.com/DevDadZa/ci4-whatsapp/actions/workflows/tests.yml/badge.svg)](https://github.com/DevDadZa/ci4-whatsapp/actions/workflows/tests.yml) ![PHP 8.2+](https://img.shields.io/badge/PHP-8.2%2B-777bb4) ![Node 24](https://img.shields.io/badge/Node.js-24_LTS-339933) ![License proprietary](https://img.shields.io/badge/license-proprietary-lightgrey)

**Link an existing WhatsApp account with a QR code, then send approved messages from CodeIgniter 4.**

By [Alwyn C. Joubert · DevDad](https://devdad.co.za) · [LinkedIn](https://www.linkedin.com/in/acjoubert/)

A PHP package plus a private Node.js companion service. The companion uses
[Baileys](https://github.com/WhiskeySockets/Baileys) to connect as a WhatsApp linked device.
It does not need Chromium. Your phone scans the QR through WhatsApp's **Linked Devices** screen.

> **Unofficial integration.** This is independent of WhatsApp/Meta and CodeIgniter.
> WhatsApp Web changes can break it; account restrictions or blocking are possible.
> Use a separate test number first. This initial version has local automated tests,
> including real PHP-to-Node HTTP requests. A real WhatsApp QR was also generated
> without linking an account. Account linking, delivery and receiving still need verification with a phone. A successful API response is not a delivery receipt.

[Setup](#setup) · [Scan the QR](#link-your-account-with-the-qr-code) · [Send messages](#send-messages) · [Incoming messages](#optional-incoming-text-webhook) · [Docker](#docker-alternative) · [Troubleshooting](#troubleshooting) · [Tests](#development-and-tests)

## Included

- Protected CI4 linking page; QR images are generated locally and never sent to an external QR service.
- Text and local document sends (up to 5 MiB), checked against allowlists in PHP **and** Node.
- Connection state, expiring QR codes, reconnect backoff and explicit logout.
- Atomic session persistence and an exclusive process lock for one account per bridge.
- Optional signed incoming **private text** webhooks from approved numbers.
- Strict bridge authentication, no browser CORS access, no API-key query parameters.
- Tests and a GitHub Actions configuration for PHP 8.2–8.4 and Node 24.

Groups, campaigns, bulk sending, incoming media downloads, automatic replies, delivery tracking,
and multiple accounts in one process are outside this version's scope. No database or SQL is needed.

## How it fits together

```text
Your administrator browser → CI4 protected linking page → private Node bridge → WhatsApp
Your phone                 → scans the QR on that page
Your CI4 application       → authenticated bridge API    → approved recipient
Optional incoming text     → signed webhook             → your CI4 controller
```

The Node process must stay running. PHP web requests alone cannot maintain this connection.
Each account needs its own bridge process, port, API key and auth directory.

## Requirements

- PHP **8.2+**, CodeIgniter **4.7.4+**, Composer 2, PHP curl/intl/mbstring extensions.
- Node.js **24 LTS** and npm, or Docker Compose.
- A host that supports a persistent Node process and outbound WhatsApp connections.
  Ordinary PHP-only shared hosting is insufficient.
- An existing CI4 login with an **administrator authorization filter**, and CSRF protection.
- A WhatsApp account on a phone that can scan a QR code.

Baileys is pinned to **7.0.0-rc14** in the committed npm lockfile. It is a release candidate;
upgrading requires running tests and verifying against a real account again.

## Setup

### 1. Put the source outside your public web folder

Clone this repository into a private development directory (outside your web document root):

```sh
git clone https://github.com/DevDadZa/ci4-whatsapp.git
```

For example, use this directory layout:

```text
C:/dev/ci4-whatsapp                 ← this repository
C:/dev/my-ci4-app                   ← your existing CI4 application
C:/dev/my-ci4-app/public            ← the ONLY application web document root
C:/dev/private/whatsapp-auth        ← private persistent WhatsApp credentials
```

On Linux, use equivalent private paths, for example `/opt/devdad/ci4-whatsapp`
and `/var/lib/devdad-whatsapp/auth`. Never serve `bridge/`, `.env` or the auth directory.
The source includes an Apache deny rule as extra protection; it is not a replacement for a correct document root.

From **your CI4 application directory**, register the local package and install it:

```sh
composer config repositories.devdad-whatsapp path ../ci4-whatsapp
composer require devdadza/ci4-whatsapp:@dev
```

Adjust the path if the directories are not siblings. Keep the source directory available:
Composer may install it as a symlink. CI4 service auto-discovery must be enabled (the default).
There are no automatically installed routes or account connections.

### 2. Configure the bridge

From this repository's `bridge` directory:

```sh
npm ci --ignore-scripts
```

Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell,
`cp .env.example .env` in a Unix shell). Generate an API key:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Save the generated key in **both** the bridge `.env` and your CI4 app `.env` as below.
Do not commit either file. Replace the example number with the recipient's actual international number:

```dotenv
BRIDGE_HOST=127.0.0.1
BRIDGE_PORT=8787
BRIDGE_API_KEY=YOUR_GENERATED_64_CHARACTER_HEX_KEY
AUTH_DIR=C:/dev/private/whatsapp-auth
ALLOWED_NUMBERS=27821234567,27829876543
WEBHOOK_URL=
WEBHOOK_SECRET=
WEBHOOK_ALLOW_LOOPBACK_HTTP=false
```

`AUTH_DIR` must be private, writable by the bridge service user and outside the web root.
On Linux files are created with private permissions. On Windows restrict the folder ACL
so only your service account and administrators can read it. The session contains account-access
credentials and is **not encrypted by this package**; protect the disk and any backups accordingly.

### 3. Configure CI4

Create `app/Config/WhatsApp.php` in your CI4 app:

```php
<?php
namespace Config;

class WhatsApp extends \DevDad\WhatsApp\Config\WhatsApp
{
    public array $allowedNumbers = ['27821234567', '27829876543'];
    public string $adminFilter = 'whatsapp-admin';
}
```

Add to your **CI4 application** `.env`:

```dotenv
whatsapp.bridgeUrl = 'http://127.0.0.1:8787'
whatsapp.apiKey = 'YOUR_GENERATED_64_CHARACTER_HEX_KEY'
```

CI4 uses the lowercase config class name for environment keys, hence `whatsapp`.
Use the exact same API key on both sides. Do not put the API key in JavaScript or HTML.
Numbers must be **strings containing international digits only**, with no `+`, spaces or leading zero.
Empty allowlists deny all recipients. Both allowlists must contain a recipient to send to them.
Allowlisting a number permits messaging it; it does not establish consent or verify who owns it.

### 4. Protect and register the linking routes

In `app/Config/Filters.php`, add a `whatsapp-admin` alias mapped to **your existing
administrator authorization filter**. For example, if your app already has an `AdminFilter`:

```php
public array $aliases = [
    // Keep your existing aliases, including csrf.
    'whatsapp-admin' => \App\Filters\AdminFilter::class,
];
```

The `AdminFilter` name is an example, **not supplied by this package**. It must check
that the signed-in user is an administrator and return a redirect or 403 otherwise.
A filter that just checks whether someone is logged in is insufficient for a shared app.

Add explicit routes to `app/Config/Routes.php`:

```php
$routes->setAutoRoute(false);
$routes->group('admin/whatsapp', ['filter' => ['whatsapp-admin', 'csrf']], static function ($routes) {
    $routes->get('', '\\DevDad\\WhatsApp\\Controllers\\LinkController::index');
    $routes->post('connect', '\\DevDad\\WhatsApp\\Controllers\\LinkController::connect');
    $routes->post('logout', '\\DevDad\\WhatsApp\\Controllers\\LinkController::logout');
});
```

Keep the route prefix exactly as shown for this initial UI. Avoid trailing slashes.
The controller fails closed if its configured administrator filter is missing from the current
before-filter list; POST actions also require the CSRF filter. Configure CSRF normally in your app
and **do not exempt these linking routes**. Do not apply page caching or the development debug toolbar to these routes.
Serve the administrator page over HTTPS outside localhost. Do not expose it as a public QR generator.

### 5. Start the bridge

From `bridge/`:

```sh
npm start
```

Keep this terminal running during local testing. The message `DevDad WhatsApp bridge listening`
means its HTTP API is available, not that WhatsApp is already linked. An account without saved
credentials waits for an administrator to choose **Start linking**.

For deployment use a service manager such as systemd, or the Docker configuration below.
Run only **one process per auth directory**. Do not run Node cluster mode or multiple replicas
against the same directory. Bind the API to loopback; remote bridge access requires HTTPS on a
private network and an intentionally configured bind address. Never expose port 8787 publicly.

## Link your account with the QR code

1. Sign into your CI4 app as an administrator.
2. Open `/admin/whatsapp` on that application.
3. Click **Start linking**. You will return to the linking page with a confirmation.
4. Click **Refresh status / QR** if needed. The QR may take a few seconds to appear.
5. On Android, open WhatsApp → **⋮ → Linked devices → Link a device**.
   On iPhone, open WhatsApp → **Settings → Linked Devices → Link a Device**.
6. Scan the QR shown on the protected page using WhatsApp's device-linking scanner.
7. Refresh the page until the status changes to **connected**. A short reconnect after pairing is expected.
8. Send one test message to an approved recipient and confirm it arrives on their phone.

The QR is a device-linking credential. Do not share screenshots of a real QR or put it in logs.
The page uses no external scripts, fonts, QR rendering services or analytics. A QR is available for
at most 45 seconds after receipt; refresh for the current one. The page deliberately uses manual
refresh rather than embedding the bridge API key or polling with credentials in the browser.

After a normal restart the service restores its saved session. It will not ask for a new QR unless
WhatsApp has unlinked the device or the saved session has been explicitly reset.

To disconnect, click **Disconnect account** and verify the device disappears in your phone's
Linked Devices screen. You can always unlink directly from the phone. Do not delete the auth files
while the bridge is running. When WhatsApp reports the session logged out, disconnect/reset it
before starting a fresh QR session.

## Send messages

Use these calls in an authenticated controller, command or job in your CI4 app:

```php
$result = service('whatsapp')->sendText('27821234567', 'Hello from DevDad!');
$messageId = $result['messageId'];

service('whatsapp')->sendDocument(
    '27821234567',
    WRITEPATH . 'exports/report.pdf',
    'Report.pdf',
    'Your report is attached.'
);

$status = service('whatsapp')->status();
```

Text accepts up to 4,096 Unicode characters. Documents accept **local readable files only**, from
1 byte to 5 MiB, with a safe filename and a caption up to 1,024 characters. No remote media URL
is fetched. Documents are sent as `application/octet-stream` with the supplied filename.
Only pass trusted application-generated file paths; never pass a raw user-supplied path.

Use your application's queue for background jobs. This version processes **one send at a time**;
concurrent sends receive a busy response rather than being silently queued. The bridge checks
whether the recipient is registered on WhatsApp before handing over the message.

```php
try {
    service('whatsapp')->sendText('27821234567', 'Hello');
} catch (\DevDad\WhatsApp\WhatsAppException $e) {
    // $e->httpStatus: bridge response code, or zero for a transport failure.
    // $e->outcomeUnknown: true when a send may have reached WhatsApp.
    // Record a safe operational failure; do not automatically retry an ambiguous send.
}
```

There are **no automatic send retries**. A timeout can occur after WhatsApp accepted a message.
After an ambiguous bridge send failure, `sendBlocked` becomes true until an operator investigates
and restarts the bridge. Inspect the conversation before deciding whether to resend. A CI4 timeout
may also leave an unknown result even if the bridge completes later. Message IDs indicate submission,
not recipient delivery or reading. Avoid synchronous sends from latency-sensitive web requests.

## Optional incoming text webhook

Incoming events are **disabled by default**. To enable, generate a second independent random secret
with the command used above. Set in `bridge/.env`:

```dotenv
WEBHOOK_URL=https://your-ci4-app.example/whatsapp/incoming
WEBHOOK_SECRET=YOUR_SECOND_GENERATED_64_CHARACTER_HEX_KEY
```

Set the same secret in your CI4 application's `.env`:

```dotenv
whatsapp.webhookSecret = 'YOUR_SECOND_GENERATED_64_CHARACTER_HEX_KEY'
```

Create your own `app/Controllers/WhatsAppIncoming.php`, importing the signature verifier:

```php
<?php
namespace App\Controllers;

class WhatsAppIncoming extends BaseController
{
    public function receive()
    {
        try {
            $event = service('whatsappWebhook')->verify(
                $this->request->getBody(),
                $this->request->getHeaderLine('X-WhatsApp-Timestamp'),
                $this->request->getHeaderLine('X-WhatsApp-Signature')
            );
        } catch (\DevDad\WhatsApp\WhatsAppException $e) {
            return $this->response->setStatusCode($e->httpStatus ?: 400)->setJSON(['ok' => false]);
        }

        // Before adding side effects, atomically persist/deduplicate $event['eventId']
        // in your own application, then enqueue your handler.
        // Available fields: type, eventId, number, text. Do not blindly execute commands.
        return $this->response->setJSON(['ok' => true]);
    }
}
```

Register **only** the POST route:

```php
$routes->post('whatsapp/incoming', 'WhatsAppIncoming::receive');
```

If CSRF is global, exempt **only** `whatsapp/incoming` from that CSRF filter; this server-to-server
endpoint uses the HMAC signature instead. Keep administrator linking routes protected by CSRF.
Verify the original raw bytes before parsing, keep server clocks synchronized and limit body size
to 64 KiB at your web server. Signatures expire after five minutes by default. A signed replay within
that window is possible, so your application must persist unique event IDs before side effects.

Only new `notify` events containing private text from an approved number are forwarded.
Own outgoing messages, groups, broadcasts, history sync, media and unresolved LID-only senders are
ignored. LID-based senders require a phone-number alternate JID supplied by Baileys; the service
never guesses a phone number from a LID.

Delivery is best effort: four concurrent requests maximum, five-second timeout, no redirects,
no retries and no durable queue. In-memory duplicate suppression holds up to 5,000 IDs for 24 hours
and resets on restart. A full queue or a failed request can lose an event; use a durable integration
before relying on incoming messages for critical workflows. The sample controller above only
acknowledges verified events; it intentionally has no application side effects.

For same-machine development only, `WEBHOOK_ALLOW_LOOPBACK_HTTP=true` permits a loopback HTTP
callback. Docker loopback refers to the container itself; use a reachable HTTPS callback when using
Docker. For remote callbacks HTTPS is required.

## Docker alternative

Docker Compose builds the bridge only; your CI4 app runs separately. Configure `bridge/.env` first,
then from the repository root:

```sh
docker compose up -d --build
docker compose logs --tail=30 whatsapp-bridge
```

The provided Compose file publishes port 8787 on **host loopback only**, runs as an unprivileged
user and stores auth data in the private `whatsapp-session` volume. It overrides the bridge bind
address inside the container so host-loopback port forwarding can reach it. Keep
`whatsapp.bridgeUrl = 'http://127.0.0.1:8787'` when CI4 runs on that host.
Do not publish the API on `0.0.0.0`. If CI4 is also containerized, use a dedicated private Docker
network and HTTPS for the bridge URL; that topology is not supplied here.

Stop with `docker compose down`; the auth volume is retained. Back up that volume securely.
Do not delete the volume as a substitute for unlinking the device on your phone.
Docker build/run has not been exercised by the local automated suite; verify it on your target host.

## Configuration reference

| CI4 property | Default | Purpose |
| --- | --- | --- |
| `bridgeUrl` | `http://127.0.0.1:8787` | Loopback HTTP or private HTTPS endpoint; no path/query/credentials |
| `apiKey` | empty | Same secret as bridge; required |
| `allowedNumbers` | `[]` | Outbound and inbound number allowlist |
| `adminFilter` | empty | Host application's administrator filter alias; required for UI |
| `timeout` | `25` | Total HTTP timeout in seconds |
| `connectTimeout` | `3` | Connection timeout in seconds |
| `caBundle` | empty | Optional trusted CA bundle for private HTTPS |
| `webhookSecret` | empty | Separate incoming HMAC secret |
| `webhookMaxAge` | `300` | Allowed timestamp skew in seconds |

Bridge settings: `BRIDGE_HOST`, `BRIDGE_PORT`, `BRIDGE_API_KEY`, `AUTH_DIR`, `ALLOWED_NUMBERS`,
`WEBHOOK_URL`, `WEBHOOK_SECRET`, `WEBHOOK_ALLOW_LOOPBACK_HTTP`. `BRIDGE_ALLOW_REMOTE_BIND=true`
is only needed for an intentionally private non-loopback bind (Compose sets it inside its container).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Link page returns 403 | Define the administrator alias, set `adminFilter`, apply that filter to every linking route. POSTs also need `csrf`. |
| Link page shows unavailable | Bridge running? Same API key? Correct port? CI4 PHP curl enabled? Config override discovered? |
| QR not shown | Click Start linking, go back to the page and refresh. Ensure outbound WhatsApp access. Inspect status without logging credentials. |
| QR expired / phone cannot scan | Refresh and use WhatsApp's Linked Devices scanner. Increase screen brightness; do not use the ordinary camera app. |
| Pairing reconnects briefly | Expected: wait, then refresh until connected. |
| `logged_out` / `failed` | Check your phone's Linked Devices. Disconnect/reset, then start a fresh link. For corrupt auth, stop and securely reset only after unlinking from the phone. |
| `recipient_not_allowed` | Add the exact string number to **both** allowlists and restart the bridge. |
| `recipient_not_found` | Check international digits and whether that number has WhatsApp. |
| `busy` | Another send or lifecycle operation is active; schedule work sequentially. |
| `sendBlocked: true` | Unknown send result. Inspect WhatsApp before restarting or manually resending. |
| Auth directory locked after a crash | Confirm the old process/container is stopped. Remove **only** `.bridge.lock` from that auth directory, then restart. Never remove a live process's lock. |
| Incoming text absent | Verify HTTPS callback, separate matching secret, allowlists, timestamp skew and supported plain-text private message type. No webhook retries are performed. |
| Works until terminal closes | Install the bridge as a persistent service or use Docker Compose. |

## Development and tests

From the repository root:

```sh
composer install
composer validate --strict
composer test
```

From `bridge/`:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm audit --omit=dev
```

PHP tests require Node and the installed bridge dependencies. They start short-lived **offline fake
bridges** on random loopback ports and test QR retrieval, authenticated requests, text/document
serialization and error responses. Node tests exercise state transitions, stale QR races,
reconnect scheduling, recipient validation, send failures, signed callbacks and credential persistence.
They never connect to WhatsApp or send real messages. `bridge/test/fixture.mjs` is exclusively a test
fixture; never deploy it or scan its fake QR.

### Real-account acceptance checklist

Before calling your deployment ready, use a test account and confirm:

- QR scans and status becomes connected.
- One text and one document arrive at an approved recipient.
- An unapproved recipient is rejected.
- Restart restores the session without a fresh scan.
- Temporary network loss reconnects without repeated sends.
- Optional approved incoming text reaches the authenticated callback once in your app.
- Logout removes the linked device; relinking produces a fresh QR.

Account linking and live delivery cannot be proven by fake fixtures or unit tests. WhatsApp can
change independently of this package. For business-critical messaging use an officially supported
provider, such as the WhatsApp Business Platform through your chosen provider.

## License

Proprietary. Copyright © 2026 Alwyn C. Joubert (DevDad). See [LICENSE](LICENSE).
Third-party dependencies retain their own licenses. Viewing the repository does not grant a license to use it.

<!-- // Colossians 3:23 - Whatever you do, work at it with all your heart. -->
