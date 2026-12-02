'use strict';
require('dotenv').config();

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');

const store = require('./lib/store');
const auth = require('./lib/auth');
const mailer = require('./lib/mailer');
const { render, invalidate } = require('./lib/render');
const { DEFAULTS, SCHEMA, sanitizeContent, withDefaults, isEmail, clean } = require('./lib/schema');

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, 'uploads'));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const content = () => withDefaults(store.load('content', DEFAULTS));
const messages = () => store.load('messages', []);
auth.account();

const app = express();
app.disable('x-powered-by');
/* Only trust X-Forwarded-For when a proxy we control sets it; otherwise visitors could fake their IP to dodge rate limits. */
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));
const safeUrl = (u, base = 'https://www.signalai.com.ng/') => { try { return new URL(u || base, base).href; } catch { return base; } };

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  next();
});
app.use(express.json({ limit: '300kb' }));

/* ---------- public website ---------- */
app.get(['/', '/index.html'], (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(render(content()));
});
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), { maxAge: '7d', index: false }));
app.use('/uploads', express.static(UPLOAD_DIR, {
  maxAge: '30d', index: false, dotfiles: 'deny',
  setHeaders: res => {
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.set('X-Content-Type-Options', 'nosniff');
  }
}));
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nDisallow: /api\nSitemap: ${safeUrl('/sitemap.xml', safeUrl(content().seo.url))}\n`));
app.get('/sitemap.xml', (req, res) => {
  const url = safeUrl(content().seo.url);
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url.replace(/&/g, '&amp;')}</loc><changefreq>monthly</changefreq></url></urlset>`);
});
app.get('/healthz', (req, res) => res.json({ ok: true }));

/* ---------- contact form ---------- */
const NEEDS = ['A gap analysis', 'Fintech or payment application', 'Agentic AI or enterprise system', 'Revenue assurance platform', 'Consulting and advisory', 'Something else'];
const contactGlobal = rateLimit({ windowMs: 60 * 60 * 1000, limit: 120, keyGenerator: () => 'all', standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'We are receiving a lot of messages right now. Please try again shortly or email us directly.' } });
const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many messages from your connection. Please try again later or email us directly.' } });

app.post('/api/contact', contactGlobal, contactLimiter, (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true, message: content().contact.formSuccess });
  const m = {
    id: crypto.randomUUID(),
    name: clean(b.name, 100).replace(/[\r\n]/g, ' '),
    organisation: clean(b.organisation, 150).replace(/[\r\n]/g, ' '),
    email: clean(b.email, 200).toLowerCase(),
    phone: clean(b.phone, 40).replace(/[\r\n]/g, ' '),
    need: NEEDS.includes(b.need) ? b.need : 'Something else',
    message: clean(b.message, 5000),
    createdAt: new Date().toISOString(),
    status: 'new',
    replies: [],
    emailError: ''
  };
  if (!m.name) return res.status(400).json({ error: 'Please enter your name.' });
  if (!m.email || !isEmail(m.email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (m.message.length < 5) return res.status(400).json({ error: 'Please tell us a little about your challenge.' });
  store.save('messages', [m, ...messages()].slice(0, 5000));
  res.json({ ok: true, message: content().contact.formSuccess });
  mailer.notifyNewMessage(m).catch(err => {
    console.error('[mail] notification failed:', err.message);
    const all = messages();
    const x = all.find(y => y.id === m.id);
    if (x) { x.emailError = String(err.message).slice(0, 300); store.save('messages', all); }
  });
});

/* ---------- admin: auth ---------- */
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, skipSuccessfulRequests: true, message: { error: 'Too many sign-in attempts. Wait 15 minutes and try again.' } });

const loginGlobal = rateLimit({ windowMs: 60 * 1000, limit: 30, keyGenerator: () => 'all', standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Try again in a minute.' } });
app.post('/api/auth/login', loginGlobal, loginLimiter, async (req, res) => {
  const { email, password, code } = req.body || {};
  const r = await auth.login(email, password, code);
  if (!r.ok) return res.status(r.status).json({ error: r.error, need2fa: r.need2fa || undefined });
  const s = auth.issue(res);
  res.json({ ok: true, email: s.e, csrf: s.c });
});
app.post('/api/auth/logout', (req, res) => {
  if (auth.verify(auth.readCookie(req))) auth.revokeAll();
  auth.clear(res);
  res.json({ ok: true });
});
app.get('/api/auth/me', (req, res) => {
  const s = auth.verify(auth.readCookie(req));
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  res.json({ email: s.e, csrf: s.c });
});

const admin = express.Router();
admin.use(auth.requireAdmin);
admin.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

/* ---------- admin: content ---------- */
admin.get('/content', (req, res) => res.json({ content: content(), schema: SCHEMA }));
admin.put('/content', (req, res) => {
  const { content: next, errors } = sanitizeContent(req.body && req.body.content, content());
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const cur = content();
  next.brand.logo = cur.brand.logo;
  next.brand.favicon = cur.brand.favicon;
  store.save('content', next);
  invalidate();
  res.json({ ok: true, content: next });
});

/* ---------- admin: logo and favicon ---------- */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, parts: 3, headerPairs: 50 } });
function sniff(buf) {
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 4 && buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'ico';
  const head = buf.slice(0, 2048).toString('utf8').replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  return null;
}
/* Deny-list for SVG uploads. Uploads are also served with a sandboxing CSP, so this is a second line of defence. */
function unsafeSvg(text) {
  return /<\s*(script|foreignObject|iframe|embed|object|animate|animateTransform|animateMotion|set|handler|listener|a\b)/i.test(text)
    || /\son[a-z]+\s*=|javascript:|vbscript:|data:text\/html|<!ENTITY|<!DOCTYPE[^>]*\[|&#|expression\s*\(|@import|url\s*\(\s*["']?\s*(?!#)/i.test(text)
    || /(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/(?:png|jpe?g|gif|webp);)/i.test(text);
}
const ALLOWED = { logo: ['png', 'jpg', 'webp', 'svg'], favicon: ['png', 'ico', 'svg'] };

admin.post('/upload/:kind', (req, res) => {
  const kind = req.params.kind;
  if (!ALLOWED[kind]) return res.status(404).json({ error: 'Unknown upload type.' });
  upload.single('file')(req, res, err => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 2 MB.' : 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'Choose a file to upload.' });
    const type = sniff(req.file.buffer);
    if (!type || !ALLOWED[kind].includes(type)) return res.status(400).json({ error: `Use ${ALLOWED[kind].map(t => t.toUpperCase()).join(', ')} for the ${kind}.` });
    if (type === 'svg' && unsafeSvg(req.file.buffer.toString('utf8'))) return res.status(400).json({ error: 'This SVG contains scripts or external links. Export a plain SVG or use PNG.' });
    const name = `${kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${type}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), req.file.buffer);
    const c = content();
    const old = c.brand[kind];
    c.brand[kind] = `/uploads/${name}`;
    store.save('content', c);
    invalidate();
    if (old && old.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(old)), { force: true }, () => {});
    res.json({ ok: true, url: c.brand[kind] });
  });
});
admin.delete('/upload/:kind', (req, res) => {
  const kind = req.params.kind;
  if (!ALLOWED[kind]) return res.status(404).json({ error: 'Unknown upload type.' });
  const c = content();
  const old = c.brand[kind];
  c.brand[kind] = '';
  store.save('content', c);
  invalidate();
  if (old && old.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(old)), { force: true }, () => {});
  res.json({ ok: true });
});

/* ---------- admin: messages ---------- */
function purgeOld() {
  const days = mailer.settings().privacy.retentionDays;
  if (!days) return;
  const cutoff = Date.now() - days * 86400000;
  const all = messages();
  const kept = all.filter(m => Date.parse(m.createdAt) >= cutoff);
  if (kept.length !== all.length) store.save('messages', kept);
}
setInterval(purgeOld, 6 * 60 * 60 * 1000).unref();
purgeOld();

const summary = m => ({ id: m.id, name: m.name, organisation: m.organisation, email: m.email, need: m.need, createdAt: m.createdAt, status: m.status, snippet: m.message.slice(0, 140), replies: m.replies.length, emailError: m.emailError });
admin.get('/messages', (req, res) => {
  const all = messages();
  res.json({ messages: all.map(summary), unread: all.filter(m => m.status === 'new').length });
});
admin.get('/messages/:id', (req, res) => {
  const all = messages();
  const m = all.find(x => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  if (m.status === 'new') { m.status = 'read'; store.save('messages', all); }
  res.json({ message: m });
});
admin.patch('/messages/:id', (req, res) => {
  const all = messages();
  const m = all.find(x => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const st = req.body && req.body.status;
  if (!['new', 'read', 'replied', 'archived'].includes(st)) return res.status(400).json({ error: 'Unknown status.' });
  m.status = st;
  store.save('messages', all);
  res.json({ ok: true, message: m });
});
admin.delete('/messages/:id', (req, res) => {
  const all = messages();
  const kept = all.filter(x => x.id !== req.params.id);
  if (kept.length === all.length) return res.status(404).json({ error: 'Message not found.' });
  store.save('messages', kept);
  res.json({ ok: true });
});
admin.post('/messages/:id/reply', async (req, res) => {
  const all = messages();
  const m = all.find(x => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const subject = clean(req.body && req.body.subject, 200);
  const body = clean(req.body && req.body.body, 10000);
  if (!subject || !body) return res.status(400).json({ error: 'Write a subject and a reply.' });
  try {
    await mailer.sendReply(m, subject, body);
  } catch (err) {
    return res.status(502).json({ error: `Email could not be sent: ${err.message}` });
  }
  const fresh = messages();
  const x = fresh.find(y => y.id === m.id) || m;
  x.replies.push({ subject, body, sentAt: new Date().toISOString(), by: req.admin.e });
  x.status = 'replied';
  store.save('messages', fresh);
  res.json({ ok: true, message: x });
});

/* ---------- admin: email settings ---------- */
admin.get('/settings', (req, res) => res.json(mailer.publicSettings()));
admin.put('/settings', (req, res) => {
  const { errors } = mailer.updateSettings(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  res.json({ ok: true, settings: mailer.publicSettings() });
});
admin.post('/settings/test', async (req, res) => {
  try {
    await mailer.sendTest(clean(req.body && req.body.to, 200));
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({ error: `Test failed: ${err.message}` });
  }
});

/* ---------- admin: account ---------- */
admin.post('/account/password', async (req, res) => {
  const err = await auth.changePassword(req.body && req.body.current, req.body && req.body.next);
  if (err) return res.status(400).json({ error: err });
  const s = auth.issue(res);
  res.json({ ok: true, csrf: s.c });
});
admin.get('/account', (req, res) => res.json({ email: req.admin.e, twoFactor: auth.twoFactorOn() }));
admin.post('/account/2fa/setup', async (req, res) => {
  if (!(await auth.checkPassword(req.body && req.body.password))) return res.status(400).json({ error: 'Your password is not correct.' });
  res.json(auth.startTwoFactor());
});
admin.post('/account/2fa/enable', (req, res) => {
  const err = auth.enableTwoFactor(req.body && req.body.code);
  if (err) return res.status(400).json({ error: err });
  res.json({ ok: true });
});
admin.post('/account/2fa/disable', async (req, res) => {
  const err = await auth.disableTwoFactor(req.body && req.body.password, req.body && req.body.code);
  if (err) return res.status(400).json({ error: err });
  res.json({ ok: true });
});
admin.post('/account/email', async (req, res) => {
  if (!(await auth.checkPassword(req.body && req.body.password))) return res.status(400).json({ error: 'Your password is not correct.' });
  const err = auth.changeEmail(req.body && req.body.email);
  if (err) return res.status(400).json({ error: err });
  const s = auth.issue(res);
  res.json({ ok: true, email: s.e, csrf: s.c });
});

app.use('/api/admin', admin);

/* ---------- admin panel files ---------- */
app.use('/admin', (req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); res.set('Cache-Control', 'no-store'); next(); },
  express.static(path.join(__dirname, 'public', 'admin'), { index: 'index.html' }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((req, res) => res.status(404).type('text').send('Page not found'));
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That request is too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(PORT, () => {
  console.log(`Signal AI website: http://localhost:${PORT}`);
  console.log(`Admin panel:       http://localhost:${PORT}/admin`);
});
