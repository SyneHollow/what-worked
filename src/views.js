import t from './text/en.js';
import { icon } from './icons.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);

class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

// Every value placed in a page is escaped unless it is already a piece of HTML.
export function html(strings, ...values) {
  const render = (v) => {
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(render).join('');
    if (v === null || v === undefined || v === false) return '';
    return escape(v);
  };
  return new Raw(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
}

// The signature of the site: one mark for each person who tried.
export function marks(stats, small = false) {
  const failed = stats.tried - stats.worked - stats.partly;
  const each = (n, name) => new Raw(`<i class="${name}"></i>`.repeat(n));
  return html`<span class="marks ${small ? 'small-marks' : ''}" role="img" aria-label="${t.home.markText(stats)}">${each(stats.worked, 'worked')}${each(stats.partly, 'partly')}${each(failed, 'failed')}</span>`;
}

export function layout({ title, body, demo = false, due = null, admin = null, script = null, alerts = [], path = '', opening = false }) {
  const tab = (href, name, label) => html`<a href="${href}" ${path === href ? new Raw('aria-current="page"') : ''}>${icon(name)}<span>${label}</span></a>`;
  return String(html`<!doctype html>
<html lang="${t.lang}" dir="${t.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f1f4fb" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0d0f14" media="(prefers-color-scheme: dark)">
<meta name="description" content="${t.description}">
<title>${title === t.siteName ? title : `${title} - ${t.siteName}`}</title>
<link rel="preload" href="/fonts/plex-latin-700.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/plex-latin-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
${!path.startsWith('/admin') && html`<link rel="stylesheet" href="/motion.css">
<script type="module" src="/app.js" blocking="render"></script>`}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/icon-180.png">
<link rel="manifest" href="/manifest.webmanifest">
</head>
<body${opening && new Raw(' class="opening"')}>
<div class="scene" aria-hidden="true"><i></i><i></i><i></i></div>
<a class="skip" href="#content">${t.skip}</a>
${demo && html`<aside class="demo">${t.demoBanner}</aside>`}
<header class="top">
  <div class="wrap">
    <a class="brand" href="/"><span class="marks" aria-hidden="true"><i class="worked"></i><i class="partly"></i><i></i></span>${t.siteName}</a>
    <nav class="tabs" aria-label="${t.nav.main}">
      ${tab('/case', 'folder', t.nav.cases)}
      <details class="menu"><summary aria-label="${t.nav.menu}">${icon('menu')}</summary><div>
        ${tab('/problems', 'list', t.home.list)}
        ${tab('/who', 'building', t.nav.who)}
        ${tab('/follow', 'bell', t.nav.alerts)}
      </div></details>
    </nav>
  </div>
</header>
${admin && html`<nav class="adminbar" aria-label="${t.nav.admin}"><div class="wrap">
  <a href="/admin">${t.nav.review}</a>
  <a href="/admin/names">${t.nav.names}</a>
  <a href="/admin/log">${t.nav.log}</a>
  <form method="post" action="/admin/logout"><input type="hidden" name="csrf" value="${admin.csrf}"><button class="link">${t.nav.logout}</button></form>
</div></nav>`}
<main id="content" class="wrap ${['/', '/search'].includes(path) ? 'bare' : 'sheet'}" tabindex="-1">
${alerts.map((a) => html`<div class="warning banner">${icon('bell')}<p>${t.follow.banner(t.services[a.service])} <a href="/p/${a.problem_id}" dir="auto">${a.title}</a></p></div>`)}
${due && html`<div class="notice banner">${icon('info')}<p>${t.attempt.due} <a href="/mine/${due}">${t.attempt.dueLink}</a></p></div>`}
<div class="notice banner no-print" id="caseDue" hidden></div>
${body}
</main>
<footer class="wrap"><p>${t.notAdvice}</p></footer>
${path.startsWith('/admin') && html`<script type="module" src="/app.js"></script>`}
${script && html`<script type="module" src="${script}"></script>`}
</body>
</html>`);
}
