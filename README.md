# Signal AI website and admin panel

The Signal AI corporate website (www.signalai.com.ng), served by a small Node.js app with a built-in admin panel.

From the admin panel at `/admin` you can:

- **Edit every piece of text** on the home page: hero, track record, solutions, approach, sectors, revenue assurance, about, FAQ (add, remove, reorder), contact section and footer.
- **Upload the logo and favicon** (PNG, JPG, WEBP, SVG or ICO, up to 2 MB).
- **Update contact details**: address, phone, WhatsApp, email, office hours, map link and social media links.
- **Manage SEO**: page title, meta description, keywords and canonical address. The site also serves `robots.txt`, `sitemap.xml` and structured data for Google.
- **Read and answer contact messages**: enquiries land in an inbox, you get an email alert, the visitor gets an automatic acknowledgement, and you reply from the panel by email.
- **Configure SMTP** with a test button, and set how long messages are kept (data retention).

The live site needs no build step: `server.js` renders `views/site.html` with the saved content.

## Run it on Windows (for testing)

1. Install **Node.js 22 LTS** from https://nodejs.org (accept the defaults).
2. Open the project folder, then open **PowerShell** in it (Shift + right-click → *Open PowerShell window here*).
3. Create your settings file:
   ```powershell
   copy .env.example .env
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
   Open `.env` in Notepad. Paste the generated value after `APP_SECRET=`, set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` (10+ characters), and while you test on your own PC set `NODE_ENV=development` and `TRUST_PROXY=0`.
4. Install and start:
   ```powershell
   npm install
   npm start
   ```
5. Open http://localhost:3000 for the website and http://localhost:3000/admin for the admin panel.

## Put it live

Netlify drag-and-drop only hosts static files, so it cannot run this app (uploads, the inbox and email need a server). Pick one of these and point `signalai.com.ng` at it:

| Option | Good for | Notes |
|---|---|---|
| **VPS** (DigitalOcean, Contabo, Hetzner, AWS Lightsail) | Full control, lowest long-term cost | Node 22 + PM2 + Nginx + Let's Encrypt. Steps below. |
| **cPanel hosting with "Setup Node.js App"** | If your Nigerian host's plan supports Node | Upload the files, set the startup file to `server.js`, add the `.env` values in the Node.js app screen, run *NPM install*. |
| **Render.com** | Quick start, deploys from this GitHub repo | Web service, start command `npm start`. Add a **persistent disk** mounted at `/var/data` and set `DATA_DIR=/var/data/data`, `UPLOAD_DIR=/var/data/uploads`, or your edits are lost on every deploy. |
| **Docker** | Any container host | `docker build -t signal-ai .` then `docker run -d -p 3000:3000 --env-file .env -v sai-data:/app/data -v sai-uploads:/app/uploads signal-ai` |

### VPS steps (Ubuntu)

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs nginx
git clone https://github.com/peteslimmy/SIGNAL-AI-Website.git /var/www/signal-ai && cd /var/www/signal-ai
cp .env.example .env && nano .env          # APP_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, NODE_ENV=production, TRUST_PROXY=1
npm ci --omit=dev
sudo npm i -g pm2 && pm2 start server.js --name signal-ai && pm2 save && pm2 startup
```

Nginx site (`/etc/nginx/sites-available/signal-ai`), then `sudo certbot --nginx -d signalai.com.ng -d www.signalai.com.ng`:

```nginx
server {
  server_name signalai.com.ng www.signalai.com.ng;
  client_max_body_size 3m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

The admin panel must be served over **HTTPS** in production; the sign-in cookie is marked `Secure` and will not be sent over plain http.

## Setting up email

In **Admin → Email settings** enter your mail server, then press **Send test email**.

| Provider | Server | Port | Security | Password |
|---|---|---|---|---|
| Google Workspace / Gmail | smtp.gmail.com | 587 | STARTTLS | An app password (needs 2-step verification) |
| Microsoft 365 | smtp.office365.com | 587 | STARTTLS | Account password or app password; SMTP AUTH must be enabled for the mailbox |
| Zoho Mail | smtp.zoho.com | 465 | SSL/TLS | App-specific password |
| cPanel hosting mail | mail.signalai.com.ng | 465 | SSL/TLS | The mailbox password |

What happens when a visitor sends the form:

1. The message is saved to the inbox, even if email is not set up yet.
2. An alert goes to the addresses in *Send new-enquiry alerts to*, with **Reply-To set to the visitor**, so you can also answer straight from your mail app.
3. If enabled, the visitor gets the automatic acknowledgement.
4. Replies you send from the panel are emailed to the visitor and stored with the message.

If an alert fails, the message is still in the inbox and shows "Email alert failed" with the reason.

To stop your emails landing in spam, make sure the sender domain has **SPF, DKIM and DMARC** records set up with your mail provider.

## Security

See [SECURITY.md](SECURITY.md) for the full audit, the attacks it was tested against and the go-live checklist. In short:

- **Turn on two-step verification** in Admin → Account straight after your first sign-in.
- Passwords are hashed with bcrypt; sign-in is rate limited per IP and the account locks for 15 minutes after 10 failures from anywhere.
- Sessions are signed `__Host-` cookies (HttpOnly, Secure, SameSite=Strict) with a CSRF token; signing out or changing the password revokes every session.
- The SMTP password and the two-step secret are encrypted at rest and never sent back to the browser.
- Uploads are checked by content; risky SVGs are refused; uploads are served sandboxed.
- Strict Content-Security-Policy: scripts only from this site (three.js is self-hosted), no inline scripts.
- Contact form: honeypot, per-IP and site-wide rate limits, header-injection-safe email, links stripped from automatic replies so it can't be used to send spam.
- Contact messages are personal data: set a retention period in Email settings (default 365 days).

## Back up

All your data is in two folders: `data/` (content, settings, messages, admin account) and `uploads/` (logo and favicon). Back them up regularly, for example with a nightly `tar` or your host's backup tool. Keep `.env` safe too: without the same `APP_SECRET`, the saved SMTP password can't be decrypted.

## Project layout

```
server.js              routes: website, contact API, admin API
lib/schema.js          default text and the list of editable fields (add a field here and it appears in the admin)
lib/render.js          fills views/site.html with the saved content
lib/auth.js            admin sign-in, sessions, CSRF
lib/mailer.js          SMTP settings, alerts, automatic replies, replies
lib/store.js           JSON file storage in data/
lib/secret.js          APP_SECRET and encryption helpers
views/site.html        the website template
public/assets/site.js  website interactions (agent console, revenue chain, 3D icons, contact form)
public/assets/vendor/  three.js r128 (MIT), self-hosted so no third-party script runs on the site
public/admin/          admin panel
static-preview/        a standalone copy of the site with no server, for quick previews only
```
