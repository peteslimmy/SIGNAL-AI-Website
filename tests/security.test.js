// Adversarial test suite: every check is an attack that must FAIL against the app.
const { SMTPServer } = require('smtp-server');
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const APP = require('path').resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mails = [];
const smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], onData(st, ses, cb) { let d = ''; st.on('data', c => (d += c)); st.on('end', () => { mails.push({ to: ses.envelope.rcptTo.map(r => r.address), raw: d }); cb(); }); } });

function boot(port, env = {}) {
  const data = fs.mkdtempSync('/tmp/secd-'), up = fs.mkdtempSync('/tmp/secu-');
  const p = spawn('node', [require('path').join(__dirname, 'phpserve.js')], { cwd: APP, env: { ...process.env, PORT: String(port), DATA_DIR: data, UPLOAD_DIR: up, APP_SECRET: 's'.repeat(40), ADMIN_EMAIL: 'pete@signalai.com.ng', ADMIN_PASSWORD: 'correct horse battery', NODE_ENV: 'development', ...env } });
  p.log = ''; p.stdout.on('data', d => (p.log += d)); p.stderr.on('data', d => (p.log += d));
  p.base = `http://127.0.0.1:${port}`; p.data = data;
  return p;
}
async function ready(p) { for (let i = 0; i < 60; i++) { try { await fetch(p.base + '/healthz'); return; } catch { await sleep(100); } } throw new Error('server did not start: ' + p.log); }
function client(base) {
  const c = { cookie: '', csrf: '' };
  c.req = async (method, url, body, o = {}) => {
    const h = { ...(c.cookie && !o.noCookie ? { cookie: c.cookie } : {}), ...(o.headers || {}) };
    if (c.csrf && method !== 'GET' && !o.noCsrf) h['x-csrf-token'] = o.csrf ?? c.csrf;
    let b; if (body instanceof FormData) b = body; else if (typeof body === 'string') { h['content-type'] = 'application/json'; b = body; } else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + url, { method, headers: h, body: b, redirect: 'manual' });
    const sc = r.headers.get('set-cookie'); if (sc && !o.keepCookie) c.cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { s: r.status, j, h: r.headers, raw: sc };
  };
  c.login = async (extra = {}) => { const r = await c.req('POST', '/api/auth/login', { email: 'pete@signalai.com.ng', password: 'correct horse battery', ...extra }); if (r.j && r.j.csrf) c.csrf = r.j.csrf; return r; };
  return c;
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32d = s => { let bits = 0, v = 0; const o = []; for (const ch of s.replace(/ /g, '')) { v = ((v << 5) | B32.indexOf(ch)) & 0xffff; bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(o); };
const totp = (secret, offset = 0) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset)); const h = crypto.createHmac('sha1', b32d(secret)).update(m).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };

(async () => {
  await new Promise(r => smtp.listen(2526, '127.0.0.1', r));
  const A = boot(3121); await ready(A);
  const c = client(A.base);
  try {
    console.log('Unauthenticated access to every admin route');
    const routes = [['GET', '/api/admin/content'], ['PUT', '/api/admin/content'], ['POST', '/api/admin/upload/logo'], ['DELETE', '/api/admin/upload/logo'], ['GET', '/api/admin/messages'], ['GET', '/api/admin/messages/x'], ['PATCH', '/api/admin/messages/x'], ['DELETE', '/api/admin/messages/x'], ['POST', '/api/admin/messages/x/reply'], ['GET', '/api/admin/settings'], ['PUT', '/api/admin/settings'], ['POST', '/api/admin/settings/test'], ['GET', '/api/admin/account'], ['POST', '/api/admin/account/password'], ['POST', '/api/admin/account/email'], ['POST', '/api/admin/account/2fa/setup'], ['POST', '/api/admin/account/2fa/enable'], ['POST', '/api/admin/account/2fa/disable']];
    let all401 = true; for (const [m, u] of routes) { const r = await c.req(m, u, m === 'GET' ? undefined : {}); if (r.s !== 401) { all401 = false; console.log('    open:', m, u, r.s); } }
    ok(all401, `all ${routes.length} admin routes refuse anonymous requests`);
    let r = await c.req('GET', '/api/admin/content', undefined, { headers: { cookie: 'sai_admin=eyJlIjoicGV0ZUBzaWduYWxhaS5jb20ubmciLCJ2IjoxLCJ4Ijo5OTk5OTk5OTk5OTk5LCJjIjoiYSJ9.forged' } });
    ok(r.s === 401, 'forged session cookie rejected');

    console.log('Session tampering and CSRF');
    await c.login();
    const [body, sig] = c.cookie.split('=')[1].split('.');
    const p = JSON.parse(Buffer.from(decodeURIComponent(body), 'base64url')); p.x = Date.now() + 1e12;
    r = await c.req('GET', '/api/admin/content', undefined, { headers: { cookie: `sai_admin=${Buffer.from(JSON.stringify(p)).toString('base64url')}.${sig}` }, noCookie: true });
    ok(r.s === 401, 'tampered session (extended expiry) rejected');
    r = await c.req('PUT', '/api/admin/content', { content: {} }, { noCsrf: true }); ok(r.s === 403, 'no CSRF token → 403');
    r = await c.req('PUT', '/api/admin/content', { content: {} }, { csrf: 'wrong-token-value-xxxxxxxxxxxxxx' }); ok(r.s === 403, 'wrong CSRF token → 403');
    r = await c.req('PUT', '/api/admin/content', { content: {} }, { headers: { origin: 'https://evil.example' } }); ok(!r.h.get('access-control-allow-origin'), 'no CORS headers for foreign origins');

    console.log('Mass assignment and template injection');
    const cur = (await c.req('GET', '/api/admin/content')).j.content;
    cur.brand.logo = 'https://evil.example/x.png'; cur.hero.headline = '{{{blocks.jsonld}}} {{seo.title}} <img src=x onerror=alert(1)>';
    r = await c.req('PUT', '/api/admin/content', { content: cur, __proto__: { polluted: 1 }, constructor: { prototype: { polluted: 1 } } });
    ok(r.s === 200 && r.j.content.brand.logo === '', 'logo cannot be set through the content API');
    ok(({}).polluted === undefined, 'no prototype pollution');
    r = await c.req('GET', '/');
    ok(r.j.includes('{{{blocks.jsonld}}} {{seo.title}} &lt;img src=x onerror=alert(1)&gt;'), 'placeholders and HTML in content rendered literally (no template or HTML injection)');

    console.log('Path traversal and file exposure');
    let leaks = 0;
    for (const u of ['/uploads/../data/auth.json', '/uploads/..%2f..%2fpackage.json', '/uploads/%2e%2e/server.js', '/uploads/..%5c..%5cserver.js', '/assets/../server.js', '/assets/%2e%2e%2fserver.js', '/.env', '/.git/config', '/data/auth.json', '/admin/../server.js', '/admin/%2e%2e/lib/secret.js', '/views/site.html', '/node_modules/express/package.json', '/package.json', '/uploads/.secret']) {
      r = await c.req('GET', u); if (r.s === 200) { leaks++; console.log('    leaked:', u); }
    }
    ok(leaks === 0, 'no server files reachable (15 traversal and exposure paths)');

    console.log('Upload bypasses');
    const svgs = {
      'entity-encoded javascript': '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)"><rect width="9" height="9"/></a></svg>',
      'animate href': '<svg xmlns="http://www.w3.org/2000/svg"><a><animate attributeName="href" values="javascript:alert(1)"/><text>x</text></a></svg>',
      'event handler': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
      'style url': '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css)</style></svg>',
      'xxe entity': '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"><text>&x;</text></svg>',
      'foreignObject': '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><iframe src="https://evil.example"/></foreignObject></svg>',
      'external image': '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/track.png"/></svg>'
    };
    let blocked = 0;
    for (const [k, v] of Object.entries(svgs)) { const fd = new FormData(); fd.append('file', new Blob([v]), 'x.svg'); r = await c.req('POST', '/api/admin/upload/logo', fd); if (r.s === 400) blocked++; else console.log('    accepted:', k); }
    ok(blocked === Object.keys(svgs).length, `all ${blocked} malicious SVG variants rejected`);
    let fd = new FormData(); fd.append('file', new Blob(['<html><script>alert(1)</script></html>']), 'logo.png'); r = await c.req('POST', '/api/admin/upload/logo', fd); ok(r.s === 400, 'HTML renamed to .png rejected');
    const poly = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('<script>alert(1)</script>')]);
    fd = new FormData(); fd.append('file', new Blob([poly]), 'p.html'); r = await c.req('POST', '/api/admin/upload/logo', fd);
    const u = r.j.url; r = await c.req('GET', u);
    ok(u.endsWith('.png') && r.h.get('content-type') === 'image/png' && r.h.get('x-content-type-options') === 'nosniff' && /sandbox/.test(r.h.get('content-security-policy')), 'PNG/HTML polyglot stored as .png, served as image/png with nosniff + sandbox');
    fd = new FormData(); fd.append('file', new Blob([Buffer.alloc(3 * 1024 * 1024)]), 'big.png'); r = await c.req('POST', '/api/admin/upload/logo', fd); ok(r.s === 400 && /2 MB/.test(r.j.error), 'oversize upload rejected');
    r = await c.req('POST', '/api/admin/upload/..%2f..%2fserver', new FormData()); ok([403, 404].includes(r.s), 'upload kind cannot be a path (blocked)');

    console.log('Contact form abuse');
    await c.req('PUT', '/api/admin/settings', { smtp: { host: '127.0.0.1', port: 2526, security: 'none', user: '', password: '', fromName: 'Signal AI', fromEmail: 'noreply@signalai.com.ng' }, notify: { to: 'pete@signalai.com.ng', autoReply: true, autoReplySubject: 'Thanks {name}', autoReplyBody: 'Dear {name} of {organisation}, thanks.', replySignature: '' }, privacy: { retentionDays: 365 } });
    const before = mails.length;
    r = await c.req('POST', '/api/contact', { name: 'Eve\r\nBcc: victim@example.com', organisation: 'Claim prize at http://evil.ru/win', email: 'target@example.com', message: 'Hi <script>alert(1)</script>', need: 'x"><script>' });
    ok(r.s === 200, 'contact with hostile payload accepted as plain data');
    await sleep(700);
    const got = mails.slice(before);
    ok(!got.some(m => m.to.includes('victim@example.com')) && !got.some(m => /^Bcc:/im.test(m.raw)), 'CRLF in name cannot add a Bcc recipient (no header injection)');
    const auto = got.find(m => m.to.includes('target@example.com'));
    ok(auto && !/evil\.ru/.test(auto.raw), 'links stripped from automatic reply (no spam relay)');
    r = await c.req('GET', '/api/admin/messages'); const msg = r.j.messages[0];
    ok(msg.need === 'Something else', 'unknown "need" value replaced with allowlisted value');
    r = await c.req('POST', '/api/contact', '{"name":', {}); ok(r.s === 400 && !/at |node_modules|stack/i.test(JSON.stringify(r.j)), 'malformed JSON → 400 without stack trace');
    r = await c.req('POST', '/api/contact', JSON.stringify({ name: 'x', email: 'a@b.co', message: 'x'.repeat(400000) })); ok(r.s === 413, 'oversized body → 413');
    let limited = false; for (let i = 0; i < 10; i++) { r = await c.req('POST', '/api/contact', { name: 'Flood', email: 'f@example.com', message: 'flood test ' + i }); if (r.s === 429) { limited = true; break; } }
    ok(limited, 'contact flood from one IP is rate limited');
    let spoofLimited = false; for (let i = 0; i < 10; i++) { r = await c.req('POST', '/api/contact', { name: 'Flood', email: 'f@example.com', message: 'flood ' + i }, { headers: { 'x-forwarded-for': `8.8.${i}.1` } }); if (r.s === 429) { spoofLimited = true; break; } }
    ok(spoofLimited, 'faking X-Forwarded-For does not reset the contact limit');

    console.log('Security headers');
    r = await c.req('GET', '/');
    const csp = r.h.get('content-security-policy') || '';
    ok(/script-src 'self'(;|$)/.test(csp) && !/cdnjs|unsafe-inline[^;]*script|unsafe-eval/.test(csp), "CSP: scripts only from this site (no CDN, no inline, no eval)");
    ok(/frame-ancestors 'none'/.test(csp) && r.h.get('x-frame-options'), 'clickjacking blocked');
    ok(r.h.get('strict-transport-security') && r.h.get('x-content-type-options') === 'nosniff' && r.h.get('referrer-policy') && r.h.get('permissions-policy'), 'HSTS, nosniff, Referrer-Policy and Permissions-Policy set');
    ok(!r.h.get('x-powered-by'), 'X-Powered-By hidden');
    r = await c.req('GET', '/assets/vendor/three.min.js'); ok(r.s === 200, 'three.js served locally (no third-party script)');

    console.log('Logout revokes the session');
    const stolen = c.cookie;
    await c.req('POST', '/api/auth/logout');
    r = await c.req('GET', '/api/admin/content', undefined, { headers: { cookie: stolen }, noCookie: true });
    ok(r.s === 401, 'copied cookie stops working after sign-out');

    console.log('Brute force');
    c.cookie = ''; c.csrf = '';
    let bf = 0; for (let i = 0; i < 12; i++) { r = await c.req('POST', '/api/auth/login', { email: 'pete@signalai.com.ng', password: 'guess' + i }, { headers: { 'x-forwarded-for': `10.1.${i}.9` } }); if (r.s === 429) bf++; }
    ok(bf >= 4, `faking X-Forwarded-For no longer bypasses the sign-in limit (${bf}/12 blocked)`);
  } catch (e) { fail++; console.error(e); }
  A.kill();

  /* behind a proxy (TRUST_PROXY=1): attacker rotates real IPs → account lockout still stops it */
  const P = boot(3122, { TRUST_PROXY: '1' }); await ready(P);
  const d = client(P.base);
  try {
    console.log('Distributed brute force (many IPs, behind a proxy)');
    for (let i = 0; i < 10; i++) await d.req('POST', '/api/auth/login', { email: 'pete@signalai.com.ng', password: 'wrong' + i }, { headers: { 'x-forwarded-for': `203.0.113.${i}` } });
    let r = await d.req('POST', '/api/auth/login', { email: 'pete@signalai.com.ng', password: 'correct horse battery' }, { headers: { 'x-forwarded-for': '198.51.100.7' } });
    ok(r.s === 429 && /locked/i.test(r.j.error), 'account locks after 10 failures, even from new IPs and with the right password');
  } catch (e) { fail++; console.error(e); }
  P.kill();

  const T = boot(3123); await ready(T);
  const t = client(T.base);
  try {
    console.log('Two-step verification');
    await t.login();
    let r = await t.req('POST', '/api/admin/account/2fa/setup', { password: 'nope' }); ok(r.s === 400, '2FA setup needs the password');
    r = await t.req('POST', '/api/admin/account/2fa/setup', { password: 'correct horse battery' });
    const secret = r.j.secret; ok(/^[A-Z2-7 ]{32,}$/.test(secret) && r.j.uri.startsWith('otpauth://totp/'), 'setup key issued');
    r = await t.req('POST', '/api/admin/account/2fa/enable', { code: '000000' }); ok(r.s === 400, 'wrong code does not enable 2FA');
    r = await t.req('POST', '/api/admin/account/2fa/enable', { code: totp(secret) }); ok(r.s === 200, '2FA enabled with a valid code');
    const auth = JSON.parse(fs.readFileSync(T.data + '/auth.json', 'utf8')); ok(auth.totpEnc && !JSON.stringify(auth).includes(secret.replace(/ /g, '')), '2FA secret encrypted at rest');
    await t.req('POST', '/api/auth/logout'); t.cookie = ''; t.csrf = '';
    r = await t.login(); ok(r.s === 401 && r.j.need2fa, 'password alone no longer signs in');
    r = await t.login({ code: '123456' }); ok(r.s === 401, 'wrong code refused');
    await sleep(30000 - (Date.now() % 30000) + 200);
    const code = totp(secret);
    r = await t.login({ code }); ok(r.s === 200, 'password + current code signs in');
    const again = client(T.base); r = await again.login({ code }); ok(r.s === 401, 'the same code cannot be replayed');
  } catch (e) { fail++; console.error(e); }
  T.kill();

  console.log('Production configuration');
  const NS = boot(3124, { NODE_ENV: 'production', APP_SECRET: '' }); await ready(NS).catch(() => {});
  const nsr = await fetch(NS.base + '/'); const nst = await nsr.text();
  ok(nsr.status === 500 && !/APP_SECRET|bootstrap|\.php/.test(nst), 'refuses to serve in production without APP_SECRET (500, no details leaked)');
  NS.kill();
  const PR = boot(3125, { NODE_ENV: 'production' }); await ready(PR);
  const pc = client(PR.base);
  const r = await pc.login();
  ok(/^__Host-sai_admin=/.test(r.raw) && /;\s*Secure/i.test(r.raw) && /HttpOnly/i.test(r.raw) && /SameSite=Strict/i.test(r.raw), 'production cookie: __Host- prefix, Secure, HttpOnly, SameSite=Strict');
  const home = await pc.req('GET', '/'); ok(/upgrade-insecure-requests/.test(home.h.get('content-security-policy')), 'production CSP upgrades insecure requests');
  PR.kill();

  smtp.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
