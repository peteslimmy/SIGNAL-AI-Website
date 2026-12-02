'use strict';
/* Single admin account.
   - bcrypt-hashed password (cost 12), optional TOTP two-factor (RFC 6238) with replay protection
   - stateless signed session cookie (__Host- prefixed over HTTPS) carrying a CSRF token
   - a version number in the account record: bumping it (password change, sign-out) revokes every session
   - account lockout after repeated failures, independent of the caller's IP address */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');
const { hmac, encrypt, decrypt } = require('./secret');

const TTL_MS = 8 * 60 * 60 * 1000;
const MIN_PASSWORD = 10;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores anything past 72 bytes
const LOCK_AFTER = 10;
const LOCK_MS = 15 * 60 * 1000;
const secureCookie = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production';
const COOKIE = secureCookie ? '__Host-sai_admin' : 'sai_admin';
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 12);

function account() {
  return store.load('auth', () => {
    const email = (process.env.ADMIN_EMAIL || 'admin@signalai.com.ng').trim().toLowerCase();
    let password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < MIN_PASSWORD || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
      password = crypto.randomBytes(12).toString('base64url');
      console.warn('\n[auth] ADMIN_PASSWORD missing, shorter than 10 characters or longer than 72 bytes.');
      console.warn(`[auth] First-run admin login → email: ${email}  password: ${password}`);
      console.warn('[auth] Sign in and change it under Account.\n');
    }
    return { email, hash: bcrypt.hashSync(password, 12), v: 1, totpEnc: '', totpLast: 0, updatedAt: new Date().toISOString() };
  });
}
const update = patch => store.save('auth', { ...account(), ...patch, updatedAt: new Date().toISOString() });

/* ---------- TOTP (authenticator apps) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32encode(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32decode(s) {
  let bits = 0, val = 0; const out = [];
  for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = ((val << 5) | B32.indexOf(c)) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function hotp(key, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
/* Returns the matching time step (to block replays), or 0. Accepts one step of clock drift either side. */
function totpStep(secret, code, lastStep) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return 0;
  const key = b32decode(secret);
  const now = Math.floor(Date.now() / 30000);
  for (const s of [now - 1, now, now + 1]) if (s > (lastStep || 0) && same(hotp(key, s), c)) return s;
  return 0;
}
const twoFactorOn = () => Boolean(account().totpEnc);
let pendingTotp = null; // { secret, exp } — exists only while the admin is setting up 2FA

/* ---------- sessions ---------- */
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(body)}`;
}
function verify(token) {
  if (!token || typeof token !== 'string' || token.length > 2000) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig || !same(sig, hmac(body))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const acc = account();
    if (typeof p.x !== 'number' || p.x < Date.now() || p.v !== acc.v || p.e !== acc.email) return null;
    return p;
  } catch {
    return null;
  }
}
function readCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}
function issue(res) {
  const acc = account();
  const payload = { e: acc.email, v: acc.v, x: Date.now() + TTL_MS, c: crypto.randomBytes(24).toString('base64url') };
  res.cookie(COOKIE, sign(payload), { httpOnly: true, sameSite: 'strict', secure: secureCookie, maxAge: TTL_MS, path: '/' });
  return payload;
}
function clear(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/' });
}
/* Sign-out revokes the session server-side, so a copied cookie stops working too. */
function revokeAll() {
  update({ v: account().v + 1 });
}

/* ---------- sign-in with lockout ---------- */
const lock = { fails: 0, until: 0 };
async function login(email, password, code) {
  if (lock.until > Date.now()) {
    await bcrypt.compare('x', DUMMY_HASH);
    return { ok: false, status: 429, error: 'Sign-in is locked for 15 minutes after too many failed attempts.' };
  }
  const acc = account();
  const pw = String(password || '');
  const okEmail = same(String(email || '').trim().toLowerCase(), acc.email);
  const okPass = Buffer.byteLength(pw) <= MAX_PASSWORD_BYTES && (await bcrypt.compare(pw, okEmail ? acc.hash : DUMMY_HASH));
  if (okEmail && okPass && acc.totpEnc) {
    if (!code) return { ok: false, status: 401, need2fa: true, error: 'Enter the 6-digit code from your authenticator app.' };
    const step = totpStep(decrypt(acc.totpEnc), code, acc.totpLast);
    if (step) { update({ totpLast: step }); lock.fails = 0; return { ok: true }; }
  } else if (okEmail && okPass) {
    lock.fails = 0;
    return { ok: true };
  }
  if (++lock.fails >= LOCK_AFTER) {
    lock.fails = 0;
    lock.until = Date.now() + LOCK_MS;
    console.warn(`[auth] admin sign-in locked for 15 minutes after ${LOCK_AFTER} failed attempts`);
  }
  return { ok: false, status: 401, need2fa: Boolean(code), error: code ? 'That code is not correct or has already been used.' : 'Email or password is not correct.' };
}

async function checkPassword(password) {
  const pw = String(password || '');
  return Buffer.byteLength(pw) <= MAX_PASSWORD_BYTES && bcrypt.compare(pw, account().hash);
}

async function changePassword(current, next) {
  if (!(await checkPassword(current))) return 'Your current password is not correct.';
  if (typeof next !== 'string' || next.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for the new password.`;
  if (Buffer.byteLength(next) > MAX_PASSWORD_BYTES) return 'Use at most 72 characters (fewer if you use emoji or accented letters).';
  if (next === current) return 'Choose a password different from the current one.';
  update({ hash: await bcrypt.hash(next, 12), v: account().v + 1 });
  return null;
}

function changeEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e) || e.length > 200) return 'Enter a valid email address.';
  update({ email: e, v: account().v + 1 });
  return null;
}

/* ---------- two-factor setup ---------- */
function startTwoFactor() {
  const secret = b32encode(crypto.randomBytes(20));
  pendingTotp = { secret, exp: Date.now() + 10 * 60 * 1000 };
  const acc = account();
  const uri = `otpauth://totp/${encodeURIComponent(`Signal AI Admin:${acc.email}`)}?secret=${secret}&issuer=${encodeURIComponent('Signal AI Admin')}&algorithm=SHA1&digits=6&period=30`;
  return { secret: secret.match(/.{1,4}/g).join(' '), uri };
}
function enableTwoFactor(code) {
  if (!pendingTotp || pendingTotp.exp < Date.now()) return 'Setup expired. Start again.';
  const step = totpStep(pendingTotp.secret, code, 0);
  if (!step) return 'That code is not correct. Check the time on your phone and try again.';
  update({ totpEnc: encrypt(pendingTotp.secret), totpLast: step });
  pendingTotp = null;
  return null;
}
async function disableTwoFactor(password, code) {
  const acc = account();
  if (!(await checkPassword(password))) return 'Your password is not correct.';
  const step = totpStep(decrypt(acc.totpEnc), code, acc.totpLast);
  if (!step) return 'That code is not correct.';
  update({ totpEnc: '', totpLast: 0 });
  return null;
}

/* Guards every /api/admin route: valid session, and a matching CSRF header on anything that changes data. */
function requireAdmin(req, res, next) {
  const session = verify(readCookie(req));
  if (!session) return res.status(401).json({ error: 'Please sign in.' });
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !same(req.get('x-csrf-token') || '', session.c)) {
    return res.status(403).json({ error: 'Security token missing or expired. Reload the page.' });
  }
  req.admin = session;
  next();
}

module.exports = {
  account, issue, clear, login, revokeAll, checkPassword, changePassword, changeEmail, requireAdmin, readCookie, verify,
  twoFactorOn, startTwoFactor, enableTwoFactor, disableTwoFactor, _totp: { hotp, b32decode }
};
