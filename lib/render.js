'use strict';
/* Renders views/site.html with the current content. {{path}} is escaped text, {{{blocks.x}}} is HTML built here. */
const fs = require('fs');
const path = require('path');

const TEMPLATE_FILE = path.join(__dirname, '..', 'views', 'site.html');
let template = fs.readFileSync(TEMPLATE_FILE, 'utf8');
let cached = null;
const BUILD = Date.now().toString(36);

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const digits = s => String(s || '').replace(/[^\d+]/g, '');
const short = s => { const t = String(s || '').split(/[.,:;]/)[0]; return t.length > 58 ? `${t.slice(0, 55).replace(/\s+\S*$/, '')}…` : t; };

const SOL_ICONS = ['card', 'agent', 'bars', 'lens', 'shield'];
const SEC_ICONS = ['coins', 'receipt', 'cross', 'building', 'chat', 'cap'];
const FALLBACK = {
  card: '<rect x="5" y="11" width="38" height="26" rx="4"/><path d="M5 19h38M12 30h8"/>',
  agent: '<circle cx="24" cy="24" r="6"/><circle cx="8" cy="10" r="3.5"/><circle cx="40" cy="10" r="3.5"/><circle cx="8" cy="38" r="3.5"/><circle cx="40" cy="38" r="3.5"/>',
  bars: '<path d="M6 40h36M12 34V24M22 34V16M32 34V20"/>',
  lens: '<circle cx="21" cy="21" r="13"/><path d="M31 31l11 11"/>',
  shield: '<path d="M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11z"/><path d="M17 24l5 5 9-10"/>',
  coins: '<ellipse cx="24" cy="14" rx="14" ry="5"/><path d="M10 14v20c0 3 6 5 14 5s14-2 14-5V14"/>',
  receipt: '<path d="M12 5h24v38l-4-3-4 3-4-3-4 3-4-3-4 3z"/><path d="M18 15h12M18 22h12M18 29h8"/>',
  cross: '<path d="M18 6h12v12h12v12H30v12H18V30H6V18h12z"/>',
  building: '<path d="M6 18L24 7l18 11M10 18v18M19 18v18M29 18v18M38 18v18M5 40h38"/>',
  chat: '<path d="M8 10h32v22H20l-8 7v-7H8z"/>',
  cap: '<path d="M4 18l20-9 20 9-20 9z"/><path d="M12 22v10c4 4 20 4 24 0V22"/>'
};
const ico = (name, cls = 'ico') => `<div class="${cls}" data-icon="${name}"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">${FALLBACK[name]}</svg></div>`;
const MARK = (bg, fg) => `<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="16" fill="${bg}"/><path d="M10 21a9 9 0 0 1 14 0M7 17.5a13 13 0 0 1 20 0" fill="none" stroke="${fg}" stroke-width="2.2" stroke-linecap="round"/><circle cx="17" cy="24" r="2.6" fill="${fg}"/></svg>`;

function blocks(c) {
  const b = {};
  const logoImg = c.brand.logo ? `<img src="${esc(c.brand.logo)}" alt="${esc(c.brand.name)} logo">` : '';
  b.logo = logoImg || MARK('#8e1022', '#fff');
  b.favicon = c.brand.favicon
    ? `<link rel="icon" href="${esc(c.brand.favicon)}"><link rel="apple-touch-icon" href="${esc(c.brand.favicon)}">`
    : `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><circle cx="17" cy="17" r="16" fill="#8e1022"/><path d="M10 21a9 9 0 0 1 14 0M7 17.5a13 13 0 0 1 20 0" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="17" cy="24" r="2.6" fill="#fff"/></svg>')}">`;
  b.suffix = c.brand.suffix ? ` <small>${esc(c.brand.suffix)}</small>` : '';
  b.nameText = logoImg ? `<span class="vh">${esc(c.brand.name)}</span>` : `<span>${esc(c.brand.name)}${b.suffix}</span>`;
  b.footerLogo = logoImg ? `<span class="flogoimg">${logoImg}</span>` : `${MARK('#fff', '#8e1022')}${esc(c.brand.name)}`;

  const sol = c.solutions.items, sec = c.sectors.items;
  const solHref = i => (i === 2 ? '#revenue' : i === 3 ? '#approach' : '#solutions');
  b.menuSolutions = sol.map((s, i) => `<a href="${solHref(i)}"><b>${esc(s.title)}</b><span>${esc(short(s.text))}</span></a>`).join('') + `<a href="#contact"><b>Talk to an expert</b><span>${esc(c.hero.ctaPrimary)}</span></a>`;
  b.menuSectors = sec.map(s => `<a href="#sectors"><b>${esc(s.title)}</b><span>${esc(short(s.text))}</span></a>`).join('');

  b.proof = c.proof.map(p => `<li><strong>${esc(p.title)}</strong>${esc(p.text)}</li>`).join('');
  b.solutions = sol.map((s, i) => {
    const bullets = String(s.bullets || '').split('\n').map(x => x.trim()).filter(Boolean);
    return `<article class="card${i < 2 ? ' wide' : ''}">${ico(SOL_ICONS[i])}<h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>${bullets.length ? `<ul>${bullets.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</article>`;
  }).join('');
  b.steps = c.approach.steps.map(s => `<li><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></li>`).join('');
  b.sectors = sec.map((s, i) => `<div class="sc" id="s${i}">${ico(SEC_ICONS[i])}<div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div></div>`).join('');
  b.audiences = String(c.about.audiences || '').split(',').map(x => x.trim()).filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
  b.disciplines = c.about.disciplines.map(d => `<div><h3>${esc(d.title)}</h3><p>${esc(d.text)}</p></div>`).join('')
    + (c.about.compliance ? `<p class="comply"><strong>Compliance by design.</strong> ${esc(c.about.compliance)}</p>` : '');
  b.faq = c.faq.items.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');

  const k = c.contact;
  const rows = [];
  if (k.address) rows.push(`<div><strong>Head office</strong>${esc(k.address)}${k.mapUrl ? ` · <a href="${esc(k.mapUrl)}" rel="noopener">Map</a>` : ''}</div>`);
  if (k.phone) rows.push(`<div><strong>Phone</strong><a href="tel:${esc(digits(k.phone))}">${esc(k.phone)}</a></div>`);
  if (k.whatsapp) rows.push(`<div><strong>WhatsApp</strong><a href="https://wa.me/${esc(digits(k.whatsapp).replace('+', ''))}" rel="noopener">${esc(k.whatsapp)}</a></div>`);
  if (k.email) rows.push(`<div><strong>Email</strong><a href="mailto:${esc(k.email)}">${esc(k.email)}</a></div>`);
  if (k.hours) rows.push(`<div><strong>Office hours</strong>${esc(k.hours)}</div>`);
  if (k.website) rows.push(`<div><strong>Website</strong><a href="https://${esc(k.website.replace(/^https?:\/\//, ''))}">${esc(k.website)}</a></div>`);
  b.contactInfo = rows.join('');

  const fc = [];
  if (k.phone) fc.push(`<li><a href="tel:${esc(digits(k.phone))}">${esc(k.phone)}</a></li>`);
  if (k.email) fc.push(`<li><a href="mailto:${esc(k.email)}">${esc(k.email)}</a></li>`);
  if (k.address) fc.push(`<li>${esc(k.address)}</li>`);
  b.footerContact = fc.join('');
  b.footerSolutions = sol.map((s, i) => `<li><a href="${solHref(i)}">${esc(s.title)}</a></li>`).join('');
  b.footerSectors = sec.map(s => `<li><a href="#sectors">${esc(s.title)}</a></li>`).join('');
  const SOC = { linkedin: 'LinkedIn', x: 'X', facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube' };
  b.social = Object.entries(SOC).filter(([key]) => c.social[key]).map(([key, label]) => `<a href="${esc(c.social[key])}" rel="noopener">${label}</a>`).join('');
  b.year = String(new Date().getFullYear());
  b.v = BUILD;

  const sameAs = Object.values(c.social).filter(Boolean);
  const ld = {
    '@context': 'https://schema.org', '@type': 'ProfessionalService', name: c.brand.name, legalName: c.brand.legalName, url: c.seo.url,
    slogan: c.hero.headline, description: c.seo.description,
    address: { '@type': 'PostalAddress', streetAddress: k.address, addressCountry: 'NG' },
    areaServed: ['Nigeria', 'West Africa', 'Africa', 'United Kingdom']
  };
  if (k.phone) ld.telephone = k.phone;
  if (k.email) ld.email = k.email;
  if (c.brand.logo) { try { ld.logo = new URL(c.brand.logo, c.seo.url || 'https://www.signalai.com.ng/').href; } catch { /* invalid canonical address: leave the logo out */ } }
  if (sameAs.length) ld.sameAs = sameAs;
  b.jsonld = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  return b;
}

function render(content) {
  if (cached) return cached;
  const data = { ...content, blocks: blocks(content) };
  cached = template.replace(/\{\{\{\s*([\w.]+)\s*\}\}\}|\{\{\s*([\w.]+)\s*\}\}/g, (_, raw, text) => (raw ? String(get(data, raw) ?? '') : esc(get(data, text))));
  return cached;
}

function invalidate() {
  cached = null;
  if (process.env.NODE_ENV !== 'production') template = fs.readFileSync(TEMPLATE_FILE, 'utf8');
}

module.exports = { render, invalidate };
