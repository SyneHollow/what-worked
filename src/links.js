// Once a month: is every sentence we quoted from an official page still on that page?
// Only the addresses kept with official routes and offices are opened. Nothing about visitors is sent.
export const CHECK_EVERY_DAYS = 30;
const DAY = 86400000;
const MAX_BYTES = 12 * 1024 * 1024;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—' };

// Letters and digits only, so spacing, curly quotes and page code never look like a change.
export function plain(page) {
  return String(page)
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all)
    .normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export const holdsQuote = (page, quote) => plain(page).includes(plain(quote));

// Many official guides are PDF files.
async function pdfText(data) {
  const { getDocument, VerbosityLevel } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data, verbosity: VerbosityLevel.ERRORS }).promise;
  const parts = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    parts.push(items.map((i) => i.str).join(' '));
  }
  await pdf.loadingTask.destroy();
  return parts.join(' ');
}

// Returns the page, or null when it cannot be read. A page that is gone counts as changed.
export async function openPage(url, fetcher = fetch) {
  if (!url.startsWith('https://')) return { gone: true };
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; monthly-link-check/1.0)', 'accept-language': 'en' } });
    if (res.status === 404 || res.status === 410) return { gone: true };
    if (!res.ok || Number(res.headers.get('content-length')) > MAX_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const isPdf = String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';
    return { text: isPdf ? await pdfText(bytes) : new TextDecoder().decode(bytes) };
  } catch {
    return null;
  }
}

// Checks the sources that are due. Returns how many were checked and how many changed.
export async function checkLinks(db, { open = openPage, everyDays = CHECK_EVERY_DAYS } = {}) {
  const cutoff = new Date(db.now().getTime() - everyDays * DAY).toISOString();
  const due = db.all('SELECT * FROM sources WHERE checked_at <= ? ORDER BY url', cutoff);
  const pages = Map.groupBy(due, (s) => s.url);
  const count = { checked: 0, changed: 0, unreachable: 0 };
  // One page at a time, to be gentle with the sites.
  for (const [url, sources] of pages) {
    const page = await open(url);
    for (const source of sources) {
      const state = !page ? 'unreachable' : !page.gone && holdsQuote(page.text, source.quote) ? 'ok' : 'changed';
      db.run('UPDATE sources SET state = ?, checked_at = ? WHERE id = ?', state, db.stamp(), source.id);
      count.checked += 1;
      if (state !== 'ok') count[state] += 1;
    }
  }
  if (count.checked) db.audit('system', 'links.check', `${count.checked} checked, ${count.changed} changed, ${count.unreachable} unreachable`);
  return count;
}

// Looks once a day; each source is due only every 30 days.
export function scheduleLinkChecks(db) {
  const run = () => checkLinks(db).catch((error) => console.error(`Link check failed: ${error.message}`));
  const first = setTimeout(run, 60000);
  const daily = setInterval(run, DAY);
  first.unref();
  daily.unref();
}
