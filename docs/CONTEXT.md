# Context

What Worked: one person beats an everyday problem and everyone else gets the method, ranked by whether it worked, never by votes. The site then plays the case with the person until it is won, "Their move. Your move.": a message to send, a button for what they answered, and the next message. Port 3103, or another with `SITE_PORT`. See `STATUS.md` for what is built and tested.

## Decisions by Shayaan
- No accounts: a private code in the browser, plus a private link for each try.
- Cleaned pasted text is deleted after review. Text used only for matching is never saved.
- Home asks "What happened?" with two choices, a photo or paste. Search is a small link to `/search`.
- Launch with six problems. The other 34 official routes wait under "Later" in the review list.
- Look, approved 2026-12-23: glass panels over three flat shapes, no gradients. Black for text and main buttons, blue for links and choices, coral for deadlines. Green, amber and grey still mean results and nothing else. This replaced "plain ground, no glass".
- Screens stay in English for now. Searching works in English and Arabic, and the messages of the game have both languages.

## Rules changed by the approval of 2026-12-23
- Live search sends cleaned words (up to 200 characters, no numbers) without "I agree". Pasted, scanned or longer text still waits for "I agree".
- The search model runs inside this server, not through `LLM_BASE_URL`. Automated tests use a fake model.
- Government offices may be named once the admin approves the office. Companies, shops and people may not.
- The photo and PDF reader may run WebAssembly, from this site only, on `/start` only.
- When a game ends the server may receive five facts, only after the person agrees: the problem, the replies tapped, the answers used, the result and the number of days. The server adds the month, never the day. No cookie goes with it.
- "Worked for N of M" appears beside an answer only from 5 approved results. Before that: "No results yet. Based on the official rule."
- Once every 30 days the server opens the official links it quotes. It sends nothing about visitors.

## Design
- Node 24 built-in server, SQLite and test runner. The site is one request-in, response-out function (`src/app.js`), so tests need no port.
- "Tried by N" means N approved results. Ranking: Wilson lower bound, "partly" counts half, "not enough" below 5.
- `src/publish.js` is the only path to a public page. The admin ticks every warning and confirms no company, shop or person is named.
- An official route is published together with its problem page, or not at all. It is labelled "Official route" and has no results until people report them.
- My case lives only in the browser (`localStorage`). Starting a game sends nothing. For other methods the server learns only that somebody is trying method N.
- The game: 12 messages for each problem (first, an answer to 10 replies, official complaint). The same reply twice, "case closed" after an answer, or silence after the complaint leads to the complaint. Rules in `src/moves.js`, used by browser and server.
- The person taps every reply. A pasted reply only moves the likely buttons to the front, with a word list on the device. The search model never sees it.
- All 12 messages of a problem are published together. One that speaks of a right or a law cannot be published without an official quote. Arabic shows only after "a native speaker has checked this".
- N counts results where that answer was the last one before the problem was solved. M counts results that used it. Shayaan approves each shared result first.
- A case keeps the messages it started with. The page with the numbers is the same for everybody, so nobody's case can be guessed from it.
- Search score: closeness to the page minus closeness to unrelated sentences, plus shared words and the emirate named. Settings: `TUNING` in `src/search.js`.
- Steps are one per line. Marks at the end: `[wait 5 days]`, `[check]` (the clock skips it), `[write]` (a message to the business).
- Movement is in `public/motion.css` and the end of `public/app.js`. Visitor pages only; the admin area has just the lift, press and folding from `style.css`. It moves only transform, opacity and clip-path, except the folding parts. Nothing loops, and nobody who asks for reduced motion gets any of it.
- All on-screen text is in `src/text/en.js`. Colours are named at the top of `public/style.css`.

## Where things are
| Path | What |
|---|---|
| `server.js`, `src/app.js` | Server on 127.0.0.1, request handling, origin checks, security headers |
| `src/routes/` | Visitor pages and admin pages |
| `src/db.js` | SQLite tables and audit log. Real data: `data/app.db`. Demo: `data/demo.db`, or `data/demo-PORT.db` |
| `src/search.js`, `src/meaning.js`, `src/match.js` | Search by meaning, the model, the word search it falls back to |
| `src/official/drafts.json`, `src/official.js` | 40 official routes and 19 offices: every line with link, quote and date read. `leftOut` lists what could not be confirmed |
| `src/links.js` | Monthly check that each quote is still on its page |
| `src/steps.js`, `src/places.js` | Step marks and the clock order; emirates and their areas |
| `public/clean.js` | Private-detail cleaner, used by browser and server |
| `src/official/moves.json`, `src/play.js` | The 72 drafted messages with their quotes; their review, publishing, shared results and numbers |
| `public/game.js` | "Their move. Your move." |
| `public/store.js`, `start-case.js`, `case.js`, `case-parts.js` | My case, on the device only. `case.js` also runs methods without a game |
| `public/send-result.js` | The only file that can send a finished game |
| `public/paste.js`, `reader.js` | Reads a photo, screenshot or PDF in the browser |
| `public/sw.js` | Offline use, and things shared from other apps |
| `src/safety.js`, `src/publish.js` | Name and insult checks; the only publishing path |
| `src/rank.js`, `src/versions.js`, `src/freshness.js`, `src/alerts.js` | Ranking, version suggestions, "may have stopped working", early warnings |
| `tests/search/` | Two frozen search tests with checksums. Never edit them |

## Limits, unpublish, hosting
- `src/limits.js`: per computer, 10 sends, 30 taps and 900 searches an hour, 3 a day for the same item. In memory only.
- Unpublish sets `hidden`; publishing or "Show again" clears it.
- `SITE_ORIGIN` (https address) allows the hosted name, adds Secure cookies and trusts the proxy's `X-Forwarded-For`.
- A version is suggested when 5 approved results share a difference. "Stale": no success and no publish for 90 days. "Dropped": the last 6 results are at least 30 points worse than the older ones.
- A warning needs 5 browsers in 7 days, on 2 or more days, 3 times the usual week, under 1% chance, and admin approval.

## Third-party parts, all free and served from this site
| Part | Licence |
|---|---|
| multilingual-e5-small (Xenova copy, fixed revision, about 135 MB) | MIT |
| onnxruntime-node; @tesseract.js-data eng and ara | MIT |
| @huggingface/tokenizers, tesseract.js, pdfjs-dist | Apache-2.0 |
| IBM Plex Sans and Plex Sans Arabic | OFL, in `public/fonts/` |
