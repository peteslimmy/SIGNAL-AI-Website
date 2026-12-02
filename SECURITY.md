# Security

## Reporting a vulnerability

Email the Signal AI team at the security contact listed on www.signalai.com.ng with steps to reproduce. Please do not open a public GitHub issue for security problems.

## Audit, 2 December 2026

Scope: the whole application in this repository (`server.js`, `lib/`, `views/`, `public/`), reviewed against the code and attacked while running. Infrastructure (server OS, Nginx/TLS, DNS, email provider, backups) was out of scope; see *Go-live checklist*.

### Attack surface

| Entry point | Who can reach it | Protection |
|---|---|---|
| `GET /`, `/assets/*`, `/uploads/*`, `/robots.txt`, `/sitemap.xml`, `/healthz` | Anyone | Read-only. Content HTML-escaped; uploads served with `sandbox` CSP and `nosniff` |
| `POST /api/contact` | Anyone | Validation and length caps, allowlisted fields, honeypot, 8/hour per IP and 120/hour site-wide |
| `POST /api/auth/login`, `/logout`, `GET /api/auth/me` | Anyone | 8 failed tries / 15 min per IP, 30/min site-wide, account lock after 10 failures, optional TOTP |
| `/api/admin/*` (18 routes: content, uploads, messages, settings, account, 2FA) | Signed-in admin | One router guarded by `requireAdmin`: signed session + CSRF token on every change |
| `/admin` | Anyone (static UI only) | No data without the API; `noindex`, `no-store` |

Data lives in JSON files under `DATA_DIR` (mode 600) and uploads under `UPLOAD_DIR`. Secrets come from `.env` (`APP_SECRET`, first-run admin credentials). The only outbound connection is to the admin-configured SMTP server.

### Findings (all fixed)

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | High | **Sign-in rate limit bypass.** `trust proxy` defaulted to 1, so when Node was reachable directly an attacker could send a fake `X-Forwarded-For` on every request. Proven: 40 password guesses, 0 blocked. | `TRUST_PROXY` now defaults to 0 and must be set to 1 only behind a real proxy. Added a site-wide sign-in limit. Retested: blocked. |
| 2 | Medium | **No account lockout.** An attacker rotating real IPs could keep guessing. | Account locks for 15 minutes after 10 failures from any address, even if the next attempt uses the right password. |
| 3 | Medium | **Sign-out did not end the session.** A copied cookie kept working for up to 8 hours. Proven: HTTP 200 after logout. | Sign-out bumps the account's session version, revoking every session. Retested: 401. |
| 4 | Medium | **Spam relay through the automatic reply.** The visitor chooses the recipient address and the `{name}` text, so the form could send spam from your domain to anyone. | Links and web addresses are stripped from visitor text in the automatic reply; at most 30 automatic replies per hour; site-wide cap on the form. |
| 5 | Medium | **Single factor on the only privileged account.** | Optional TOTP two-step verification (Google/Microsoft Authenticator), secret encrypted at rest, one-time codes cannot be replayed. **Turn it on.** |
| 6 | Low | **Third-party script allowed.** CSP allowed all of `cdnjs.cloudflare.com`, a supply-chain risk and a known CSP-bypass source. | three.js is self-hosted; CSP is now `script-src 'self'`. |
| 7 | Low | **SVG deny-list gaps** (entity-encoded `javascript:`, `<animate>` rewriting `href`, `@import`). Impact was limited by the sandbox CSP on uploads. | Deny-list extended; all 7 tested bypass variants are refused. |
| 8 | Low | bcrypt silently ignores bytes after 72, so two long passwords sharing a prefix would both work. | Passwords longer than 72 bytes are refused. |
| 9 | Low | An invalid canonical address typed in the admin could crash page rendering. | URL parsing made safe everywhere it is used. |
| 10 | Info | Missing `Permissions-Policy`; no multipart part limits; browsers could cache old JavaScript after an update. | Header added; multipart limits set; scripts carry a version number. |
| 11 | QA | On 360 px phones the revenue-chain labels ran off the screen. | Fixed; no sideways scrolling at 360, 768, 1440 or 1920 px. |

### Checked and clean

- **Access control:** all 18 admin routes refuse anonymous requests; forged and tampered cookies are rejected; there is one admin and no object belongs to another user, so there is no IDOR surface.
- **CSRF:** every change needs the session's CSRF token (wrong or missing → 403); cookies are `SameSite=Strict`; no CORS headers are sent.
- **Mass assignment / prototype pollution:** content is rebuilt from the schema, so unknown keys, `__proto__` and attempts to set the logo through the content API are dropped.
- **XSS and template injection:** all text is escaped on render; HTML and `{{…}}` placeholders typed into content appear literally; the admin builds every element with `textContent`; no `innerHTML`, `eval` or inline scripts anywhere.
- **Injection:** no database, no shell, no dynamic `require`; files are written only with server-generated names; 15 traversal and exposure paths (`../`, encoded variants, `.env`, `.git`, `data/`, `node_modules`) all return 404.
- **Email header injection:** CR/LF in names cannot add recipients or headers; the "need" field is allowlisted.
- **Uploads:** type detected from file bytes; HTML renamed to `.png` is refused; a PNG/HTML polyglot is stored as `.png` and served `image/png` with `nosniff` and a sandbox; files over 2 MB are refused.
- **Secrets:** nothing sensitive is tracked in git (`.env`, `data/` and `uploads/` are ignored); the app refuses to start in production without `APP_SECRET`; the SMTP password and TOTP secret are AES-256-GCM encrypted and never returned to the browser.
- **Sessions:** production cookie is `__Host-` prefixed, `Secure`, `HttpOnly`, `SameSite=Strict`, 8-hour lifetime; changing the password or sign-in email revokes all sessions.
- **Errors:** malformed JSON → 400 and oversized bodies → 413, with no stack traces; `X-Powered-By` removed.
- **Headers:** strict CSP (`frame-ancestors 'none'`, `upgrade-insecure-requests` in production), HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`.
- **Dependencies:** all pinned to exact current versions with a lockfile; `npm audit` reports 0 vulnerabilities (production and dev).

### Remaining risks to know about

- **Lockout can be triggered on purpose.** Someone who knows the admin email can lock sign-in for 15 minutes at a time. This is the trade-off for stopping distributed guessing; two-step verification and the per-IP limit keep the account safe meanwhile.
- **Rate limits are kept in memory.** They reset when the app restarts and aren't shared between copies, so run a single instance.
- **No DDoS protection in the app.** Put the site behind Cloudflare (free plan) or your host's firewall for volumetric attacks and bot filtering.
- **Admin can point SMTP at any host.** The admin is trusted; a stolen admin session could use this to probe your internal network on mail ports. Two-step verification is the mitigation.
- **Google Fonts** are loaded from Google, which sees visitors' IP addresses. Self-host the fonts if your privacy notice needs to avoid that.

## Go-live checklist

- [ ] `.env`: long random `APP_SECRET`, `NODE_ENV=production`, `TRUST_PROXY=1` (behind Nginx/cPanel/Render/Cloudflare).
- [ ] HTTPS everywhere (Let's Encrypt), HTTP redirected to HTTPS.
- [ ] Sign in, change the first-run password, **turn on two-step verification**.
- [ ] Email settings: SMTP with an app password; send a test email; SPF, DKIM and DMARC set on the domain.
- [ ] Firewall: only ports 80/443 (and SSH from your IP) open; Node's port 3000 not exposed to the internet.
- [ ] Nightly backups of `data/`, `uploads/` and `.env`, stored off the server.
- [ ] Keep up to date: `npm audit` monthly, `npm update` and `npm test` before each deploy.

## Re-running the checks

```bash
npm install            # includes the test tools
npm test               # 46 functional checks + 43 attack checks
npm run test:qa        # browser QA: layout at 4 screen sizes, links, labels, JS errors (needs Chrome; set CHROME_PATH)
npm run audit          # known-vulnerability scan of production dependencies
```
