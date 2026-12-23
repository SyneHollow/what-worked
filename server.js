import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { openDb } from './src/db.js';
import { createApp, PORT, MAX_BODY } from './src/app.js';
import { loadMeaning } from './src/meaning.js';
import { scheduleLinkChecks } from './src/links.js';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const SMALLER = /^(text\/|application\/(json|manifest\+json|wasm))|svg/;
const kept = new Map(); // compressed copies of files that do not change while the server runs

function compress(req, out) {
  const accepts = String(req.headers['accept-encoding'] ?? '');
  const way = /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : null;
  if (!way || out.status !== 200 || out.body.length < 1000 || !SMALLER.test(out.headers['content-type'])) return out;
  const fixed = Buffer.isBuffer(out.body);
  const key = `${way} ${req.url.split('?')[0]}`;
  const body = (fixed && kept.get(key)) || (way === 'br'
    ? brotliCompressSync(out.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : gzipSync(out.body));
  if (fixed) kept.set(key, body);
  return { ...out, body, headers: { ...out.headers, 'content-encoding': way, vary: 'accept-encoding' } };
}

export function serve(db, options) {
  const handle = createApp(db, options);
  const server = createServer((req, res) => {
    const shared = req.url.startsWith('/share-in'); // never read: it should have stayed on the device
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      if (shared) return;
      size += chunk.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', async () => {
      const answer = await handle({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8'), ip: req.socket.remoteAddress });
      const out = compress(req, answer);
      res.writeHead(out.status, out.headers);
      res.end(out.body);
    });
  });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Close the other copy first.` : error.message);
    process.exit(1);
  });
  // 127.0.0.1 only: this laptop, not the network.
  server.listen(PORT, '127.0.0.1', () => console.log(`Running at http://127.0.0.1:${PORT}  (Ctrl+C to stop)`));
  scheduleLinkChecks(db);
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origin = process.env.SITE_ORIGIN || null;
  if (origin && !/^https:\/\/[^/]+\/?$/.test(origin)) {
    console.error('SITE_ORIGIN must be an https address with nothing after the host name.');
    process.exit(1);
  }
  serve(openDb(fileURLToPath(new URL('./data/app.db', import.meta.url))), { origin, meaning: await loadMeaning() });
}
