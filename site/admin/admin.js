'use strict';
{
/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const main = $('#main');
let csrf = '', me = '', content = null, schema = [], dirty = false, current = '';

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const setP = (o, p, v) => { const ks = p.split('.'); let x = o; ks.slice(0, -1).forEach(k => { x = x[k]; }); x[ks[ks.length - 1]] = v; };
const fmt = iso => { try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } };

let toastTimer = 0;
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show${bad ? ' bad' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, bad ? 6000 : 3000);
}

async function api(method, url, body, isForm) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (method !== 'GET') opt.headers['X-CSRF-Token'] = csrf;
  if (body !== undefined) {
    if (isForm) opt.body = body;
    else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  }
  const r = await fetch(url, opt);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/api/auth/login')) { showLogin(); throw new Error('Your session ended. Please sign in again.'); }
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

async function busy(btn, fn) {
  btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
}

/* ---------- auth ---------- */
function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  if (resetToken()) { showForm('#resetForm'); return; }
  showForm('#loginForm');
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#loginMsg');
  msg.className = 'formMsg';
  msg.textContent = '';
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  try {
    const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('#lEmail').value, password: $('#lPass').value, code: $('#lCode').value || undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.need2fa) { $('#codeRow').hidden = false; $('#lCode').value = ''; $('#lCode').focus(); }
      throw new Error(j.error || 'Sign-in failed.');
    }
    csrf = j.csrf; me = j.email;
    $('#lPass').value = ''; $('#lCode').value = ''; $('#codeRow').hidden = true;
    start();
  } catch (err) { msg.textContent = err.message; }
  btn.disabled = false;
});
/* ---------- forgotten password ---------- */
const loginForms = () => ['#loginForm', '#forgotForm', '#resetForm'].forEach(id => { $(id).hidden = true; });
const showForm = id => { loginForms(); $(id).hidden = false; const f = $(id).querySelector('input'); if (f) f.focus(); };
$('#showForgot').addEventListener('click', () => { $('#fEmail').value = $('#lEmail').value; $('#forgotMsg').textContent = ''; showForm('#forgotForm'); });
$('#backFromForgot').addEventListener('click', () => showForm('#loginForm'));
$('#forgotForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#forgotMsg'), btn = e.target.querySelector('button[type=submit]');
  msg.className = 'formMsg'; msg.textContent = ''; btn.disabled = true;
  try {
    const r = await fetch('/api/auth/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('#fEmail').value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Could not send the reset link.');
    msg.className = 'formMsg good'; msg.textContent = j.message;
  } catch (err) { msg.textContent = err.message; }
  btn.disabled = false;
});
function resetToken() { const m = /^#reset=([A-Za-z0-9_-]{20,100})$/.exec(location.hash); return m ? m[1] : null; }
$('#resetForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('#resetMsg'), btn = e.target.querySelector('button[type=submit]');
  msg.className = 'formMsg'; msg.textContent = '';
  if ($('#rPass').value !== $('#rPass2').value) { msg.textContent = 'The two passwords do not match.'; return; }
  btn.disabled = true;
  try {
    const r = await fetch('/api/auth/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: resetToken(), password: $('#rPass').value, code: $('#rCode').value || undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (/authenticator/i.test(j.error || '')) { $('#rCodeRow').hidden = false; $('#rCode').focus(); }
      throw new Error(j.error || 'Could not reset the password.');
    }
    history.replaceState(null, '', location.pathname);
    $('#rPass').value = ''; $('#rPass2').value = ''; $('#rCode').value = '';
    showForm('#loginForm');
    const lm = $('#loginMsg'); lm.className = 'formMsg good'; lm.textContent = 'Password changed. Sign in with the new password.';
  } catch (err) { msg.textContent = err.message; }
  btn.disabled = false;
});
$('#logout').addEventListener('click', async () => {
  if (dirty && !confirm('You have unsaved changes. Sign out anyway?')) return;
  await fetch('/api/auth/logout', { method: 'POST' });
  location.reload();
});

async function start() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#who').textContent = `Signed in as ${me}`;
  const j = await api('GET', '/api/admin/content');
  content = j.content; schema = j.schema;
  refreshUnread();
  go(location.hash.slice(1) || 'messages');
}

/* ---------- navigation ---------- */
const tabs = [...document.querySelectorAll('.tabs button')];
tabs.forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

function go(tab) {
  if (!VIEWS[tab]) tab = 'messages';
  if (dirty && current !== tab && !confirm('You have unsaved changes. Leave this page without saving?')) return;
  dirty = false;
  current = tab;
  history.replaceState(null, '', `#${tab}`);
  tabs.forEach(b => b.toggleAttribute('aria-current', false));
  const btn = tabs.find(b => b.dataset.tab === tab);
  if (btn) btn.setAttribute('aria-current', 'page');
  main.replaceChildren();
  VIEWS[tab]();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function refreshUnread() {
  try {
    const j = await api('GET', '/api/admin/messages');
    const b = $('#unread');
    b.textContent = j.unread;
    b.hidden = !j.unread;
    return j;
  } catch { return null; }
}

/* ---------- schema-driven content forms ---------- */
function field(f, getVal, setVal) {
  const id = `f_${Math.random().toString(36).slice(2, 9)}`;
  const tag = f.type === 'textarea' ? 'textarea' : f.type === 'select' ? 'select' : 'input';
  const input = el(tag, { id, type: tag === 'input' ? (f.type || 'text') : null, maxlength: f.max || null, rows: tag === 'textarea' && (f.max || 0) > 2000 ? '22' : null });
  if (tag === 'select') (f.options || []).forEach(([v, l]) => input.append(el('option', { value: v }, l)));
  input.value = getVal() ?? '';
  const count = f.max ? el('span', { class: 'count' }) : null;
  const upd = () => { if (count) { count.textContent = `${input.value.length} / ${f.max}`; count.classList.toggle('over', input.value.length > f.max); } };
  upd();
  input.addEventListener(tag === 'select' ? 'change' : 'input', () => { setVal(input.value); dirty = true; upd(); });
  return el('label', { for: id }, f.label, f.hint ? el('span', { class: 'hint', text: f.hint }) : null, input, count);
}

function listField(f, draft) {
  const box = el('div', { class: 'fields' });
  const render = () => {
    const items = getP(draft, f.k);
    box.replaceChildren(el('b', { text: f.label }));
    items.forEach((it, i) => {
      const tools = f.fixed ? null : el('div', { class: 'itemTools' },
        el('button', { type: 'button', 'aria-label': 'Move up', disabled: i === 0, onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; dirty = true; render(); } }, '↑'),
        el('button', { type: 'button', 'aria-label': 'Move down', disabled: i === items.length - 1, onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; dirty = true; render(); } }, '↓'),
        el('button', { type: 'button', disabled: items.length <= (f.min || 0), onclick: () => { items.splice(i, 1); dirty = true; render(); } }, 'Remove'));
      box.append(el('div', { class: 'item' },
        el('div', { class: 'itemHead' }, el('b', { text: `${i + 1}. ${it[f.item[0].k] || 'New item'}` }), tools),
        ...f.item.map(sub => field(sub, () => it[sub.k], v => { it[sub.k] = v; }))));
    });
    if (!f.fixed && items.length < f.max) {
      box.append(el('div', {}, el('button', { type: 'button', class: 'btn ghost', onclick: () => { items.push(Object.fromEntries(f.item.map(s => [s.k, '']))); dirty = true; render(); } }, '+ Add item')));
    }
  };
  render();
  return box;
}

function contentForm(tab, title, intro, extra) {
  const draft = JSON.parse(JSON.stringify(content));
  main.append(el('div', { class: 'head' }, el('div', {}, el('h1', { text: title }), el('p', { class: 'muted', text: intro }))));
  if (extra) main.append(extra);
  const groups = schema.filter(g => g.tab === tab);
  groups.forEach((g, gi) => {
    const fields = el('div', { class: 'fields' });
    g.fields.forEach(f => fields.append(f.type === 'list' ? listField(f, draft) : field(f, () => getP(draft, f.k), v => setP(draft, f.k, v))));
    if (tab === 'content') main.append(el('details', { class: 'group', open: gi === 0 }, el('summary', { text: g.group }), fields));
    else main.append(el('section', { class: 'panel' }, el('h3', { text: g.group }), fields));
  });
  const save = el('button', { class: 'btn pri', type: 'button' }, 'Save changes');
  save.addEventListener('click', () => busy(save, async () => {
    const j = await api('PUT', '/api/admin/content', { content: draft });
    content = j.content;
    dirty = false;
    toast('Saved. The website is updated.');
  }));
  main.append(el('div', { class: 'saveBar' }, el('span', { class: 'muted small', text: 'Changes go live as soon as you save.' }), el('a', { class: 'btn ghost', href: '/', target: '_blank', rel: 'noopener' }, 'Preview website'), save));
}

/* ---------- views ---------- */
const VIEWS = {
  content: () => contentForm('content', 'Page content', 'Edit the text on every section of the home page.'),
  contact: () => contentForm('contact', 'Contact details', 'Address, phone, email and social links shown on the website and in search results.'),
  legal: () => contentForm('legal', 'Legal pages and cookies', 'Privacy Policy, Terms and Conditions and Cookie Policy, plus the cookie notice. These are starting drafts: have a lawyer review them before relying on them.'),
  seo: () => contentForm('seo', 'Search (SEO)', 'How your website appears in Google and when the link is shared.'),

  branding() {
    const box = el('div', { class: 'uploads' });
    const card = (kind, title, help, accept) => {
      const prev = el('div', { class: `preview${kind === 'favicon' ? ' fav' : ''}` });
      const show = () => { prev.replaceChildren(content.brand[kind] ? el('img', { src: `${content.brand[kind]}?v=${Date.now()}`, alt: `Current ${kind}` }) : el('span', { class: 'muted small', text: 'Using the default Signal AI mark' })); };
      show();
      const file = el('input', { type: 'file', accept, 'aria-label': `Choose ${kind} file` });
      const choose = el('span', { class: 'btn pri drop' }, `Upload ${kind}`, file);
      const remove = el('button', { type: 'button', class: 'btn danger' }, 'Remove');
      remove.hidden = !content.brand[kind];
      file.addEventListener('change', () => {
        const f = file.files[0];
        if (!f) return;
        if (f.size > 2 * 1024 * 1024) { toast('That file is larger than 2 MB.', true); file.value = ''; return; }
        const fd = new FormData();
        fd.append('file', f);
        busy(file, async () => {
          const j = await api('POST', `/api/admin/upload/${kind}`, fd, true);
          content.brand[kind] = j.url;
          show(); remove.hidden = false;
          toast(`${title} updated on the website.`);
        }).finally(() => { file.value = ''; });
      });
      remove.addEventListener('click', () => busy(remove, async () => {
        if (!confirm(`Remove the ${kind} and go back to the default?`)) return;
        await api('DELETE', `/api/admin/upload/${kind}`);
        content.brand[kind] = '';
        show(); remove.hidden = true;
        toast(`${title} removed.`);
      }));
      return el('section', { class: 'panel' }, el('h3', { text: title }), el('p', { class: 'muted small', text: help }), prev, el('div', { class: 'row' }, choose, remove));
    };
    box.append(
      card('logo', 'Logo', 'PNG, JPG, WEBP or SVG, up to 2 MB. A wide logo about 36 pixels tall on screen works best; upload it at twice that size or larger.', 'image/png,image/jpeg,image/webp,image/svg+xml'),
      card('favicon', 'Favicon', 'The small icon in the browser tab. Square PNG (512 × 512 is ideal), ICO or SVG, up to 2 MB.', 'image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,.ico'));
    contentForm('branding', 'Logo and favicon', 'Upload your logo and browser icon, and set the company name shown in the header.', box);
  },

  async messages() {
    main.append(el('div', { class: 'head' }, el('div', {}, el('h1', { text: 'Messages' }), el('p', { class: 'muted', text: 'Enquiries sent through the contact form. Reply here and the visitor receives your answer by email.' }))));
    let filter = 'open', q = '', all = [], selId = null;
    const list = el('div', { class: 'list', role: 'list' });
    const detail = el('section', { class: 'panel' }, el('div', { class: 'empty', text: 'Select a message to read it.' }));
    const search = el('input', { type: 'search', placeholder: 'Search name, email or text', 'aria-label': 'Search messages' });
    search.addEventListener('input', () => { q = search.value.toLowerCase(); draw(); });
    const fdef = [['open', 'Inbox'], ['new', 'Unread'], ['replied', 'Replied'], ['archived', 'Archived'], ['all', 'All']];
    const fbtns = fdef.map(([k, label]) => el('button', { type: 'button', 'aria-pressed': String(k === filter), onclick: () => { filter = k; fbtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k))); draw(); }, 'data-k': k }, label));
    main.append(el('div', { class: 'inbox' }, el('div', {}, el('div', { class: 'filters' }, fbtns), el('div', { style: 'margin-bottom:10px' }, search), list), detail));

    const draw = () => {
      const rows = all.filter(m => (filter === 'all' || (filter === 'open' ? m.status !== 'archived' : m.status === filter)))
        .filter(m => !q || `${m.name} ${m.email} ${m.organisation} ${m.snippet}`.toLowerCase().includes(q));
      list.replaceChildren(...(rows.length ? rows.map(m => el('button', { type: 'button', role: 'listitem', class: `msg${m.status === 'new' ? ' new' : ''}${m.id === selId ? ' sel' : ''}`, onclick: () => open(m.id) },
        el('span', { class: 'top' }, el('span', { class: 'nm', text: m.name }), el('span', { class: 'dt', text: fmt(m.createdAt) })),
        el('span', {}, el('span', { class: `tag${m.status === 'replied' ? ' replied' : ''}`, text: m.need }), m.emailError ? el('span', { class: 'tag warn', text: 'Email alert failed' }) : null),
        el('span', { class: 'sn', text: m.snippet }))) : [el('div', { class: 'empty', text: all.length ? 'No messages match.' : 'No messages yet. They will appear here when visitors use the contact form.' })]));
    };

    const open = async id => {
      selId = id;
      draw();
      let m;
      try { m = (await api('GET', `/api/admin/messages/${encodeURIComponent(id)}`)).message; } catch (e) { toast(e.message, true); return; }
      const s = all.find(x => x.id === id); if (s && s.status === 'new') { s.status = 'read'; draw(); refreshUnread(); }
      const subject = el('input', { id: 'rSubj', maxlength: '200' }); subject.value = `Re: Your enquiry to Signal AI (${m.need})`;
      const body = el('textarea', { id: 'rBody', rows: '8', maxlength: '10000' }); body.value = `Dear ${m.name.split(' ')[0]},\n\n`;
      const send = el('button', { type: 'button', class: 'btn pri' }, 'Send reply');
      send.addEventListener('click', () => busy(send, async () => {
        if (!body.value.trim()) throw new Error('Write your reply first.');
        const j = await api('POST', `/api/admin/messages/${encodeURIComponent(id)}/reply`, { subject: subject.value, body: body.value });
        const x = all.find(y => y.id === id); if (x) { x.status = 'replied'; x.replies = j.message.replies.length; }
        toast(`Reply sent to ${m.email}.`);
        open(id);
      }));
      const setStatus = async st => { await api('PATCH', `/api/admin/messages/${encodeURIComponent(id)}`, { status: st }); const x = all.find(y => y.id === id); if (x) x.status = st; draw(); refreshUnread(); toast(st === 'archived' ? 'Archived.' : 'Updated.'); };
      const archive = el('button', { type: 'button', class: 'btn ghost', onclick: () => setStatus(m.status === 'archived' ? 'read' : 'archived') }, m.status === 'archived' ? 'Move to inbox' : 'Archive');
      const unread = el('button', { type: 'button', class: 'btn ghost', onclick: () => setStatus('new') }, 'Mark unread');
      const del = el('button', { type: 'button', class: 'btn danger', onclick: async () => {
        if (!confirm('Delete this message permanently? This cannot be undone.')) return;
        try { await api('DELETE', `/api/admin/messages/${encodeURIComponent(id)}`); all = all.filter(x => x.id !== id); selId = null; draw(); refreshUnread(); detail.replaceChildren(el('div', { class: 'empty', text: 'Message deleted.' })); toast('Message deleted.'); } catch (e) { toast(e.message, true); }
      } }, 'Delete');
      detail.replaceChildren(...[
        el('div', { class: 'head' }, el('h2', { text: m.name }), el('div', { class: 'row' }, unread, archive, del)),
        el('dl', { class: 'meta' },
          el('dt', { text: 'Email' }), el('dd', {}, el('a', { href: `mailto:${m.email}`, text: m.email })),
          el('dt', { text: 'Phone' }), el('dd', {}, m.phone ? el('a', { href: `tel:${m.phone.replace(/[^\d+]/g, '')}`, text: m.phone }) : '-'),
          el('dt', { text: 'Organisation' }), el('dd', { text: m.organisation || '-' }),
          el('dt', { text: 'Needs' }), el('dd', { text: m.need }),
          el('dt', { text: 'Received' }), el('dd', { text: fmt(m.createdAt) })),
        m.emailError ? el('p', { class: 'formMsg', text: `The email alert for this message failed: ${m.emailError}` }) : null,
        el('pre', { class: 'body', text: m.message }),
        m.replies.length ? el('div', { class: 'thread' }, el('h3', { text: 'Your replies' }), ...m.replies.map(r => el('div', { class: 'reply' }, el('span', { class: 'muted small', text: `${fmt(r.sentAt)} · ${r.subject}` }), r.body))) : null,
        el('h3', { text: 'Reply by email' }),
        el('div', { class: 'fields', style: 'margin-top:12px' }, el('label', { for: 'rSubj' }, 'Subject', subject), el('label', { for: 'rBody' }, 'Message', el('span', { class: 'hint', text: 'Your signature and the visitor\'s original message are added automatically.' }), body), el('div', {}, send))].filter(Boolean));
    };

    const j = await refreshUnread();
    all = j ? j.messages : [];
    draw();
  },

  async email() {
    main.append(el('div', { class: 'head' }, el('div', {}, el('h1', { text: 'Email settings' }), el('p', { class: 'muted', text: 'The mail server the website uses to alert you about new enquiries, acknowledge visitors and send your replies.' }))));
    let s;
    try { s = await api('GET', '/api/admin/settings'); } catch (e) { toast(e.message, true); return; }
    const inp = (label, value, attrs = {}, hint) => { const id = `e_${Math.random().toString(36).slice(2, 8)}`; const i = el(attrs.tag || 'input', { id, ...attrs, tag: null }); i.value = value ?? ''; return { i, wrap: el('label', { for: id }, label, hint ? el('span', { class: 'hint', text: hint }) : null, i) }; };
    const host = inp('SMTP server', s.smtp.host, { placeholder: 'smtp.gmail.com', autocomplete: 'off' });
    const port = inp('Port', s.smtp.port, { type: 'number', min: '1', max: '65535' });
    const sec = el('select', { id: 'eSec' }, el('option', { value: 'starttls' }, 'STARTTLS (usually port 587)'), el('option', { value: 'ssl' }, 'SSL/TLS (usually port 465)'), el('option', { value: 'none' }, 'None (not recommended)'));
    sec.value = s.smtp.security;
    sec.addEventListener('change', () => { if (sec.value === 'ssl' && port.i.value === '587') port.i.value = '465'; if (sec.value === 'starttls' && port.i.value === '465') port.i.value = '587'; });
    const user = inp('Username', s.smtp.user, { autocomplete: 'off' }, 'Usually your full email address.');
    const pass = inp('Password or app password', '', { type: 'password', autocomplete: 'new-password', placeholder: s.smtp.hasPassword ? 'Saved. Type a new one to change it.' : '' }, 'Stored encrypted. For Gmail or Microsoft 365, create an app password.');
    const fromName = inp('Sender name', s.smtp.fromName);
    const fromEmail = inp('Sender email', s.smtp.fromEmail, { type: 'email' }, 'Must be an address your mail server allows you to send from.');
    const selfSigned = el('input', { type: 'checkbox', id: 'eSelf' }); selfSigned.checked = s.smtp.allowSelfSigned;
    const to = inp('Send new-enquiry alerts to', s.notify.to, { placeholder: 'info@signalai.com.ng, sales@signalai.com.ng' }, 'One or more addresses, separated by commas.');
    const auto = el('input', { type: 'checkbox', id: 'eAuto' }); auto.checked = s.notify.autoReply;
    const arSubj = inp('Automatic reply subject', s.notify.autoReplySubject);
    const arBody = inp('Automatic reply message', s.notify.autoReplyBody, { tag: 'textarea', rows: '8' }, 'You can use {name}, {need} and {organisation}.');
    const sig = inp('Signature added to your replies', s.notify.replySignature, { tag: 'textarea', rows: '4' });
    const ret = inp('Delete messages older than (days)', s.privacy.retentionDays, { type: 'number', min: '0', max: '3650' }, 'Keeps personal data no longer than needed. 0 keeps messages until you delete them.');

    const save = el('button', { type: 'button', class: 'btn pri' }, 'Save settings');
    const clearPw = el('button', { type: 'button', class: 'btn ghost' }, 'Clear saved password');
    clearPw.hidden = !s.smtp.hasPassword;
    const payload = extra => ({
      smtp: { host: host.i.value, port: Number(port.i.value), security: sec.value, user: user.i.value, password: pass.i.value, fromName: fromName.i.value, fromEmail: fromEmail.i.value, allowSelfSigned: selfSigned.checked, ...extra },
      notify: { to: to.i.value, autoReply: auto.checked, autoReplySubject: arSubj.i.value, autoReplyBody: arBody.i.value, replySignature: sig.i.value },
      privacy: { retentionDays: Number(ret.i.value) }
    });
    save.addEventListener('click', () => busy(save, async () => {
      const j = await api('PUT', '/api/admin/settings', payload());
      pass.i.value = ''; pass.i.placeholder = j.settings.smtp.hasPassword ? 'Saved. Type a new one to change it.' : '';
      clearPw.hidden = !j.settings.smtp.hasPassword;
      toast('Email settings saved.');
    }));
    clearPw.addEventListener('click', () => busy(clearPw, async () => {
      if (!confirm('Remove the saved SMTP password?')) return;
      await api('PUT', '/api/admin/settings', payload({ clearPassword: true, password: '' }));
      clearPw.hidden = true; pass.i.placeholder = '';
      toast('Password cleared.');
    }));
    const testTo = el('input', { type: 'email', id: 'eTest', 'aria-label': 'Send test email to' }); testTo.value = me;
    const test = el('button', { type: 'button', class: 'btn ghost' }, 'Send test email');
    test.addEventListener('click', () => busy(test, async () => {
      await api('PUT', '/api/admin/settings', payload());
      pass.i.value = '';
      await api('POST', '/api/admin/settings/test', { to: testTo.value });
      toast(`Test email sent to ${testTo.value}. Check the inbox (and spam folder).`);
    }));

    main.append(
      el('section', { class: 'panel' }, el('h3', { text: 'Mail server (SMTP)' }), el('div', { class: 'fields' },
        el('div', { class: 'grid2' }, host.wrap, port.wrap), el('label', { for: 'eSec' }, 'Security', sec),
        el('div', { class: 'grid2' }, user.wrap, pass.wrap), el('div', { class: 'grid2' }, fromName.wrap, fromEmail.wrap),
        el('label', { class: 'check', for: 'eSelf' }, selfSigned, 'Allow a self-signed certificate (only for an internal mail server)'),
        el('p', { class: 'hint', text: 'Common settings: Google Workspace smtp.gmail.com 587 STARTTLS · Microsoft 365 smtp.office365.com 587 STARTTLS · Zoho smtp.zoho.com 465 SSL · cPanel hosting mail.yourdomain 465 SSL.' }))),
      el('section', { class: 'panel' }, el('h3', { text: 'Enquiry alerts and automatic reply' }), el('div', { class: 'fields' }, to.wrap,
        el('label', { class: 'check', for: 'eAuto' }, auto, 'Send visitors an automatic acknowledgement'), arSubj.wrap, arBody.wrap, sig.wrap)),
      el('section', { class: 'panel' }, el('h3', { text: 'Data retention' }), el('div', { class: 'fields' }, ret.wrap)),
      el('section', { class: 'panel' }, el('h3', { text: 'Test' }), el('p', { class: 'muted small', text: 'Saves the settings above, then sends a test email.' }), el('div', { class: 'row', style: 'margin-top:10px' }, el('div', { style: 'flex:1;min-width:220px' }, testTo), test)),
      el('div', { class: 'saveBar' }, el('span', { class: 'muted small', text: 'The password is never shown again after saving.' }), clearPw, save));
  },

  async account() {
    let info = { twoFactor: false };
    try { info = await api('GET', '/api/admin/account'); } catch (e) { toast(e.message, true); }
    main.append(el('div', { class: 'head' }, el('div', {}, el('h1', { text: 'Account' }), el('p', { class: 'muted', text: 'Change the email and password used to sign in to this admin panel.' }))));
    const cur = el('input', { type: 'password', id: 'aCur', autocomplete: 'current-password' });
    const nw = el('input', { type: 'password', id: 'aNew', autocomplete: 'new-password', minlength: '10' });
    const nw2 = el('input', { type: 'password', id: 'aNew2', autocomplete: 'new-password' });
    const pbtn = el('button', { type: 'button', class: 'btn pri' }, 'Change password');
    pbtn.addEventListener('click', () => busy(pbtn, async () => {
      if (nw.value !== nw2.value) throw new Error('The new passwords do not match.');
      const j = await api('POST', '/api/admin/account/password', { current: cur.value, next: nw.value });
      csrf = j.csrf; cur.value = nw.value = nw2.value = '';
      toast('Password changed. Other sessions have been signed out.');
    }));
    const em = el('input', { type: 'email', id: 'aEmail', autocomplete: 'username' }); em.value = me;
    const epw = el('input', { type: 'password', id: 'aEpw', autocomplete: 'current-password' });
    const ebtn = el('button', { type: 'button', class: 'btn ghost' }, 'Change sign-in email');
    ebtn.addEventListener('click', () => busy(ebtn, async () => {
      const j = await api('POST', '/api/admin/account/email', { email: em.value, password: epw.value });
      csrf = j.csrf; me = j.email; epw.value = '';
      $('#who').textContent = `Signed in as ${me}`;
      toast('Sign-in email changed.');
    }));
    main.append(
      el('section', { class: 'panel' }, el('h3', { text: 'Password' }), el('div', { class: 'fields', style: 'max-width:480px' },
        el('label', { for: 'aCur' }, 'Current password', cur), el('label', { for: 'aNew' }, 'New password', el('span', { class: 'hint', text: 'At least 10 characters. A short sentence is easy to remember and hard to guess.' }), nw),
        el('label', { for: 'aNew2' }, 'Repeat new password', nw2), el('div', {}, pbtn))),
      el('section', { class: 'panel' }, el('h3', { text: 'Sign-in email' }), el('div', { class: 'fields', style: 'max-width:480px' },
        el('label', { for: 'aEmail' }, 'Email', em), el('label', { for: 'aEpw' }, 'Confirm with your password', epw), el('div', {}, ebtn))));

    const tf = el('div', { class: 'fields', style: 'max-width:560px' });
    const drawTf = () => {
      tf.replaceChildren();
      if (info.twoFactor) {
        const pw = el('input', { type: 'password', id: 'tPw', autocomplete: 'current-password' });
        const cd = el('input', { id: 'tCd', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7' });
        const off = el('button', { type: 'button', class: 'btn danger' }, 'Turn off two-step verification');
        off.addEventListener('click', () => busy(off, async () => {
          await api('POST', '/api/admin/account/2fa/disable', { password: pw.value, code: cd.value });
          info.twoFactor = false; drawTf(); toast('Two-step verification is off.');
        }));
        tf.append(el('p', {}, el('span', { class: 'tag replied', text: 'On' }), 'Signing in needs your password and a code from your authenticator app.'),
          el('label', { for: 'tPw' }, 'Password', pw), el('label', { for: 'tCd' }, 'Current code', cd), el('div', {}, off));
      } else {
        const pw = el('input', { type: 'password', id: 'tPw', autocomplete: 'current-password' });
        const start = el('button', { type: 'button', class: 'btn pri' }, 'Set up two-step verification');
        start.addEventListener('click', () => busy(start, async () => {
          const j = await api('POST', '/api/admin/account/2fa/setup', { password: pw.value });
          const cd = el('input', { id: 'tCd', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7' });
          const conf = el('button', { type: 'button', class: 'btn pri' }, 'Confirm and turn on');
          conf.addEventListener('click', () => busy(conf, async () => {
            await api('POST', '/api/admin/account/2fa/enable', { code: cd.value });
            info.twoFactor = true; drawTf(); toast('Two-step verification is on.');
          }));
          const copy = el('button', { type: 'button', class: 'btn ghost', onclick: () => navigator.clipboard.writeText(j.secret.replace(/ /g, '')).then(() => toast('Setup key copied.'), () => toast('Copy failed. Select the key and copy it.', true)) }, 'Copy key');
          tf.replaceChildren(
            el('p', { text: '1. In Google Authenticator, Microsoft Authenticator or similar, choose "Enter a setup key" and type this key (time based):' }),
            el('pre', { class: 'body', style: 'font-size:18px;letter-spacing:.08em', text: j.secret }), el('div', { class: 'row' }, copy),
            el('p', { text: '2. Enter the 6-digit code the app shows to finish.' }),
            el('label', { for: 'tCd' }, 'Code from the app', cd), el('div', {}, conf));
        }));
        tf.append(el('p', { class: 'muted', text: 'Adds a 6-digit code from your phone to every sign-in, so a stolen password alone is not enough. Strongly recommended.' }),
          el('label', { for: 'tPw' }, 'Confirm with your password', pw), el('div', {}, start));
      }
    };
    drawTf();
    main.append(el('section', { class: 'panel' }, el('h3', { text: 'Two-step verification' }), tf));
  }
};

/* ---------- boot ---------- */
(async () => {
  try {
    const r = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (!r.ok) return showLogin();
    const j = await r.json();
    csrf = j.csrf; me = j.email;
    start();
  } catch { showLogin(); }
})();
setInterval(() => { if (!$('#app').hidden) refreshUnread(); }, 60000);
}
