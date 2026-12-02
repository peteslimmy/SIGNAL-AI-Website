'use strict';
/* Single admin account, bcrypt-hashed password, stateless signed session cookie with a CSRF token.
   Changing the password bumps a version number, which signs out every existing session. */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');
const { hmac } = require('./secret');

const COOKIE = 'sai_admin';
const TTL_MS = 8 * 60 * 60 * 1000;
const MIN_PASSWORD = 10;
const secureCookie = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production';

function account() {
  return store.load('auth', () => {
    let email = (process.env.ADMIN_EMAIL || 'admin@signalai.com.ng').trim().toLowerCase();
    let password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < MIN_PASSWORD) {
      password = crypto.randomBytes(9).toString('base64url');
      console.warn('\n[auth] ADMIN_PASSWORD missing or shorter than 10 characters.');
      console.warn(`[auth] First-run admin login → email: ${email}  password: ${password}`);
      console.warn('[auth] Sign in and change it under Account.\n');
    }
    return { email, hash: bcrypt.hashSync(password, 12), v: 1, updatedAt: new Date().toISOString() };
  });
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(body)}`;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = hmac(body);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const acc = account();
    if (p.x < Date.now() || p.v !== acc.v || p.e !== acc.email) return null;
    return p;
  } catch {
    return null;
  }
}

function readCookie(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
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

async function login(email, password) {
  const acc = account();
  const okEmail = String(email || '').trim().toLowerCase() === acc.email;
  const okPass = await bcrypt.compare(String(password || ''), acc.hash);
  return okEmail && okPass;
}

async function changePassword(current, next) {
  const acc = account();
  if (!(await bcrypt.compare(String(current || ''), acc.hash))) return 'Your current password is not correct.';
  if (typeof next !== 'string' || next.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for the new password.`;
  if (next.length > 200) return 'That password is too long.';
  store.save('auth', { ...acc, hash: await bcrypt.hash(next, 12), v: acc.v + 1, updatedAt: new Date().toISOString() });
  return null;
}

function changeEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) return 'Enter a valid email address.';
  const acc = account();
  store.save('auth', { ...acc, email: e, v: acc.v + 1, updatedAt: new Date().toISOString() });
  return null;
}

/* Guards every /api/admin route: valid session, and a matching CSRF header on anything that changes data. */
function requireAdmin(req, res, next) {
  const session = verify(readCookie(req));
  if (!session) return res.status(401).json({ error: 'Please sign in.' });
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const sent = String(req.get('x-csrf-token') || '');
    const a = Buffer.from(sent), b = Buffer.from(session.c);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(403).json({ error: 'Security token missing or expired. Reload the page.' });
  }
  req.admin = session;
  next();
}

module.exports = { account, issue, clear, login, changePassword, changeEmail, requireAdmin, readCookie, verify };
