'use strict';
/* Everything editable on the website lives here: the default copy, and the schema that drives both
   server-side validation and the admin panel's forms. Add a field here and it appears in the admin. */

const DEFAULTS = {
  brand: { name: 'Signal AI', suffix: 'Nigeria', legalName: 'SIGNAL AI LLP', logo: '', favicon: '' },
  seo: {
    title: 'Signal AI | AI & Fintech Software Company in Abuja, Nigeria',
    description: 'Signal AI builds secure AI applications, agentic AI, payment systems and revenue assurance platforms for enterprises and state governments in Nigeria and Africa. Book a gap analysis.',
    keywords: 'AI company Nigeria, fintech software development Nigeria, payment app developers Abuja, revenue assurance software Nigeria, agentic AI Africa, IGR solutions state government, digital transformation Nigeria',
    url: 'https://www.signalai.com.ng/'
  },
  hero: {
    headline: 'We find the gaps. AI closes them.',
    sub: 'Enterprise AI, fintech and revenue assurance software for businesses and governments in Nigeria, Africa and beyond.',
    intro: 'Signal AI designs, builds and deploys secure AI applications, agentic AI workflows and payment systems for private enterprises, public institutions and state governments. Every engagement starts with a gap analysis, so what we build fits how you actually work.',
    ctaPrimary: 'Book a gap analysis',
    ctaSecondary: 'Explore our solutions',
    partner: 'Let us partner with you to build an AI-driven solution that strengthens your business.'
  },
  proof: [
    { title: 'Nigeria and the UK', text: 'Tailored solutions delivered for organisations in both markets.' },
    { title: 'State governments', text: 'Revenue systems that plug leakages and grow internally generated revenue.' },
    { title: 'One expert team', text: 'Technology, cybersecurity, finance and project leadership working together.' },
    { title: 'Abuja headquarters', text: 'Serving Nigeria, West Africa, the wider continent and global clients.' }
  ],
  solutions: {
    heading: 'What we build',
    lead: 'Secure, auditable systems for organisations where downtime, fraud or a compliance failure is not an option.',
    items: [
      { title: 'Fintech and payment applications', text: 'Custom payment platforms and financial software built for high transaction volumes, reliability and security.', bullets: 'Payment gateways, wallets and collection platforms\nTransaction workflows, settlement and reconciliation\nPartner, bank and switch integrations' },
      { title: 'Agentic AI and enterprise systems', text: 'Goal-driven AI agents and enterprise applications that take on real operational work, with audit trails and human oversight built in.', bullets: 'Intelligent case handling and document processing\nDecision support, risk scoring and anomaly detection\nAI assistants for staff and customers' },
      { title: 'Revenue assurance and public-sector platforms', text: 'Systems for state governments and institutions that track every obligation, close leakages and improve collection.', bullets: '' },
      { title: 'Gap analysis and digital transformation', text: 'A full review of processes, systems and compliance, followed by a practical roadmap and the software to deliver it.', bullets: '' },
      { title: 'Technology, risk and business consulting', text: 'Advice on architecture, security readiness, financial alignment and programme delivery for leadership teams.', bullets: '' }
    ]
  },
  approach: {
    heading: 'Diagnosis before deployment',
    lead: 'Difficult problems rarely fail for lack of tools. They fail when teams rush past the root cause. We never force generic software onto complex operations: we study your business, your regulators and your data first, then build what fits.',
    steps: [
      { title: 'Diagnose', text: 'We audit how work actually moves: processes, systems, data flows, compliance obligations and the places where value or revenue leaks.' },
      { title: 'Design', text: 'We architect a solution around your operations, regulations and budget, with security built in from the first diagram.' },
      { title: 'Deploy', text: 'We build, integrate and launch in controlled stages, train your people, and keep humans in charge of critical decisions.' },
      { title: 'Assure', text: 'We measure results against the gaps we found, monitor performance, and keep improving the system as you grow.' }
    ]
  },
  sectors: {
    heading: 'Built for high-stakes sectors',
    lead: 'We design each system for the rules, risks and people of the sector it serves.',
    items: [
      { title: 'Finance and payments', text: 'Payment platforms, fraud and risk analytics, reconciliation and compliance automation.' },
      { title: 'Revenue and public administration', text: 'Taxpayer enumeration, assessment, billing, collection and real-time revenue dashboards.' },
      { title: 'Healthcare', text: 'Patient and records workflows, claims processing and operational analytics with strong data protection.' },
      { title: 'Government and public sector', text: 'Citizen services, case management and secure data platforms for ministries and agencies.' },
      { title: 'Business process outsourcing', text: 'AI agents that triage, route and resolve high volumes of work with consistent quality.' },
      { title: 'Education', text: 'Admissions, fees, student records and learning support tools for schools and institutions.' }
    ]
  },
  revenue: {
    heading: 'Plug the leaks. Grow internally generated revenue.',
    lead: 'Nigerian state governments use our tailored revenue systems to see every obligation from registration to reconciliation and close the points where money escapes.',
    note: 'A simplified view of a typical state revenue chain. Every engagement starts by mapping your own.'
  },
  about: {
    heading: 'One team, three disciplines',
    lead: 'SIGNAL AI LLP is a registered technology, AI engineering, fintech and advisory partnership headquartered in Abuja. Our strength is combining perspectives that usually work in silos, so the systems we build are secure, commercially sound and delivered on time.',
    audienceHeading: 'Who we serve',
    audiences: 'C-suite executives, IT and operations leaders, Government agencies, State revenue services, Fintechs and banks, SME founders',
    audienceNote: 'No organisation is too small to start a conversation, and no operational challenge is too complex to engineer around.',
    disciplines: [
      { title: 'Technology and cybersecurity', text: 'Security-first architecture, data protection and operational integrity, with an eye for detail in every layer.' },
      { title: 'Investment and finance', text: 'Roadmaps grounded in commercial viability, financial control and measurable return.' },
      { title: 'Project and business consulting', text: 'Complex stakeholder needs and regulatory realities turned into disciplined execution.' }
    ],
    compliance: 'We build to the frameworks your regulators and auditors use, including the Nigeria Data Protection Act 2023, CBN guidelines, PCI DSS and ISO/IEC 27001.'
  },
  faq: {
    heading: 'Questions we often hear',
    lead: "If yours isn't here, ask us directly. A first conversation costs nothing.",
    items: [
      { q: 'What does Signal AI do?', a: 'We are an AI and fintech software company in Abuja, Nigeria. We design, build and deploy AI applications, agentic AI workflows, payment systems and revenue assurance platforms, and we advise organisations on technology, risk and transformation.' },
      { q: 'Where do you work?', a: 'We are headquartered in Abuja and serve clients across Nigeria, West Africa, the wider African continent and international markets, including the United Kingdom.' },
      { q: 'How does a gap analysis work?', a: 'We review how work flows through your organisation, the systems and data behind it, your regulatory obligations and where value or revenue is lost. You receive clear findings and a practical roadmap before any software is built.' },
      { q: 'Is agentic AI safe for regulated sectors?', a: 'Yes, when it is designed properly. Our agents work within defined permissions, log every action for audit, and hand critical decisions to people. Security and data protection are part of the design from day one.' },
      { q: 'Do you work with small businesses?', a: 'Yes. Alongside large enterprises and governments, we help SME founders start with a focused, affordable improvement project and scale from there.' }
    ]
  },
  contact: {
    heading: 'Let us partner with you',
    lead: 'Whether you are leading a state revenue initiative, scaling a fintech platform, modernising operations in Nigeria, the UK or across Africa, or starting a focused improvement project, let us partner with you to build an AI-driven solution that strengthens your business.',
    address: '14 Dako Close, Mabushi, Abuja, FCT, Nigeria',
    phone: '',
    whatsapp: '',
    email: '',
    hours: '',
    website: 'www.signalai.com.ng',
    mapUrl: '',
    formSuccess: 'Thank you. We have received your message and will reply within one business day.'
  },
  footer: { blurb: 'We find the gaps. AI closes them. Enterprise AI, fintech and revenue assurance from Abuja to the world.' },
  social: { linkedin: '', x: '', facebook: '', instagram: '', youtube: '' }
};

/* tab: which admin screen shows the group. type: text (default) | textarea | url | email | tel | list */
const SCHEMA = [
  { tab: 'branding', group: 'Company name', fields: [
    { k: 'brand.name', label: 'Short name', max: 40 },
    { k: 'brand.suffix', label: 'Label after the name', max: 30, hint: 'Shown small next to the name, for example "Nigeria". Leave empty to hide.' },
    { k: 'brand.legalName', label: 'Legal name', max: 80 }
  ] },
  { tab: 'contact', group: 'Contact details', fields: [
    { k: 'contact.address', label: 'Office address', type: 'textarea', max: 200 },
    { k: 'contact.phone', label: 'Phone number', type: 'tel', max: 40, hint: 'For example +234 803 000 0000' },
    { k: 'contact.whatsapp', label: 'WhatsApp number', type: 'tel', max: 40, hint: 'International format. Leave empty to hide.' },
    { k: 'contact.email', label: 'Public email address', type: 'email', max: 120 },
    { k: 'contact.hours', label: 'Office hours', max: 80, hint: 'For example Monday to Friday, 9am to 5pm WAT' },
    { k: 'contact.website', label: 'Website (as shown)', max: 80 },
    { k: 'contact.mapUrl', label: 'Google Maps link', type: 'url', max: 500 }
  ] },
  { tab: 'contact', group: 'Social media links', fields: [
    { k: 'social.linkedin', label: 'LinkedIn', type: 'url', max: 300 },
    { k: 'social.x', label: 'X (Twitter)', type: 'url', max: 300 },
    { k: 'social.facebook', label: 'Facebook', type: 'url', max: 300 },
    { k: 'social.instagram', label: 'Instagram', type: 'url', max: 300 },
    { k: 'social.youtube', label: 'YouTube', type: 'url', max: 300 }
  ] },
  { tab: 'seo', group: 'Search engines', fields: [
    { k: 'seo.title', label: 'Page title', max: 70, hint: 'Shown in Google results and the browser tab. Aim for 50 to 60 characters.' },
    { k: 'seo.description', label: 'Meta description', type: 'textarea', max: 170, hint: 'Shown under the title in Google. Aim for 140 to 160 characters.' },
    { k: 'seo.keywords', label: 'Keywords', type: 'textarea', max: 400 },
    { k: 'seo.url', label: 'Canonical address', type: 'url', max: 200 }
  ] },
  { tab: 'content', group: 'Hero (top of the page)', fields: [
    { k: 'hero.headline', label: 'Headline / tagline', max: 90 },
    { k: 'hero.sub', label: 'Sub-headline', type: 'textarea', max: 200 },
    { k: 'hero.intro', label: 'Introduction', type: 'textarea', max: 500 },
    { k: 'hero.ctaPrimary', label: 'Main button label', max: 40 },
    { k: 'hero.ctaSecondary', label: 'Second button label', max: 40 },
    { k: 'hero.partner', label: 'Partnership line', type: 'textarea', max: 200 }
  ] },
  { tab: 'content', group: 'Track record strip', fields: [
    { k: 'proof', label: 'Items', type: 'list', min: 1, max: 4, item: [{ k: 'title', label: 'Title', max: 60 }, { k: 'text', label: 'Text', type: 'textarea', max: 200 }] }
  ] },
  { tab: 'content', group: 'Solutions', fields: [
    { k: 'solutions.heading', label: 'Heading', max: 80 },
    { k: 'solutions.lead', label: 'Introduction', type: 'textarea', max: 300 },
    { k: 'solutions.items', label: 'Solution cards', type: 'list', fixed: 5, item: [{ k: 'title', label: 'Title', max: 80 }, { k: 'text', label: 'Description', type: 'textarea', max: 300 }, { k: 'bullets', label: 'Bullet points (one per line, optional)', type: 'textarea', max: 600 }] }
  ] },
  { tab: 'content', group: 'Approach', fields: [
    { k: 'approach.heading', label: 'Heading', max: 80 },
    { k: 'approach.lead', label: 'Introduction', type: 'textarea', max: 400 },
    { k: 'approach.steps', label: 'Steps', type: 'list', fixed: 4, item: [{ k: 'title', label: 'Step name', max: 40 }, { k: 'text', label: 'Description', type: 'textarea', max: 300 }] }
  ] },
  { tab: 'content', group: 'Sectors', fields: [
    { k: 'sectors.heading', label: 'Heading', max: 80 },
    { k: 'sectors.lead', label: 'Introduction', type: 'textarea', max: 300 },
    { k: 'sectors.items', label: 'Sector cards', type: 'list', fixed: 6, item: [{ k: 'title', label: 'Sector', max: 60 }, { k: 'text', label: 'Description', type: 'textarea', max: 250 }] }
  ] },
  { tab: 'content', group: 'Revenue assurance', fields: [
    { k: 'revenue.heading', label: 'Heading', max: 90 },
    { k: 'revenue.lead', label: 'Introduction', type: 'textarea', max: 300 },
    { k: 'revenue.note', label: 'Small note under the chain', max: 200 }
  ] },
  { tab: 'content', group: 'About', fields: [
    { k: 'about.heading', label: 'Heading', max: 80 },
    { k: 'about.lead', label: 'About text', type: 'textarea', max: 600 },
    { k: 'about.audienceHeading', label: '"Who we serve" heading', max: 60 },
    { k: 'about.audiences', label: 'Audiences (comma separated)', type: 'textarea', max: 400 },
    { k: 'about.audienceNote', label: 'Note under audiences', type: 'textarea', max: 300 },
    { k: 'about.disciplines', label: 'Disciplines', type: 'list', fixed: 3, item: [{ k: 'title', label: 'Title', max: 60 }, { k: 'text', label: 'Text', type: 'textarea', max: 250 }] },
    { k: 'about.compliance', label: 'Compliance statement', type: 'textarea', max: 400, hint: 'Only list frameworks you actually follow.' }
  ] },
  { tab: 'content', group: 'FAQ', fields: [
    { k: 'faq.heading', label: 'Heading', max: 80 },
    { k: 'faq.lead', label: 'Introduction', type: 'textarea', max: 200 },
    { k: 'faq.items', label: 'Questions', type: 'list', min: 0, max: 20, item: [{ k: 'q', label: 'Question', max: 160 }, { k: 'a', label: 'Answer', type: 'textarea', max: 1000 }] }
  ] },
  { tab: 'content', group: 'Contact section and footer', fields: [
    { k: 'contact.heading', label: 'Contact heading', max: 80 },
    { k: 'contact.lead', label: 'Contact introduction', type: 'textarea', max: 500 },
    { k: 'contact.formSuccess', label: 'Message shown after a visitor sends the form', type: 'textarea', max: 300 },
    { k: 'footer.blurb', label: 'Footer text', type: 'textarea', max: 250 }
  ] }
];

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const set = (obj, path, val) => {
  const ks = path.split('.');
  let o = obj;
  ks.slice(0, -1).forEach(k => { o = o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; });
  o[ks[ks.length - 1]] = val;
};
const clean = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max || 2000);
const isUrl = v => v === '' || /^https?:\/\/[^\s<>"']+$/i.test(v);
const isEmail = v => v === '' || /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(v);

/* Build a fresh content object from the schema, taking only known fields from the input. */
function sanitizeContent(input, current) {
  const out = JSON.parse(JSON.stringify(current || DEFAULTS));
  const errors = [];
  for (const g of SCHEMA) {
    for (const f of g.fields) {
      const raw = get(input, f.k);
      if (raw === undefined) continue;
      if (f.type === 'list') {
        if (!Array.isArray(raw)) { errors.push(`${f.label}: expected a list.`); continue; }
        let items = raw.map(it => Object.fromEntries(f.item.map(sub => [sub.k, clean(it && it[sub.k], sub.max)])));
        if (f.fixed) {
          const base = get(DEFAULTS, f.k);
          items = base.map((b, i) => items[i] || { ...b });
        } else {
          if (items.length > f.max) items = items.slice(0, f.max);
          if (items.length < (f.min || 0)) { errors.push(`${g.group}: add at least ${f.min} item.`); continue; }
        }
        set(out, f.k, items);
        continue;
      }
      const v = clean(raw, f.max);
      if (f.type === 'url' && !isUrl(v)) { errors.push(`${f.label}: use a full address starting with https://`); continue; }
      if (f.type === 'email' && !isEmail(v)) { errors.push(`${f.label}: enter a valid email address.`); continue; }
      set(out, f.k, v);
    }
  }
  return { content: out, errors };
}

/* Fill in any fields added to DEFAULTS after the content file was first created. */
function withDefaults(content) {
  const merge = (d, c) => {
    if (Array.isArray(d)) return Array.isArray(c) ? c : d;
    if (d && typeof d === 'object') {
      const o = {};
      for (const k of Object.keys(d)) o[k] = merge(d[k], c ? c[k] : undefined);
      return o;
    }
    return c === undefined ? d : c;
  };
  return merge(DEFAULTS, content);
}

module.exports = { DEFAULTS, SCHEMA, sanitizeContent, withDefaults, isEmail, clean };
