# What Worked

**Their move. Your move.**

A wrong charge, a missing order, a refused refund. Anyone can look up the steps. What Worked plays the case with you: it gives you a message to send, you tap what they answered, and it gives you the next message, until the problem is solved. Made for the UAE.

> **Status: not live yet.** The messages are drafts. They still need approval, and the Arabic still needs a check by a native speaker. There are no real results yet. Nothing here is legal advice.

## How it works
1. **What happened?** Add a photo of the bill or message, or paste the text. Private details are removed on your device, and you check the text before anything is sent.
2. **Your move.** Copy the message and send it. Messages are drafted in English and Arabic.
3. **Their move.** Tap what they said: "please wait", "store credit", "it is our policy", no reply, and so on. The next message opens at once.
4. **Still stuck?** The official complaint is ready.

It starts with six problems: a mobile service you did not order, an online order that never came, a faulty item a shop will not refund (Abu Dhabi and Dubai), a price higher than the one shown, and a subscription that keeps charging.

## Rules it keeps
- **Your case stays on your device.** There are no accounts. While you play, nothing is sent.
- **Sharing a result is your choice.** Only five facts are sent: the problem, the replies tapped, the messages used, the result and the number of days. The server adds the month.
- **No claim about your rights without an official page and quote.** Without one, the message only asks politely.
- **No invented numbers.** "Worked for N of M" appears only after 5 approved results.
- **No company, shop or person is named.** Everything public is reviewed first.

## Run it
You need [Node.js](https://nodejs.org) 24. In PowerShell:

```powershell
git clone https://github.com/SyneHollow/what-worked.git
cd what-worked
npm install --ignore-scripts
node scripts/get-model.js
node scripts/demo.js
```

Open http://127.0.0.1:3103. The demo has its own database and shows the unapproved drafts. `get-model.js` downloads the search model (about 135 MB). Without it, search uses shared words only.

For the real site, which starts with nothing public:

```powershell
node scripts/add-official-drafts.js
node scripts/set-admin-password.js
node server.js
```

Then review the drafts at http://127.0.0.1:3103/admin.

## Tests
```powershell
npm test
```
They open no port and use a fake search model.

## Built with
Node's own web server, SQLite and test runner, with plain HTML, CSS and JavaScript. No cloud service and no API keys. Search by meaning and photo reading run on the server and in the browser.

More detail: [how it is built](docs/CONTEXT.md), [what is tested and what is not](docs/STATUS.md), [known traps](docs/GOTCHAS.md).

## Licence
None has been chosen for this code yet. The fonts and libraries keep their own licences, listed in [docs/CONTEXT.md](docs/CONTEXT.md).
