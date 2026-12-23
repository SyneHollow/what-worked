// The whole site as one function: request in, response out. Tests call it without opening a port.
import { readFileSync } from 'node:fs';
import t from './text/en.js';
import { html, layout } from './views.js';
import { publicRoutes, dueAttempt, myAlerts } from './routes/public.js';
import { adminRoutes } from './routes/admin.js';
import { createLimiter } from './limits.js';
import { createSearch } from './search.js';
import { sha256 } from './db.js';
import { READER } from './reader-path.js';
import { publicProblems } from './publish.js';

export const PORT = Number(process.env.SITE_PORT) || 3103;
export const MAX_BODY = 64 * 1024;
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];

const YEAR = 'public, max-age=31536000, immutable';
const JS = 'text/javascript';
const at = (path) => new URL(path, import.meta.url);
const asset = (path, type, cache = 'no-cache') => ({ type, cache, body: readFileSync(at(path)) });
const STATIC = {
  '/style.css': asset('../public/style.css', 'text/css'),
  '/motion.css': asset('../public/motion.css', 'text/css'),
  '/favicon.svg': asset('../public/favicon.svg', 'image/svg+xml'),
  '/manifest.webmanifest': asset('../public/manifest.webmanifest', 'application/manifest+json'),
  '/robots.txt': asset('../public/robots.txt', 'text/plain'),
  '/text/en.js': asset('./text/en.js', JS),
  '/steps.js': asset('./steps.js', JS),
  '/moves.js': asset('./moves.js', JS),
};
for (const name of ['clean', 'app', 'search', 'paste', 'reader', 'store', 'case', 'case-parts', 'game', 'send-result', 'start-case']) STATIC[`/${name}.js`] = asset(`../public/${name}.js`, JS);
for (const size of [180, 192, 512, 'maskable-512']) STATIC[`/icons/icon-${size}.png`] = asset(`../public/icons/icon-${size}.png`, 'image/png', 'public, max-age=86400');
for (const script of ['latin', 'arabic']) for (const weight of [400, 600, 700]) STATIC[`/fonts/plex-${script}-${weight}.woff2`] = asset(`../public/fonts/plex-${script}-${weight}.woff2`, 'font/woff2', YEAR);

// The photo and PDF readers. Large, so they are only opened when somebody needs them.
const MODULES = '../node_modules/';
const LARGE = Object.fromEntries(Object.entries({
  'tesseract.js': ['tesseract.js/dist/tesseract.esm.min.js', JS],
  'worker.js': ['tesseract.js/dist/worker.min.js', JS],
  'eng.traineddata.gz': ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'application/gzip'],
  'ara.traineddata.gz': ['@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz', 'application/gzip'],
  'pdf.js': ['pdfjs-dist/legacy/build/pdf.min.mjs', JS],
  'pdf.worker.js': ['pdfjs-dist/legacy/build/pdf.worker.min.mjs', JS],
  'wasm/jbig2.wasm': ['pdfjs-dist/wasm/jbig2.wasm', 'application/wasm'],
  'wasm/openjpeg.wasm': ['pdfjs-dist/wasm/openjpeg.wasm', 'application/wasm'],
  'wasm/qcms_bg.wasm': ['pdfjs-dist/wasm/qcms_bg.wasm', 'application/wasm'],
  ...Object.fromEntries(['', '-simd', '-relaxedsimd'].map((kind) => [`tesseract-core${kind}-lstm.wasm.js`, [`tesseract.js-core/tesseract-core${kind}-lstm.wasm.js`, JS]])),
}).map(([name, [path, type]]) => [`${READER}/${name}`, { path: MODULES + path, type }]));

const CSP = "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
// Only the page that reads photos, and the reader's own files, may run WebAssembly. Nothing from another site, ever.
const READER_CSP = `${CSP}; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob:`;
const SECURITY = {
  'content-security-policy': CSP,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'cache-control': 'no-store',
};

// The offline copy changes its name whenever a file it holds changes.
const etag = (body) => `"${sha256(body).slice(0, 20)}"`;
for (const file of Object.values(STATIC)) file.etag = etag(file.body);
const SAVED = ['/case', ...Object.keys(STATIC).filter((p) => p !== '/robots.txt')];
STATIC['/sw.js'] = asset('../public/sw.js', JS);
STATIC['/sw.js'].body = Buffer.from(String(STATIC['/sw.js'].body)
  .replace('__SAVED__', JSON.stringify(SAVED))
  .replace('__VERSION__', sha256(Object.values(STATIC).map((f) => f.etag).join() + STATIC['/sw.js'].body + readFileSync(at('./views.js')) + readFileSync(at('./routes/public.js'))).slice(0, 12)));
STATIC['/sw.js'].etag = etag(STATIC['/sw.js'].body);

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((c) => c.trim().split('=')).filter((c) => c.length === 2));
}

// origin: the public https address when the site is hosted, for example behind a reverse proxy.
// meaning: the function from meaning.js, or null to search by words only.
export function createApp(db, { demo = false, origin = null, meaning = null } = {}) {
  const publicHost = origin ? new URL(origin).host : null;
  const state = { logins: new Map() };
  const allow = createLimiter(() => db.now().getTime());
  const search = createSearch(meaning);
  const ready = search.prepare(publicProblems(db));

  // Returns a response, or a promise of one when searching by meaning.
  function handle({ method, url, headers = {}, body = '', ip = 'local' }) {
    const host = headers.host;
    const respond = (status, content, extra = {}) => ({
      status, body: content,
      headers: { 'content-type': 'text/html; charset=utf-8', ...SECURITY, ...extra },
    });
    const plain = (status, message) => respond(status, layout({ title: message, body: html`<p class="error">${message}</p>`, demo }));

    // Only answer to our own address, and only accept changes sent from our own pages.
    const hosted = publicHost !== null && host === publicHost;
    if (!hosted && !HOSTS.includes(host)) return plain(403, t.errors.forbidden);
    const site = hosted ? new URL(origin).origin : `http://${host}`;
    // Another app shared something and the browser did not keep it on the device. Look at nothing, store nothing.
    if (method === 'POST' && url.startsWith('/share-in')) return respond(303, '', { location: '/start?share=retry' });
    if (method === 'POST' && headers.origin !== site) return plain(403, t.errors.forbidden);
    // Behind a proxy every visitor arrives from the proxy, which names the real one last in this header.
    const client = (origin && headers['x-forwarded-for']?.split(',').at(-1).trim()) || ip;
    if (method !== 'GET' && method !== 'POST') return plain(404, t.errors.notFound);
    if (body.length > MAX_BODY) return plain(413, t.errors.tooLong);

    // Joined as text, so an address such as "//" cannot be read as another site and crash the parser.
    const { pathname, searchParams } = new URL(`http://${host}${url.startsWith('/') ? url : '/'}`);
    if (method === 'GET' && Object.hasOwn(STATIC, pathname)) {
      const file = STATIC[pathname];
      const same = headers['if-none-match'] === file.etag;
      return respond(same ? 304 : 200, same ? '' : file.body, { 'content-type': /^(text|application\/manifest)/.test(file.type) ? `${file.type}; charset=utf-8` : file.type, 'cache-control': file.cache, etag: file.etag });
    }
    if (method === 'GET' && Object.hasOwn(LARGE, pathname)) {
      const file = LARGE[pathname];
      file.body ??= readFileSync(at(file.path));
      return respond(200, file.body, { 'content-type': file.type, 'cache-control': YEAR, 'content-security-policy': READER_CSP });
    }

    const ctx = {
      demo,
      db, state, method, site, client,
      allow: (kind, item) => allow(client, kind, item),
      search,
      secure: site.startsWith('https:') ? '; Secure' : '',
      path: pathname,
      query: searchParams,
      // Browsers send line breaks as CR LF. Store and compare them as plain line breaks.
      form: new URLSearchParams(body.replace(/%0D%0A/gi, '%0A')),
      cookies: parseCookies(headers.cookie),
      page(title, content, { status = 200, admin = null, due, alerts, script = null, reader = false } = {}) {
        const dueId = due === false ? null : dueAttempt(ctx);
        const warnings = alerts === false || admin ? [] : myAlerts(ctx);
        return respond(status, layout({ title, body: content, demo, admin, script, due: dueId, alerts: warnings, path: pathname, opening: pathname === '/' && !headers.referer?.startsWith(`${site}/`) }), reader ? { 'content-security-policy': READER_CSP } : {});
      },
      part: (content, status = 200) => respond(status, String(content)),
      json: (data, extra = {}) => respond(200, JSON.stringify(data), { 'content-type': 'application/json; charset=utf-8', ...extra }),
      redirect: (location, extra = {}) => respond(303, '', { location, ...extra }),
      notFound: () => plain(404, t.errors.notFound),
      forbidden: () => plain(403, t.errors.forbidden),
    };

    const failed = (error) => {
      console.error(error.stack); // the stack only; request content is never logged
      return plain(500, t.errors.server);
    };
    try {
      const response = pathname === '/admin' || pathname.startsWith('/admin/') ? adminRoutes(ctx) : publicRoutes(ctx);
      return response instanceof Promise ? response.catch(failed) : response ?? ctx.notFound();
    } catch (error) {
      return failed(error);
    }
  }
  return Object.assign(handle, { ready });
}
