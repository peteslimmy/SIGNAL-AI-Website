'use strict';
/* SMTP settings (password encrypted at rest) and the emails the site sends. */
const nodemailer = require('nodemailer');
const store = require('./store');
const { encrypt, decrypt } = require('./secret');
const { isEmail, clean } = require('./schema');

const DEFAULT_SETTINGS = {
  smtp: { host: '', port: 587, security: 'starttls', user: '', passEnc: '', fromName: 'Signal AI', fromEmail: '', allowSelfSigned: false },
  notify: {
    to: '',
    autoReply: true,
    autoReplySubject: 'We have received your message',
    autoReplyBody: 'Dear {name},\n\nThank you for contacting Signal AI. We have received your enquiry about "{need}" and a member of our team will reply within one business day.\n\nKind regards,\nSignal AI\n14 Dako Close, Mabushi, Abuja\nwww.signalai.com.ng',
    replySignature: '\n\nKind regards,\nSignal AI\nwww.signalai.com.ng'
  },
  privacy: { retentionDays: 365 }
};

function settings() {
  const s = store.load('settings', DEFAULT_SETTINGS);
  return {
    smtp: { ...DEFAULT_SETTINGS.smtp, ...s.smtp },
    notify: { ...DEFAULT_SETTINGS.notify, ...s.notify },
    privacy: { ...DEFAULT_SETTINGS.privacy, ...s.privacy }
  };
}

/* What the admin panel sees: never the password itself. */
function publicSettings() {
  const s = settings();
  const { passEnc, ...smtp } = s.smtp;
  return { smtp: { ...smtp, hasPassword: Boolean(passEnc) }, notify: s.notify, privacy: s.privacy };
}

function updateSettings(input) {
  const cur = settings();
  const i = input || {};
  const errors = [];
  const smtp = { ...cur.smtp };
  if (i.smtp) {
    smtp.host = clean(i.smtp.host, 200);
    const port = Number(i.smtp.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push('SMTP port must be a number between 1 and 65535.');
    else smtp.port = port;
    smtp.security = ['ssl', 'starttls', 'none'].includes(i.smtp.security) ? i.smtp.security : 'starttls';
    smtp.user = clean(i.smtp.user, 200);
    smtp.fromName = clean(i.smtp.fromName, 100).replace(/[\r\n"<>]/g, '');
    smtp.fromEmail = clean(i.smtp.fromEmail, 200);
    if (!isEmail(smtp.fromEmail)) errors.push('Sender email is not a valid address.');
    smtp.allowSelfSigned = Boolean(i.smtp.allowSelfSigned);
    if (i.smtp.clearPassword) smtp.passEnc = '';
    else if (typeof i.smtp.password === 'string' && i.smtp.password.length) smtp.passEnc = encrypt(i.smtp.password.slice(0, 500));
  }
  const notify = { ...cur.notify };
  if (i.notify) {
    const to = clean(i.notify.to, 500);
    const list = to.split(/[,;\s]+/).filter(Boolean);
    if (list.some(e => !isEmail(e))) errors.push('Notification email list contains an invalid address.');
    else notify.to = list.join(', ');
    notify.autoReply = Boolean(i.notify.autoReply);
    notify.autoReplySubject = clean(i.notify.autoReplySubject, 150).replace(/[\r\n]/g, ' ');
    notify.autoReplyBody = clean(i.notify.autoReplyBody, 3000);
    notify.replySignature = String(i.notify.replySignature == null ? notify.replySignature : i.notify.replySignature).slice(0, 1000);
  }
  const privacy = { ...cur.privacy };
  if (i.privacy) {
    const d = Number(i.privacy.retentionDays);
    if (!Number.isInteger(d) || d < 0 || d > 3650) errors.push('Retention must be between 0 and 3650 days.');
    else privacy.retentionDays = d;
  }
  if (errors.length) return { errors };
  store.save('settings', { smtp, notify, privacy });
  return { errors: [] };
}

function transport() {
  const { smtp } = settings();
  if (!smtp.host || !smtp.fromEmail) throw new Error('Email is not set up yet. Add your SMTP server under Email settings.');
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.security === 'ssl',
    requireTLS: smtp.security === 'starttls',
    ignoreTLS: smtp.security === 'none',
    auth: smtp.user ? { user: smtp.user, pass: decrypt(smtp.passEnc) } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
    tls: smtp.allowSelfSigned ? { rejectUnauthorized: false } : { minVersion: 'TLSv1.2' }
  });
}

function from() {
  const { smtp } = settings();
  return { name: smtp.fromName || 'Signal AI', address: smtp.fromEmail };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const htmlBody = text => `<div style="font:15px/1.6 Arial,sans-serif;color:#1d0f12;max-width:640px">${esc(text).replace(/\n/g, '<br>')}</div>`;
const fill = (tpl, m) => String(tpl).replace(/\{(name|need|organisation|email)\}/g, (_, k) => m[k] || '');
const oneLine = s => String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 200);
/* The automatic reply goes to an address the visitor typed, so anyone could aim it at a stranger. Strip links and
   web addresses from what they control, and cap how many go out per hour, so it can't be used to send spam. */
const noLinks = s => oneLine(s).replace(/(https?:\/\/|www\.)\S*/gi, '').replace(/\b[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b\S*/gi, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const AUTO_REPLY_PER_HOUR = 30;
const autoSent = [];
function autoReplyAllowed() {
  const now = Date.now();
  while (autoSent.length && autoSent[0] < now - 3600000) autoSent.shift();
  if (autoSent.length >= AUTO_REPLY_PER_HOUR) return false;
  autoSent.push(now);
  return true;
}

async function sendTest(to) {
  if (!isEmail(to) || !to) throw new Error('Enter a valid email address to send the test to.');
  await transport().sendMail({ from: from(), to, subject: 'Signal AI website: test email', text: 'Your website can send email. SMTP is set up correctly.', html: htmlBody('Your website can send email. SMTP is set up correctly.') });
}

async function notifyNewMessage(m) {
  const s = settings();
  const t = transport();
  const jobs = [];
  if (s.notify.to) {
    const text = [
      `New enquiry from the website`, '',
      `Name: ${m.name}`, `Organisation: ${m.organisation || '-'}`, `Email: ${m.email}`, `Phone: ${m.phone || '-'}`, `Needs: ${m.need}`, `Received: ${m.createdAt}`, '',
      m.message, '', 'Reply to this email to answer the visitor directly, or reply from the admin panel.'
    ].join('\n');
    jobs.push(t.sendMail({ from: from(), to: s.notify.to, replyTo: { name: oneLine(m.name), address: m.email }, subject: `New enquiry: ${oneLine(m.need)} from ${oneLine(m.name)}`, text, html: htmlBody(text) }));
  }
  if (s.notify.autoReply && autoReplyAllowed()) {
    const safe = { ...m, name: noLinks(m.name) || 'there', organisation: noLinks(m.organisation) };
    const text = fill(s.notify.autoReplyBody, safe);
    jobs.push(t.sendMail({ from: from(), to: { name: safe.name, address: m.email }, subject: oneLine(fill(s.notify.autoReplySubject, safe)), text, html: htmlBody(text) }));
  }
  const results = await Promise.allSettled(jobs);
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) throw new Error(failed.map(f => f.reason && f.reason.message).join('; '));
}

async function sendReply(m, subject, body) {
  const s = settings();
  const text = `${body}${s.notify.replySignature || ''}\n\n----- Your message -----\n${m.message}`;
  const info = await transport().sendMail({ from: from(), to: { name: oneLine(m.name), address: m.email }, subject: oneLine(subject), text, html: htmlBody(text) });
  return info.messageId;
}

module.exports = { settings, publicSettings, updateSettings, sendTest, notifyNewMessage, sendReply };
