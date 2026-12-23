# Status

## Newest: "Their move. Your move." (2026-12-23)
Stage 1 (front door and game) and Stage 2 (results) are built. Nothing is public: the six routes and their 72 messages wait for approval.

| Check | Result |
|---|---|
| Automated tests | 138 of 138 pass. The new ones were seen failing first |
| All six problems, start to finish, every reply button, English and Arabic | 132 taps, each opened its own answer. No page errors |
| Requests recorded while playing | None between "Start my case" and the end. After "Yes, send this": only the five facts |
| Official quotes behind the messages | 16 of 16 on the live pages |
| Paste to game, late reply, undo, calendar link, old cases | Work |
| 360 px | No sideways scrolling, no small buttons. Also flipped right to left |
| Keyboard only | Whole game works, every stop has a visible ring |
| Reduced motion | 0 animations. Otherwise the finish is over after 1.25 seconds |
| axe-core, 11 screens, light and dark | No faults. Up to two spots a screen where it could not judge contrast by itself |
| Frozen search test 2, after three currency words were ignored | 98% found, 100% of unrelated texts refused. No change |
| Everyday sentences against only the six problems | 10 of 12 found. The rest get a link to the full list |
| Lighthouse, phone (home, a problem, start, search, My cases) and desktop (home, a problem, My cases) | 100 in every category. My cases was measured empty |
| Game with the server switched off in the middle of a case | Works in Chrome to the finish. Sending the result says there is no connection and can be tried again |
| Real phones, browsers other than Chrome | Not tested |
| Arabic messages | Drafted by AI. Not checked by a native speaker |

Backup made before the real review list was changed: `data/app-backup-2026-12-23-before-moves.db`.

## Before that: movement (2026-12-23)
Opening sequence, depth with the mouse or scroll, lift and press, results one by one, titles that travel to the next page, evidence that fills in, smooth folding, drawn ticks.

| Check | Result |
|---|---|
| Automated tests | 114 of 114 pass |
| Page-to-page transitions, 70 clicks, also slowed down | 70 ran. Before the fix about half did |
| Smoothness, processor slowed 4 times | Mouse and folding: no dropped frames. Phone scrolling: 0 to 2 short hitches of 50 to 100 ms per run |
| Cost of reliable page transitions | Pages appear about 0.1 s later on a phone slowed 4 times, with no stutter after they appear |
| Reduced motion | 0 animations |
| Lighthouse, phone (home, problems, problem, start, case) and desktop (home, problem, case) | 100 in every category |
| Page transitions in Firefox and Safari, real phones | Not tested |

## Earlier: simpler, more colourful glass design (2026-12-23)
One centred box on the home page, a small menu instead of the bottom tabs, and steps, checklist and timeline that open with a tap.
Search, privacy, review and publishing rules were not touched.

| Check | Result |
|---|---|
| Automated tests | 113 of 113 pass |
| 360, 768 and 1280 px, light and dark, two rounds of changes | No sideways scrolling, no small buttons |
| Contrast on the glass, worst case | Text 5.6 to 1 (4.5 needed). Result dots 3.6 to 1 (3 needed) |
| axe-core, the accessibility engine inside Lighthouse, 10 screens, light and dark | One fault, in the demo banner. Fixed |
| Page movement while loading | 0 on all 10 screens |
| Keyboard only, from the home page to a sent message; the record as PDF | Works |
| Offline use and sharing on the new design | Not run again. That code did not change |

The Lighthouse, screenshot and keyboard rows below are from the design before this one.

## Built on 2026-12-23: the site that solves the problem with you

111 automated tests passed at that point. They use a fake model and open no port.

| Check | Needed | Result |
|---|---|---|
| Frozen search test 1, right problem shown | 85% | 100% (60 of 60) |
| Frozen search test 1, unrelated shows nothing | 90% | **85% (17 of 20). Failed.** Shayaan agreed to raise the bar and check with a new set |
| Frozen search test 2, right problem shown | 85% | 97% on its first run, 98% (59 of 60) after a later change to number and long-text handling. Words only: 72% |
| Frozen search test 2, unrelated shows nothing | 90% | 100% (20 of 20) |
| Quotes found on the official pages | all | 379 of 379, on 2026-12-23 |
| Private details in what the server received, full made-up cases | none | None in 198 recorded requests, and an automated test |
| Made-up case: bill photo to second message after the deadline | works | Works, with the record saved as PDF |
| PDF bill, shared screenshot, calendar file, case with the server stopped | works | Works in Chrome |
| Lighthouse on a phone: home, a problem, photo page, My cases, Who helps | 95 | 100 in performance, accessibility, best practices and SEO |
| Lighthouse on a desktop: home, a problem, My cases | 95 | 100 in the same four |
| 360, 768 and 1280 px, light and dark, two rounds of changes | no faults | No sideways scrolling, no small buttons |
| Keyboard only: search, open, start a case, record it as sent | works | Works. A missing ring in the date box was found and fixed |

The browser checks ran on port 3104. After Shayaan asked for that port to be stopped, the last style and wording fixes were
checked in a hidden browser with no server. Lighthouse was not run again after the final wording fix.

### Official routes: drafted, waiting, not public
40 problems and 19 offices are in the real review list (`data/app.db`). Approve the offices first.
Left out, because no official page confirmed them:
- Road tolls, parking fines, traffic fines (Abu Dhabi and Dubai Police), taxi overcharging, DEWA bills.
- The time limit for labour claims: official pages disagree.
- Whether the aviation authority takes individual complaints, and the Dubai private school complaint form.
Thin, so read these with care:
- Gym: only the general consumer route. Some Dubai contacts rest on a 2022 article. The Abu Dhabi shop guide quotes the 2006 law.
- The Abu Dhabi 0% rent increase rule is temporary. More notes are under `leftOut` in `src/official/drafts.json`.

### Not checked
- A real phone, real bills, and any browser other than Chrome. The photo tests used made-up bills.
- Sharing from a real app on a phone. It was tested by sending the same form inside Chrome.
- Screens in Arabic. Pages were only flipped right to left to look for overflow.
- The search tests were written by an AI agent that had not seen the pages, not by real visitors.

## Earlier stages

| Proof | State |
|---|---|
| Ranking with marked test data | Pass |
| 20 sample messages lose all private details | Pass. Same author wrote the cleaner and the samples |
| Company name cannot reach a public page without a warning | Pass |
| Permissions, deletion after review, audit log without content | Pass |
| Versions and "may have stopped working" | Pass |
| Early warning false alarms (`scripts/alert-simulation.js`) | Quiet cases 0.0 to 0.5% of weeks. Clear rises 97 to 98%. A rise from 3 to 9 a week: 43% |

### Run it
```powershell
cd D:\Builds\manaa
npm install --ignore-scripts
node scripts/get-model.js
node scripts/demo.js
```
With made-up pages and numbers too, all named TEST:
```powershell
cd D:\Builds\manaa
node scripts/demo.js tests
```
```powershell
cd D:\Builds\manaa
node scripts/set-admin-password.js
node server.js
```
```powershell
cd D:\Builds\manaa
node --test "tests/*.test.js"
node scripts/search-check.js
node scripts/check-links.js
```
The demo and the real site both use port 3103, so run one at a time. `scripts/add-official-drafts.js` was already run; running it again adds nothing twice.

## Hosting (Shayaan's part)
- Node 24, one server, with a folder that survives restarts for `data/`. Back that folder up.
- An HTTPS reverse proxy on the same machine forwards to 127.0.0.1:3103, keeps the Host header and sets `X-Forwarded-For`.
- Set the environment variable `SITE_ORIGIN` to the public https address before `node server.js`.
- Set the admin password on that machine with `node scripts/set-admin-password.js`.
- The house rules forbid paid services and cloud databases without approval, so check the host against them.

## Pending
| What | Who |
|---|---|
| Approve the offices the six problems use, the six routes, and their messages | Shayaan |
| Have a native speaker check the Arabic, then tick it message by message | Shayaan |
| Approve the other 34 routes, later | Shayaan |
| Set the admin password; add company names under Blocked names (the list starts empty) | Shayaan |
| Try it on a real phone with a real bill (needs https hosting) | Shayaan |
| Host it. The code is public at https://github.com/SyneHollow/what-worked, without `CLAUDE.md` | Shayaan |
| Choose a licence for the code, if others may reuse it | Shayaan |

## Ideas, not approved
- Arabic translation (Shayaan said to skip it for now).
- Keep the repeat limits across a server restart.
- Look for an official rule on cancelling subscriptions, to replace the polite gym messages.
- Answers for the other 34 problems.
