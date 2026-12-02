'use strict';
/* Tiny JSON-file store. Each collection is one file in DATA_DIR, written atomically (temp file + rename). */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

const cache = new Map();

function file(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

function save(name, value) {
  cache.set(name, value);
  const f = file(name);
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, f);
  return value;
}

function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  try {
    const value = JSON.parse(fs.readFileSync(file(name), 'utf8'));
    cache.set(name, value);
    return value;
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`[store] could not read ${name}.json:`, err.message);
    const value = typeof fallback === 'function' ? fallback() : fallback;
    return save(name, value);
  }
}

module.exports = { load, save, DATA_DIR };
