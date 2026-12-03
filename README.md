# Signal AI website

The Signal AI corporate website, www.signalai.com.ng, with a built-in admin panel. It runs on ordinary PHP hosting (WhoGoHost DirectAdmin, PHP 8.2) and deploys automatically from this repository.

From the admin panel at **https://www.signalai.com.ng/admin/** you can:

- Edit every piece of text on the home page (hero, track record, solutions, approach, sectors, revenue assurance, about, FAQ, contact, footer).
- Upload the logo and favicon.
- Update the address, phone, WhatsApp, email, office hours, map link and social links.
- Manage SEO: page title, description, keywords, canonical address (plus `robots.txt`, `sitemap.xml` and structured data, generated automatically).
- Read contact-form enquiries and reply by email; get an email alert for each one; visitors get an automatic acknowledgement.
- Configure SMTP (with a test button) and how long messages are kept.
- Change your password and turn on two-step verification.

## How deployment works

```
push to main ──► GitHub Actions: PHP syntax check + 46 functional + 43 attack tests
                     │ all pass
                     ▼
              FTPS upload of site/ ──► /domains/signalai.com.ng/public_html
```

Only files that changed are uploaded. Files that exist only on the server are never touched:

| On the server only | What it is |
|---|---|
| `app/config.php` | The secret key and settings (see `app/config.example.php`) |
| `app/data/*.json` | Your content, messages, settings and admin account, edited through the admin panel |
| `uploads/*` | The logo and favicon you uploaded |

So pushing code never overwrites what you changed in the admin panel.

### One-time setup

1. **FTP account (DirectAdmin → FTP Management → Create FTP Account).** Restrict its directory to `/domains/signalai.com.ng/public_html`, so it can't reach any other site on the hosting plan. Use a long random password.
2. **GitHub secrets (repository → Settings → Secrets and variables → Actions → New repository secret):**
   - `FTP_SERVER`: the FTP host, for example `da17.host-ww.net`
   - `FTP_USERNAME`: the full FTP user name DirectAdmin shows, for example `deploy@signalai.com.ng`
   - `FTP_PASSWORD`: its password
3. **Optional approval step:** repository → Settings → Environments → `production` → add yourself as a required reviewer, and every deploy waits for your click.
4. Push to `main`, or run the workflow by hand from the **Actions** tab (**Test and deploy → Run workflow**).

If the FTP server doesn't support TLS, the deploy fails safely with a TLS error. Ask WhoGoHost to enable FTPS. Don't switch `protocol` to plain `ftp`, which would send the password unencrypted.

### First install on a new server

The deploy uploads the code, but `app/config.php` has to be created once by hand on the server: copy `app/config.example.php` to `app/config.php` in the file manager and fill in `APP_SECRET` (and `ADMIN_EMAIL` / `ADMIN_PASSWORD` for the first sign-in). Then sign in, change the password and turn on two-step verification.

## Repository layout

```
site/                       exactly what lives in public_html
  index.php                 entry point
  .htaccess                 HTTPS + www redirect, security headers, blocks app/, data, dotfiles, archives, stray PHP
  admin/                    admin panel (HTML, CSS, JS)
  assets/                   site script and self-hosted three.js
  uploads/.htaccess         uploaded images are served inert, in a sandbox
  app/                      the application (refused to visitors by three layers of rules)
    bootstrap.php           routes: website, contact form, admin API
    lib/                    Core, Store, Secret, RateLimit, Auth (bcrypt + TOTP), Schema, Render, Mailer
    views/site.html         the page template
    schema.json             every editable field (drives the admin forms and validation)
    defaults.json           the default text
    vendor/PHPMailer/       PHPMailer 7.3.0 (LGPL-2.1)
    config.example.php      template for the server-only config.php
tests/                      run with npm test (needs PHP 8.2+ and Node 20+)
.github/workflows/deploy.yml
```

## Working on it locally

```bash
npm install          # test tools only
npm start            # http://localhost:8080 and /admin/  (PHP built-in server)
npm test             # upload-path check + functional + attack tests
npm run test:qa      # browser QA at 4 screen sizes (needs Chrome; set CHROME_PATH)
```

Locally the site runs in development mode with a generated secret; sign in with the email and password set in the `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables.

## Email setup

In Admin → Email settings, enter your mail server and press **Send test email**.

| Provider | Server | Port | Security |
|---|---|---|---|
| WhoGoHost / DirectAdmin mailbox | `mail.signalai.com.ng` | 465 | SSL/TLS |
| Google Workspace | `smtp.gmail.com` | 587 | STARTTLS (app password) |
| Microsoft 365 | `smtp.office365.com` | 587 | STARTTLS |
| Zoho Mail | `smtp.zoho.com` | 465 | SSL/TLS |

Set SPF, DKIM and DMARC on the domain so the emails don't land in spam.

## Security

See [SECURITY.md](SECURITY.md) for the audit, the attacks the site is tested against on every deploy, and the go-live checklist.

The first version of this site was a Node.js app; it is in the git history (commits `11c991d` and `36d3d70`) but is no longer used.

Deployment: the server pulls `main` every 5 minutes; a new commit re-publishes the whole `site/` folder.
