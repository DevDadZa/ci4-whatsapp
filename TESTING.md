# Verification record

Local checks on 27 November 2026 (South Africa). No real account was linked and no real messages were sent.

| Check | Result |
| --- | --- |
| PHP 8.2.26 / 8.3.14 / 8.4.0 | 54 tests, 94 assertions on each version |
| Node 24.15.0 | 23 tests passed |
| Composer strict validation | Passed |
| Composer security audit | No reported advisories |
| npm production dependency audit | No reported vulnerabilities |
| Fresh CI4 4.7.6 app, local Composer path installation | Installed; service discovery and configuration overrides worked |
| Protected CI4 page over real local HTTP | Anonymous access and missing admin filter rejected; CSRF rejected missing token |
| Authenticated UI actions | Linking/logout POSTs returned to the page with confirmations |
| QR page | Browser visually checked; PNG and instructions rendered; no API key in HTML; no-store and CSP headers present |
| Real WhatsApp connection | Fresh unlinked bridge contacted WhatsApp and generated a PNG QR successfully; process and temporary state removed |
| Docker | Configuration supplied, build/run not tested because Docker is not installed here |
| Phone pairing / real sends / real incoming messages / real session restore | Not verified; requires a test account and phone |

Automated PHP tests launch offline Node fixtures on random loopback ports. These validate the
actual cURL/HTTP boundary, Unicode text, a 5 MiB document, QR retrieval, authentication,
redirect refusal and ambiguous failure handling. Node tests cover lifecycle state, stale QR races,
recipient checks, base64 bounds, one-send-at-a-time behavior, callback signatures, atomic auth
storage and the real Baileys adapter with an injected socket double.

The real WhatsApp check confirms network reachability and initial QR generation only. It does
not prove phone pairing or delivery. Follow the README's real-account acceptance checklist.
See the [GitHub Actions runs](https://github.com/DevDadZa/ci4-whatsapp/actions/workflows/tests.yml) for the current hosted test results.

<!-- // Colossians 3:23 - Whatever you do, work at it with all your heart. -->
