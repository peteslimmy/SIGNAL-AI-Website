'use strict';
/* App secret (signs admin sessions, encrypts the stored SMTP password) and AES-256-GCM helpers. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./store');

function loadSecret() {
  const env = process.env.APP_SECRET;
  if (env && env.length >= 32) return env;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('APP_SECRET must be set to a random value of at least 32 characters in production.');
  }
  const f = path.join(DATA_DIR, '.secret');
  try {
    return fs.readFileSync(f, 'utf8').trim();
  } catch {
    const s = crypto.randomBytes(48).toString('base64url');
    fs.writeFileSync(f, s, { mode: 0o600 });
    console.warn('[secret] APP_SECRET not set: generated one in data/.secret for local use. Set APP_SECRET in .env before going live.');
    return s;
  }
}

const SECRET = loadSecret();
const encKey = crypto.createHash('sha256').update(`${SECRET}:smtp-at-rest`).digest();

function encrypt(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map(b => b.toString('base64url')).join('.');
}

function decrypt(blob) {
  if (!blob) return '';
  try {
    const [iv, tag, data] = blob.split('.').map(p => Buffer.from(p, 'base64url'));
    const d = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function hmac(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('base64url');
}

module.exports = { encrypt, decrypt, hmac };
