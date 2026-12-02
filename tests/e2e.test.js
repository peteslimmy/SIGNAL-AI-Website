// End-to-end test: fake SMTP server + the real app process.
const { SMTPServer } = require('smtp-server');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const APP = require('path').resolve(__dirname, '..');
const BASE = 'http://127.0.0.1:3111';
const mails = [];
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name); } };

const smtp = new SMTPServer({
  authOptional: false, secure: false, disabledCommands: ['STARTTLS'],
  onAuth(auth, s, cb) { auth.username === 'mailer@signalai.com.ng' && auth.password === 'S3cret-app-pass' ? cb(null, { user: 1 }) : cb(new Error('bad auth')); },
  onData(stream, session, cb) { let d = ''; stream.on('data', c => (d += c)); stream.on('end', () => { mails.push({ to: session.envelope.rcptTo.map(r => r.address), raw: d }); cb(); }); }
});

(async () => {
  await new Promise(r => smtp.listen(2525, '127.0.0.1', r));
  const data = fs.mkdtempSync('/tmp/cmsdata-');
  const up = fs.mkdtempSync('/tmp/cmsup-');
  const app = spawn('node', [require('path').join(__dirname, 'phpserve.js')], { cwd: APP, env: { ...process.env, PORT: '3111', DATA_DIR: data, UPLOAD_DIR: up, APP_SECRET: 'x'.repeat(40), ADMIN_EMAIL: 'pete@signalai.com.ng', ADMIN_PASSWORD: 'correct horse battery', NODE_ENV: 'development' } });
  let log = ''; app.stdout.on('data', d => (log += d)); app.stderr.on('data', d => (log += d));
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/healthz'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  let cookie = '', csrf = '';
  const req = async (method, url, body, extra = {}) => {
    const h = { ...(cookie ? { cookie } : {}), ...(extra.headers || {}) };
    if (csrf && method !== 'GET' && !extra.noCsrf) h['x-csrf-token'] = csrf;
    let b;
    if (body instanceof FormData) b = body; else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(BASE + url, { method, headers: h, body: b });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { s: r.status, j, h: r.headers };
  };
  try {
    console.log('Public site');
    let r = await req('GET', '/');
    ok(r.s === 200 && r.j.includes('We find the gaps. AI closes them.'), 'home page renders default content');
    ok(!/\{\{/.test(r.j), 'no unrendered placeholders');
    ok((r.h.get('content-security-policy') || '').includes("default-src 'self'"), 'CSP header present');
    r = await req('GET', '/assets/site.js'); ok(r.s === 200, 'site.js served');
    r = await req('GET', '/robots.txt'); ok(String(r.j).includes('Disallow: /admin'), 'robots.txt blocks admin');

    console.log('Auth');
    r = await req('GET', '/api/admin/content'); ok(r.s === 401, 'admin API needs login');
    r = await req('POST', '/api/auth/login', { email: 'pete@signalai.com.ng', password: 'wrong password' }); ok(r.s === 401, 'wrong password rejected');
    r = await req('POST', '/api/auth/login', { email: 'PETE@signalai.com.ng', password: 'correct horse battery' }); ok(r.s === 200 && r.j.csrf, 'login works');
    csrf = r.j.csrf;
    ok(/HttpOnly/i.test(r.h.get('set-cookie')) && /SameSite=Strict/i.test(r.h.get('set-cookie')), 'session cookie is HttpOnly + SameSite=Strict');
    r = await req('PUT', '/api/admin/content', { content: {} }, { noCsrf: true }); ok(r.s === 403, 'write without CSRF token is refused');

    console.log('Content');
    r = await req('GET', '/api/admin/content'); ok(r.s === 200 && Array.isArray(r.j.schema), 'content + schema returned');
    const c = r.j.content;
    c.hero.headline = 'Close every gap <script>alert(1)</script>';
    c.contact.phone = '+234 803 123 4567'; c.contact.email = 'hello@signalai.com.ng';
    c.faq.items.push({ q: 'Do you offer support?', a: 'Yes, 24/7.' });
    c.social.linkedin = 'javascript:alert(1)';
    r = await req('PUT', '/api/admin/content', { content: c }); ok(r.s === 400 && /LinkedIn/.test(r.j.error), 'bad URL rejected');
    c.social.linkedin = 'https://www.linkedin.com/company/signal-ai';
    c.bogus = 'x';
    r = await req('PUT', '/api/admin/content', { content: c }); ok(r.s === 200, 'content saved');
    ok(!('bogus' in r.j.content), 'unknown fields dropped');
    r = await req('GET', '/');
    ok(r.j.includes('Close every gap &lt;script&gt;'), 'headline updated and escaped');
    ok(r.j.includes('tel:+2348031234567') && r.j.includes('mailto:hello@signalai.com.ng'), 'phone and email shown');
    ok(r.j.includes('Do you offer support?'), 'new FAQ shown');
    ok(r.j.includes('linkedin.com/company/signal-ai'), 'social link shown');

    console.log('Legal pages, cookies and logo size');
    for (const [u, t] of [['/privacy', 'Privacy Policy'], ['/terms', 'Terms and Conditions'], ['/cookies', 'Cookie Policy']]) {
      r = await req('GET', u); ok(r.s === 200 && r.j.includes('<h1>' + t + '</h1>') && r.j.includes('hello@signalai.com.ng'), u + ' renders with contact details filled in');
      ok(!/\{\{/.test(r.j), u + ' has no unfilled placeholders');
    }
    r = await req('GET', '/privacy-policy'); ok(r.s === 200 && r.j.includes('Privacy Policy'), 'old-style privacy URL redirects');
    r = await req('GET', '/'); ok(/href="\/privacy"/.test(r.j) && /href="\/terms"/.test(r.j) && /href="\/cookies"/.test(r.j) && r.j.includes('data-cookie-settings') && r.j.includes('id="cookie-root"'), 'home footer links legal pages and cookie settings');
    ok(r.j.includes('--logo-h:36px'), 'default logo height is 36px');
    r = await req('GET', '/sitemap.xml'); ok(r.j.includes('/privacy') && r.j.includes('/terms') && r.j.includes('/cookies'), 'sitemap lists legal pages');
    r = await req('GET', '/assets/consent.js'); ok(r.s === 200 && r.j.includes('sai_consent'), 'cookie notice script served');
    r = await req('GET', '/api/admin/content'); const lc = r.j.content;
    lc.brand.logoSize = '76'; lc.legal.privacy = '## Hello\n\nSee [site](javascript:alert(1)) and <img src=x onerror=alert(1)> and **bold** and [ok](https://example.com).\n\n- one\n- two';
    r = await req('PUT', '/api/admin/content', { content: lc }); ok(r.s === 200, 'logo size and policy text saved');
    r = await req('GET', '/'); ok(r.j.includes('--logo-h:76px'), 'logo size applied to the website');
    r = await req('GET', '/privacy');
    ok(r.j.includes('<h2>Hello</h2>') && r.j.includes('<strong>bold</strong>') && r.j.includes('<li>two</li>') && r.j.includes('href="https://example.com"'), 'policy markup renders');
    ok(!r.j.includes('<img src=x') && !/href="javascript/i.test(r.j), 'policy text cannot inject HTML or javascript: links');
    lc.brand.logoSize = '9999';
    r = await req('PUT', '/api/admin/content', { content: lc }); ok(r.s === 400, 'invalid logo size rejected');
    lc.brand.logoSize = '36';
    r = await req('PUT', '/api/admin/content', { content: lc }); ok(r.s === 200, 'logo size reset');
    console.log('Uploads');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    let fd = new FormData(); fd.append('file', new Blob([png]), 'logo.png');
    r = await req('POST', '/api/admin/upload/logo', fd); ok(r.s === 200 && r.j.url.startsWith('/uploads/logo-'), 'logo uploaded');
    const logoUrl = r.j.url;
    r = await req('GET', logoUrl); ok(r.s === 200 && /sandbox/.test(r.h.get('content-security-policy')), 'upload served with sandbox CSP');
    r = await req('GET', '/'); ok(r.j.includes(`src="${logoUrl}"`), 'logo used on the site');
    fd = new FormData(); fd.append('file', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>']), 'evil.svg');
    r = await req('POST', '/api/admin/upload/favicon', fd); ok(r.s === 400, 'SVG with script rejected');
    fd = new FormData(); fd.append('file', new Blob(['<?php echo 1; ?>']), 'x.png');
    r = await req('POST', '/api/admin/upload/logo', fd); ok(r.s === 400, 'fake PNG rejected');
    fd = new FormData(); fd.append('file', new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#8e1022"/></svg>']), 'fav.svg');
    r = await req('POST', '/api/admin/upload/favicon', fd); ok(r.s === 200, 'clean SVG favicon accepted');
    r = await req('GET', '/'); ok(r.j.includes('rel="icon" href="/uploads/favicon-'), 'favicon tag updated');

    console.log('Email settings');
    r = await req('PUT', '/api/admin/settings', { smtp: { host: '127.0.0.1', port: 2525, security: 'none', user: 'mailer@signalai.com.ng', password: 'S3cret-app-pass', fromName: 'Signal AI', fromEmail: 'mailer@signalai.com.ng' }, notify: { to: 'pete@signalai.com.ng', autoReply: true, autoReplySubject: 'Thanks {name}', autoReplyBody: 'Hello {name}, about {need}.', replySignature: '\n-- Signal AI' }, privacy: { retentionDays: 365 } });
    ok(r.s === 200 && r.j.settings.smtp.hasPassword && !JSON.stringify(r.j).includes('S3cret'), 'settings saved, password not returned');
    const stored = fs.readFileSync(path.join(data, 'settings.json'), 'utf8');
    ok(!stored.includes('S3cret-app-pass'), 'password encrypted at rest');
    r = await req('POST', '/api/admin/settings/test', { to: 'pete@signalai.com.ng' }); ok(r.s === 200, 'test email sent');
    await new Promise(r2 => setTimeout(r2, 400));
    ok(mails.some(m => m.raw.includes('test email')), 'test email received by SMTP server');

    console.log('Contact form');
    const before = mails.length;
    r = await req('POST', '/api/contact', { name: 'Ada Obi', organisation: 'Kogi State IRS', email: 'ada@example.com', phone: '0803', need: 'Revenue assurance platform', message: 'We need to plug IGR leakages.', website: '' });
    ok(r.s === 200 && /received/.test(r.j.message), 'visitor message accepted');
    r = await req('POST', '/api/contact', { name: 'Bot', email: 'bot@example.com', message: 'spam spam', website: 'http://spam' }); ok(r.s === 200, 'honeypot silently accepted');
    r = await req('POST', '/api/contact', { name: '', email: 'x', message: '' }); ok(r.s === 400, 'invalid message rejected');
    await new Promise(r2 => setTimeout(r2, 800));
    const fresh = mails.slice(before);
    ok(fresh.some(m => m.to.includes('pete@signalai.com.ng') && /New enquiry/.test(m.raw) && /Reply-To:.*ada@example\.com/i.test(m.raw)), 'team alert sent with Reply-To visitor');
    ok(fresh.some(m => m.to.includes('ada@example.com') && /Thanks Ada Obi/.test(m.raw)), 'automatic reply sent to visitor');
    ok(!fresh.some(m => m.to.includes('bot@example.com')), 'no email for honeypot spam');

    console.log('Inbox');
    r = await req('GET', '/api/admin/messages'); ok(r.j.messages.length === 1 && r.j.unread === 1, 'one unread message in inbox');
    const id = r.j.messages[0].id;
    r = await req('GET', `/api/admin/messages/${id}`); ok(r.j.message.status === 'read', 'opening marks it read');
    r = await req('POST', `/api/admin/messages/${id}/reply`, { subject: 'Re: IGR', body: 'Dear Ada, happy to help.' });
    ok(r.s === 200 && r.j.message.status === 'replied' && r.j.message.replies.length === 1, 'reply sent and recorded');
    await new Promise(r2 => setTimeout(r2, 400));
    ok(mails.some(m => m.to.includes('ada@example.com') && m.raw.includes('happy to help')), 'reply delivered to visitor');
    r = await req('PATCH', `/api/admin/messages/${id}`, { status: 'archived' }); ok(r.s === 200, 'archive works');
    r = await req('DELETE', `/api/admin/messages/${id}`); ok(r.s === 200, 'delete works');

    console.log('Account');
    r = await req('POST', '/api/admin/account/password', { current: 'wrong', next: 'another long password' }); ok(r.s === 400, 'wrong current password refused');
    const oldCookie = cookie;
    r = await req('POST', '/api/admin/account/password', { current: 'correct horse battery', next: 'another long password' }); ok(r.s === 200, 'password changed');
    csrf = r.j.csrf;
    const saved = cookie; cookie = oldCookie;
    r = await req('GET', '/api/admin/content'); ok(r.s === 401, 'old sessions signed out after password change');
    cookie = saved;
    r = await req('GET', '/api/admin/content'); ok(r.s === 200, 'new session still works');
    r = await req('POST', '/api/auth/logout'); cookie = '';
    r = await req('GET', '/api/admin/content'); ok(r.s === 401, 'logout works');
  } catch (e) { fail++; console.error(e); }
  app.kill(); smtp.close();
  if (fail) console.log('\nserver log:\n' + log);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
