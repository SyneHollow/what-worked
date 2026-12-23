import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import t from '../text/en.js';
import { html } from '../views.js';
import { publish, review, contentHash, visible, sourcesOf, KINDS } from '../publish.js';
import { EMIRATES, tidyEmirates } from '../places.js';
import { methodName } from '../steps.js';
import { sha256, randomToken } from '../db.js';
import { suggestions, moveToVersion, toLabel } from '../versions.js';
import { RULES } from '../alerts.js';
import { methodBody } from './public.js';
import { hasMoves, movesOf, movesHash, reviewMoves, publishMoves, withdrawMoves } from '../play.js';

const SESSION_HOURS = 12;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function checkPassword(password, stored) {
  const [salt, key] = stored.split(':');
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(key, 'hex'));
}

export function adminSession(ctx) {
  const token = ctx.cookies.admin;
  if (!token) return null;
  return ctx.db.get('SELECT token_hash, csrf FROM admin_sessions WHERE token_hash = ? AND expires_at > ?', sha256(token), ctx.db.stamp()) ?? null;
}

function loginPage(ctx, message = null, status = 200) {
  return ctx.page(t.admin.loginTitle, html`
    <h1>${t.admin.loginTitle}</h1>
    ${!ctx.db.meta('admin_password') && html`<p class="notice">${t.admin.noPassword}</p>`}
    ${message && html`<p class="error" role="alert">${message}</p>`}
    <form class="card" method="post" action="/admin/login">
      <label for="password">${t.admin.password}</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <p><button class="wide">${t.admin.login}</button></p>
    </form>`, { status });
}

function login(ctx) {
  const now = ctx.db.now().getTime();
  const state = ctx.state.logins.get(ctx.client) ?? { failures: 0, until: 0 };
  ctx.state.logins.set(ctx.client, state);
  if (state.until > now) return loginPage(ctx, t.admin.wait, 429);
  const stored = ctx.db.meta('admin_password');
  const password = ctx.form.get('password') ?? '';
  if (!stored || password.length > 200 || !checkPassword(password, stored)) {
    state.failures += 1;
    ctx.db.audit('visitor', 'admin.login_failed');
    if (state.failures >= MAX_FAILURES) Object.assign(state, { failures: 0, until: now + LOCK_MS });
    return loginPage(ctx, t.admin.wrong, 401);
  }
  state.failures = 0;
  const token = randomToken();
  const expires = new Date(now + SESSION_HOURS * 3600000).toISOString();
  ctx.db.run('DELETE FROM admin_sessions WHERE expires_at <= ?', ctx.db.stamp());
  ctx.db.run('INSERT INTO admin_sessions (token_hash, csrf, expires_at) VALUES (?,?,?)', sha256(token), randomToken(), expires);
  ctx.db.audit('admin', 'admin.login');
  return ctx.redirect('/admin', { 'set-cookie': `admin=${token}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${ctx.secure}` });
}

const hidden = (ctx) => html`<input type="hidden" name="csrf" value="${ctx.admin.csrf}">`;
const adminPage = (ctx, title, body, status = 200) => ctx.page(title, body, { admin: ctx.admin, status, due: false });

function reviewList(ctx) {
  // An official draft shows once, with its problem and its sources side by side.
  const officials = ctx.db.all(`SELECT m.*, p.title, p.emirates AS area, p.service FROM methods m JOIN problems p ON p.id = m.problem_id
    WHERE m.status = 'pending' AND m.official = 1 ORDER BY p.service, m.id`);
  // The launch: problems whose messages are drafted. Every other official draft waits under "Later".
  const launch = ctx.db.all(`SELECT p.*, (SELECT m.id FROM methods m WHERE m.problem_id = p.id AND m.official = 1 AND m.status = 'pending') AS route,
    (SELECT COUNT(*) FROM moves v WHERE v.problem_id = p.id AND v.status = 'pending') AS waiting
    FROM problems p WHERE p.id IN (SELECT problem_id FROM moves) ORDER BY p.id`).filter((p) => p.route || p.waiting);
  const later = officials.filter((m) => !hasMoves(ctx.db, m.problem_id));
  const plays = ctx.db.all("SELECT y.*, p.title FROM plays y JOIN problems p ON p.id = y.problem_id WHERE y.status = 'pending' ORDER BY y.id");
  const offices = ctx.db.all('SELECT * FROM offices ORDER BY status DESC, id');
  const waitingOffices = offices.filter((o) => o.status === 'pending');
  const links = ctx.db.all("SELECT * FROM sources WHERE state <> 'ok' ORDER BY state, id");
  const problems = ctx.db.all(`SELECT * FROM problems WHERE status = 'pending'
    AND id NOT IN (SELECT problem_id FROM methods WHERE official = 1 AND status = 'pending') ORDER BY id`);
  const methods = ctx.db.all(`SELECT m.*, p.title, p.status AS problem_status FROM methods m
    JOIN problems p ON p.id = m.problem_id WHERE m.status = 'pending' AND m.official = 0 ORDER BY m.id`);
  const results = ctx.db.all(`SELECT r.*, p.title FROM results r JOIN attempts a ON a.id = r.attempt_id
    JOIN methods m ON m.id = a.method_id JOIN problems p ON p.id = m.problem_id WHERE r.status = 'pending' ORDER BY r.id`);
  const published = ctx.db.all("SELECT * FROM problems WHERE status = 'approved' ORDER BY id DESC");
  const splits = splitSuggestions(ctx.db);
  const alerts = ctx.db.all(`SELECT a.*, p.title FROM alerts a JOIN problems p ON p.id = a.problem_id
    WHERE (a.status = 'pending' AND a.created_at > ?) OR (a.status = 'live' AND a.decided_at > ?) ORDER BY a.id`,
    daysAgo(ctx, RULES.windowDays), daysAgo(ctx, RULES.showDays));
  const flag = (kind, row) => html`${row.hidden ? html`<span class="tag">${t.admin.unpublished}</span>` : ''}${!visible(ctx.db, kind, row) && html`<span class="error">${t.admin.hidden}</span>`}`;

  return adminPage(ctx, t.admin.reviewTitle, html`
    <h1>${t.admin.reviewTitle}</h1>
    <div class="actions"><a class="button" href="/admin/edit/problem/new">${t.admin.addProblem}</a> <a class="button secondary" href="/admin/edit/office/new">${t.admin.addOffice}</a></div>
    ${!launch.length && !plays.length && !officials.length && !waitingOffices.length && !links.length && !problems.length && !methods.length && !results.length && !splits.length && !alerts.length && html`<p>${t.admin.nothingWaiting}</p>`}

    ${alerts.length > 0 && html`<h2>${t.admin.alerts}</h2>${alerts.map((a) => html`<section class="card">
      <h3 dir="auto"><a href="/p/${a.problem_id}">${a.title}</a></h3>
      <p>${t.admin.alertNumbers(a.recent, Math.round(a.usual * 10) / 10)}</p>
      <p class="small">${a.status === 'live' ? t.admin.alertLive : t.admin.alertHelp}</p>
      <form method="post" action="/admin/alert/${a.id}">${hidden(ctx)}
        ${a.status === 'pending' && html`<button name="decision" value="approve">${t.admin.sendAlert}</button>`}
        <button name="decision" value="dismiss" class="secondary">${a.status === 'live' ? t.admin.withdraw : t.admin.falseAlarm}</button>
      </form>
    </section>`)}`}

    ${links.length > 0 && html`<h2>${t.admin.links} (${links.length})</h2><p class="small">${t.admin.linksHelp}</p>${links.map((l) => html`<section class="card">
      <p><strong>${t.admin.linkState[l.state]}</strong>: <a href="${l.url}" rel="noopener noreferrer" target="_blank">${l.url}</a></p>
      <blockquote dir="auto">${l.quote}</blockquote>
      <p>${l.kind === 'move' ? html`<a href="/admin/moves/${ctx.db.get('SELECT problem_id FROM moves WHERE id = ?', l.item_id)?.problem_id}">${t.admin.messages}</a>`
        : html`<a href="/admin/edit/${l.kind}/${l.item_id}">${l.kind === 'method' ? t.admin.editMethod : t.admin.editOffice} ${l.item_id}</a>`}</p>
      <form method="post" action="/admin/source/${l.id}">${hidden(ctx)}<button class="secondary">${t.admin.linkOk}</button></form>
    </section>`)}`}

    ${waitingOffices.length > 0 && html`<h2>${t.admin.offices} (${waitingOffices.length})</h2><p class="small">${t.admin.officesHelp}</p><ul class="rows">${waitingOffices.map((o) => html`
      <li><a href="/admin/edit/office/${o.id}"><span class="title">${o.name}</span></a></li>`)}</ul>`}

    ${launch.length > 0 && html`<h2>${t.admin.launch} (${launch.length})</h2><p class="small">${t.admin.launchHelp}</p><ul class="rows">${launch.map((p) => html`
      <li class="pairs"><span class="title">${p.title}</span><span class="meta">${p.route
        ? html`<a href="/admin/official/${p.route}">${t.admin.checkRoute}</a>` : html`<span>${t.admin.routeDone}</span>`}${p.waiting
        ? html`<a href="/admin/moves/${p.id}">${t.admin.checkMessages}</a>` : html`<span>${t.admin.messagesDone}</span>`}</span></li>`)}</ul>`}

    ${plays.length > 0 && html`<h2>${t.admin.plays} (${plays.length})</h2><p class="small">${t.admin.playsHelp}</p>${plays.map((y) => html`<section class="card">
      <h3>${y.title}</h3>
      ${playLine(y)}
      <p>${t.admin.outcome}: <strong>${t.attempt[y.result]}</strong>. ${t.admin.daysTaken}: <strong>${y.days}</strong></p>
      <form method="post" action="/admin/play/${y.id}">${hidden(ctx)}
        <button name="decision" value="approve">${t.admin.approve}</button>
        <button name="decision" value="reject" class="danger">${t.admin.reject}</button>
      </form>
    </section>`)}`}

    ${later.length > 0 && html`<details class="group"><summary><span class="title">${t.admin.later}</span><span class="meta">${later.length}</span></summary><p class="small">${t.admin.officialsHelp}</p><ul class="rows">${later.map((m) => html`
      <li><a href="/admin/official/${m.id}"><span class="title">${m.title}</span><span class="meta"><span class="badge">${areaNames(m.area)}</span>${t.services[m.service]}</span></a></li>`)}</ul></details>`}

    ${problems.length > 0 && html`<h2>${t.admin.problems}</h2><ul class="rows">${problems.map((p) => html`
      <li><a href="/admin/edit/problem/${p.id}" dir="auto">${p.title}</a></li>`)}</ul>`}

    ${methods.length > 0 && html`<h2>${t.admin.methods}</h2><ul class="rows">${methods.map((m) => html`
      <li><a href="/admin/edit/method/${m.id}"><span dir="auto">${m.title}</span>
      ${m.problem_status !== 'approved' && html`<span class="tag">${t.admin.approveProblemFirst}</span>`}</a></li>`)}</ul>`}

    ${results.length > 0 && html`<h2>${t.admin.results}</h2>${results.map((r) => html`<section class="card">
      <h3 dir="auto">${r.title}</h3>
      <dl>
        <dt>${t.admin.outcome}</dt><dd>${t.attempt[r.outcome]}</dd>
        ${r.step && html`<dt>${t.admin.stepSolved}</dt><dd>${r.step}</dd>`}${r.money && html`<dt>${t.admin.moneyBack}</dt><dd>${t.attempt.ranges[r.money]}</dd>`}<dt>${t.admin.daysTaken}</dt><dd>${r.days ?? t.admin.noneGiven}</dd>
        <dt>${t.admin.difference}</dt><dd dir="auto">${r.different || t.admin.noneGiven}</dd>
      </dl>
      <form method="post" action="/admin/result/${r.id}">${hidden(ctx)}
        <button name="decision" value="approve">${t.admin.approve}</button>
        <button name="decision" value="reject" class="danger">${t.admin.reject}</button>
      </form>
    </section>`)}`}

    ${splits.length > 0 && html`<h2>${t.admin.splits}</h2>${splits.map((s) => html`<section class="card">
      <h3 dir="auto">${s.method.title}</h3>
      <p>${t.admin.splitFound(s.count, toLabel(s.phrase))}</p>
      <p><a class="button" href="/admin/edit/method/new?problem=${s.method.problem_id}&parent=${s.method.id}&phrase=${encodeURIComponent(s.phrase)}">${t.admin.makeVersion}</a></p>
      <form method="post" action="/admin/split/dismiss">${hidden(ctx)}
        <input type="hidden" name="method" value="${s.method.id}"><input type="hidden" name="phrase" value="${s.phrase}">
        <button class="secondary">${t.admin.dismiss}</button></form>
    </section>`)}`}

    ${published.length > 0 && html`<h2>${t.admin.published}</h2>${published.map((p) => html`<section class="card">
      <h3><a href="/admin/edit/problem/${p.id}" dir="auto">${p.title}</a></h3>
      ${flag('problem', p)}
      <ul>${ctx.db.all("SELECT * FROM methods WHERE problem_id = ? AND status = 'approved' ORDER BY id", p.id).map((m) => html`
        <li><a href="/admin/edit/method/${m.id}">${methodName(m)} ${m.label}</a> ${m.official === 1 && html`<span class="badge">${t.problem.official}</span>`} ${flag('method', m)}</li>`)}</ul>
      <p><a href="/admin/edit/method/new?problem=${p.id}">${t.admin.addMethod}</a>${hasMoves(ctx.db, p.id) && html` · <a href="/admin/moves/${p.id}">${t.admin.messages}</a>`}</p>
    </section>`)}`}

    ${offices.length > waitingOffices.length && html`<h2>${t.admin.offices}</h2><ul class="rows">${offices.filter((o) => o.status === 'approved').map((o) => html`
      <li><a href="/admin/edit/office/${o.id}"><span class="title">${o.name}</span></a>${flag('office', o)}</li>`)}</ul>`}`);
}

const areaNames = (emirates) => (emirates === 'all' ? t.emirates.all : emirates.split(',').map((e) => t.emirates[e]).join(', '));

const daysAgo = (ctx, days) => new Date(ctx.db.now().getTime() - days * 86400000).toISOString();

function decideAlert(ctx, id) {
  const decision = ctx.form.get('decision');
  if (decision !== 'approve' && decision !== 'dismiss') return ctx.notFound();
  const done = ctx.db.run(decision === 'approve'
    ? "UPDATE alerts SET status = 'live', decided_at = ? WHERE id = ? AND status = 'pending'"
    : "UPDATE alerts SET status = 'dismissed', decided_at = ? WHERE id = ? AND status IN ('pending','live')", ctx.db.stamp(), id).changes;
  if (!done) return ctx.notFound();
  ctx.db.audit('admin', `alert.${decision}`, `alert ${id}`);
  return ctx.redirect('/admin');
}

// Differences that repeat on a general method and have no version yet.
function splitSuggestions(db) {
  const general = db.all(`SELECT m.id, m.problem_id, p.title FROM methods m JOIN problems p ON p.id = m.problem_id
    WHERE m.status = 'approved' AND m.hidden = 0 AND m.parent_id IS NULL ORDER BY m.id`);
  return general.flatMap((method) => {
    const notes = db.all(`SELECT r.id, r.different FROM results r JOIN attempts a ON a.id = r.attempt_id
      WHERE a.method_id = ? AND r.status = 'approved' AND r.different <> ''`, method.id);
    const taken = [
      ...db.all('SELECT label FROM methods WHERE parent_id = ?', method.id).map((r) => r.label),
      ...db.all('SELECT phrase FROM dismissed_splits WHERE method_id = ?', method.id).map((r) => r.phrase),
    ];
    return suggestions(notes, taken).map((s) => ({ ...s, method }));
  });
}

function dismissSplit(ctx) {
  const method = Number(ctx.form.get('method'));
  const phrase = ctx.form.get('phrase') ?? '';
  if (!phrase || !ctx.db.get('SELECT 1 FROM methods WHERE id = ?', method || 0)) return ctx.notFound();
  ctx.db.run('INSERT OR IGNORE INTO dismissed_splits (method_id, phrase) VALUES (?,?)', method, phrase);
  ctx.db.audit('admin', 'version.dismiss', `method ${method}`);
  return ctx.redirect('/admin');
}

// The words on the official page beside the line drafted from them.
function quotes(db, kind, id) {
  const sources = sourcesOf(db, kind, id);
  return sources.length > 0 && html`<h2>${t.problem.sources}</h2><ul class="compare">${sources.map((s) => html`<li>
    <p class="small">${t.admin.draftLine}</p><p>${s.about}</p>
    <p class="small">${t.admin.quoteLine}</p><blockquote dir="auto">${s.quote}</blockquote>
    <p><a href="${s.url}" rel="noopener noreferrer" target="_blank">${new URL(s.url).hostname}</a> <span class="tag">${t.problem.readOn(s.read_on)}</span>${s.state !== 'ok' && html` <strong>${t.admin.linkState[s.state]}</strong>`}</p></li>`)}</ul>`;
}

// An official draft: the problem and its route on one screen, published together or not at all.
function official(ctx, id) {
  const method = ctx.db.get('SELECT * FROM methods WHERE id = ? AND official = 1', id);
  const problem = method && ctx.db.get('SELECT * FROM problems WHERE id = ?', method.problem_id);
  if (!problem) return ctx.notFound();
  const office = ctx.db.get('SELECT * FROM offices WHERE key = ?', method.office);
  const parts = [['problem', problem], ['method', method]].map(([kind, row]) => ({ kind, row, check: review(ctx.db, kind, row), seal: contentHash(kind, row) }));
  let outcome = null;

  if (ctx.method === 'POST') {
    const done = ctx.db.together(() => {
      for (const { kind, row } of parts) {
        const acks = ctx.form.getAll('ack').filter((a) => a.startsWith(`${kind}:`)).map((a) => a.slice(kind.length + 1));
        const result = publish(ctx.db, { kind, id: row.id, problemId: problem.id, values: row, seenHash: ctx.form.get(`seen_${kind}`), acks, confirmed: ctx.form.get('confirmed') === 'yes' });
        if (!result.ok) { outcome = result.reason; return false; }
      }
      return true;
    });
    if (done) return ctx.redirect('/admin');
  }

  const messages = { changed: t.admin.changed, tickAll: t.admin.tickAll, missing: t.errors.missing };
  return adminPage(ctx, t.admin.officialTitle, html`
    <h1>${t.admin.officialTitle}</h1>
    ${office?.status === 'pending' && html`<p class="notice">${t.admin.officialNeeds} <a href="/admin/edit/office/${office.id}">${office.name}</a></p>`}
    ${outcome && messages[outcome] && html`<p class="notice" role="status">${messages[outcome]}</p>`}
    <section class="method"><p class="facts">${t.services[problem.service]}<span class="badge">${areaNames(problem.emirates)}</span></p>
      <h2>${problem.title}</h2><p class="pre">${problem.recognise}</p>
      <h3>${methodName(method)}</h3><p><span class="badge">${t.problem.official}</span> <span class="badge">${areaNames(method.emirates)}</span></p>
      ${methodBody(method)}</section>
    ${quotes(ctx.db, 'method', method.id)}
    <p>${t.admin.editFirst}</p>
    <p><a href="/admin/edit/problem/${problem.id}">${t.admin.editProblem}</a> · <a href="/admin/edit/method/${method.id}">${t.admin.editMethod}</a></p>
    <form method="post" action="/admin/official/${method.id}">${hidden(ctx)}
      ${parts.map(({ kind, seal }) => html`<input type="hidden" name="seen_${kind}" value="${seal}">`)}
      ${parts.some((p) => p.check.blocked.length) && html`<div class="error"><p>${t.admin.blockedTitle}</p><ul>${parts.flatMap((p) => p.check.blocked).map((b) => html`<li><strong>${b.word}</strong> (${t.admin.reasons[b.reason]})</li>`)}</ul></div>`}
      ${parts.some((p) => p.check.warnings.length) && html`<fieldset class="warning"><legend>${t.admin.warningTitle}</legend>${parts.flatMap((p) => p.check.warnings.map((w) => html`
        <label class="choice"><input type="checkbox" name="ack" value="${p.kind}:${w.key}"> <span><strong>${w.word}</strong> (${t.admin.reasons[w.reason]})</span></label>`))}</fieldset>`}
      <label class="choice"><input type="checkbox" name="confirmed" value="yes"> <span>${t.admin.confirm}</span></label>
      <p><button class="wide">${t.admin.publish}</button></p>
    </form>
    <form class="card" method="post" action="/admin/reject/problem/${problem.id}">${hidden(ctx)}
      <label class="choice"><input type="checkbox" required> <span>${t.admin.sureDelete}</span></label>
      <button class="danger">${t.admin.reject}</button></form>`, outcome ? 400 : 200);
}

const playLine = (play) => {
  const replies = play.replies.split(',').filter(Boolean);
  return html`<ol class="ticks">${play.answers.split(',').map((a, i) => html`<li>${t.moves.sent[a]}${replies[i] && html` → <strong>${t.moves.replies[replies[i]]}</strong>`}</li>`)}</ol>`;
};

// All the messages of one problem on one screen, each beside its official words. Published together or not at all.
function messages(ctx, problemId) {
  const problem = ctx.db.get('SELECT * FROM problems WHERE id = ?', problemId);
  const stored = movesOf(ctx.db, problemId);
  if (!problem || !stored.length) return ctx.notFound();
  const action = ctx.form.get('action');
  let moves = stored;
  let outcome = null;
  if (ctx.method === 'POST') {
    if (action === 'withdraw') { withdrawMoves(ctx.db, problemId); return ctx.redirect(`/admin/moves/${problemId}`); }
    moves = stored.map((m) => ({ ...m, en: (ctx.form.get(`en_${m.move}`) ?? '').trim(), ar: (ctx.form.get(`ar_${m.move}`) ?? '').trim(), ar_checked: ctx.form.get(`checked_${m.move}`) === 'yes' }));
    if (action === 'publish') {
      const done = publishMoves(ctx.db, problemId, moves, { seenHash: ctx.form.get('seen'), acks: ctx.form.getAll('ack'), confirmed: ctx.form.get('confirmed') === 'yes' });
      if (done.ok) return ctx.redirect('/admin');
      outcome = done.reason;
    }
  }
  const check = reviewMoves(ctx.db, problemId, moves);
  const reasons = { changed: t.admin.changed, tickAll: t.admin.tickAll, missing: t.errors.missing };
  const of = (field) => `${t.moves.sent[field.slice(3)]} (${field.startsWith('ar') ? 'العربية' : 'English'})`;
  const live = stored.every((m) => m.status === 'approved');
  const W = t.case.writeAr;
  return adminPage(ctx, t.admin.messages, html`
    <h1>${t.admin.messages}</h1>
    <p class="center">${problem.title} <span class="badge">${live ? t.admin.messagesDone : t.admin.waitingApproval}</span></p>
    <p>${t.admin.messagesHelp}</p>
    ${outcome && reasons[outcome] && html`<p class="notice" role="status">${reasons[outcome]}</p>`}
    <details class="part"><summary><span class="title">${t.admin.aroundArabic}</span></summary>
      <p class="pre" lang="ar" dir="rtl">${[W.hello, W.account('…'), W.amount('…'), W.reply('…'), W.wrote('…'), W.again('…'), W.help, W.thanks].join('\n')}</p></details>
    <form method="post" action="/admin/moves/${problemId}">${hidden(ctx)}
      <input type="hidden" name="seen" value="${movesHash(moves)}">
      ${moves.map((m) => html`<section class="card">
        <h2>${t.moves.sent[m.move]}</h2>
        <label for="en_${m.move}">English</label><textarea id="en_${m.move}" name="en_${m.move}" rows="5" lang="en" dir="ltr">${m.en}</textarea>
        <label for="ar_${m.move}">العربية</label><textarea id="ar_${m.move}" name="ar_${m.move}" rows="5" lang="ar" dir="rtl">${m.ar}</textarea>
        <label class="choice"><input type="checkbox" name="checked_${m.move}" value="yes" ${m.ar_checked ? 'checked' : ''}> <span>${t.admin.arabicChecked}</span></label>
        ${m.sources.length ? m.sources.map((s) => html`<p class="small">${t.admin.quoteLine}</p><blockquote>${s.quote}</blockquote>
          <p><a href="${s.url}" rel="noopener noreferrer" target="_blank">${new URL(s.url).hostname}</a> <span class="tag">${t.problem.readOn(s.read_on)}</span>${s.state !== 'ok' && html` <strong>${t.admin.linkState[s.state]}</strong>`}</p>`)
          : html`<p class="small">${t.admin.noClaim}</p>`}
      </section>`)}
      ${check.unsourced.length > 0 && html`<div class="error"><p>${t.admin.claimNoQuote}</p><ul>${check.unsourced.map((key) => html`<li>${t.moves.sent[key]}</li>`)}</ul></div>`}
      ${check.blocked.length > 0 && html`<div class="error"><p>${t.admin.blockedTitle}</p><ul>${check.blocked.map((b) => html`<li>${of(b.field)}: <strong dir="auto">${b.word}</strong> (${t.admin.reasons[b.reason]})</li>`)}</ul></div>`}
      ${check.warnings.length > 0 && html`<fieldset class="warning"><legend>${t.admin.warningTitle}</legend>${check.warnings.map((w) => html`
        <label class="choice"><input type="checkbox" name="ack" value="${w.key}"> <span>${of(w.field)}: <strong dir="auto">${w.word}</strong> (${t.admin.reasons[w.reason]})</span></label>`)}</fieldset>`}
      <label class="choice"><input type="checkbox" name="confirmed" value="yes"> <span>${t.admin.confirmMessages}</span></label>
      <p><button name="action" value="publish">${t.admin.publish}</button> <button name="action" value="check" class="secondary">${t.admin.check}</button></p>
    </form>
    ${live && html`<form class="card" method="post" action="/admin/moves/${problemId}">${hidden(ctx)}<p class="small">${t.admin.withdrawHelp}</p>
      <button class="secondary" name="action" value="withdraw">${t.admin.unpublish}</button></form>`}`, outcome ? 400 : 200);
}

function decidePlay(ctx, id) {
  const decision = ctx.form.get('decision');
  if (decision !== 'approve' && decision !== 'reject') return ctx.notFound();
  const done = ctx.db.run(decision === 'approve' ? "UPDATE plays SET status = 'approved' WHERE id = ? AND status = 'pending'" : "DELETE FROM plays WHERE id = ? AND status = 'pending'", id).changes;
  if (!done) return ctx.notFound();
  ctx.db.audit('admin', `play.${decision}`, `play ${id}`);
  return ctx.redirect('/admin');
}

// The admin has read a changed page again.
function sourceRead(ctx, id) {
  if (!ctx.db.run("UPDATE sources SET state = 'ok', read_on = ?, checked_at = ? WHERE id = ?", ctx.db.stamp().slice(0, 10), ctx.db.stamp(), id).changes) return ctx.notFound();
  ctx.db.audit('admin', 'source.read', `source ${id}`);
  return ctx.redirect('/admin');
}

// One editor for new and waiting items, problems and methods. Publishing goes through publish().
function editor(ctx, { kind, id, row = null, problem, values, split = null, isVersion = false, reviewText = null, outcome = null, status = 200 }) {
  const check = review(ctx.db, kind, values);
  const extra = split ? `&parent=${split.parent.id}&phrase=${encodeURIComponent(split.phrase)}` : '';
  const action = `/admin/edit/${kind}/${id ?? 'new'}${kind === 'method' && !id ? `?problem=${problem.id}${extra}` : ''}`;
  const labels = {
    problem: { service: t.newProblem.service, title: t.newProblem.problemTitle, recognise: t.newProblem.recognise, emirates: t.admin.officeFields.emirates, phrases: t.admin.phrases },
    method: { ...(isVersion && { label: t.admin.versionLabel }), name: t.admin.methodName, emirates: t.admin.officeFields.emirates, steps: t.newProblem.steps, say: t.newProblem.say, prepare: t.newProblem.prepare, deadline: t.newProblem.deadline },
    office: t.admin.officeFields,
  }[kind];
  const boxes = (name, label, choices) => {
    const chosen = String(values[name] || (name === 'emirates' ? 'all' : '')).split(',');
    return html`<fieldset><legend>${label}</legend>${Object.entries(choices).map(([key, text]) => html`
      <label class="choice"><input type="checkbox" name="${name}" value="${key}" ${chosen.includes(key) ? 'checked' : ''}> <span>${text}</span></label>`)}</fieldset>`;
  };
  const input = (name, label) => {
    if (name === 'emirates') return boxes(name, label, t.emirates);
    if (name === 'services') return boxes(name, label, t.services);
    if (name === 'service') {
      return html`<label for="service">${label}</label><select id="service" name="service">${Object.entries(t.services).map(([k, l]) => html`
        <option value="${k}" ${values.service === k ? 'selected' : ''}>${l}</option>`)}</select>`;
    }
    if (['title', 'deadline', 'label', 'name'].includes(name)) return html`<label for="${name}">${label}</label><input id="${name}" name="${name}" dir="auto" value="${values[name]}">`;
    return html`<label for="${name}">${label}</label>${name === 'steps' && html`<p class="small">${t.admin.stepsHelp}</p>`}<textarea id="${name}" name="${name}" rows="5" dir="auto">${values[name]}</textarea>`;
  };
  const title = { problem: t.admin.editProblem, method: t.admin.editMethod, office: t.admin.editOffice }[kind];
  const messages = { changed: t.admin.changed, tickAll: t.admin.tickAll, missing: t.errors.missing, problemFirst: t.admin.approveProblemFirst };

  return adminPage(ctx, title, html`
    <h1>${title}</h1>
    ${kind === 'method' && html`<p>${t.admin.forProblem}: <strong dir="auto">${problem.title}</strong></p>`}
    ${split && html`<p class="notice">${t.admin.splitHelp}</p>`}
    ${reviewText && html`<h2>${t.admin.pasted}</h2><blockquote class="pre" dir="auto">${reviewText}</blockquote>`}
    ${outcome && messages[outcome] && html`<p class="notice" role="status">${messages[outcome]}</p>`}
    <form method="post" action="${action}">
      ${hidden(ctx)}
      <input type="hidden" name="seen" value="${contentHash(kind, values)}">
      ${Object.entries(labels).map(([name, label]) => input(name, label))}

      <h2>${t.admin.preview}</h2>
      <div class="card">${kind === 'problem'
        ? html`<h3 dir="auto">${values.title}</h3><p class="pre" dir="auto">${values.recognise}</p>`
        : kind === 'office' ? html`<h3>${values.name}</h3>${['handles', 'not_accept', 'wait_first', 'contact'].map((f) => values[f] && html`<p class="small">${labels[f]}</p><p class="pre">${values[f]}</p>`)}`
        : html`${values.label && html`<p><strong dir="auto">${t.problem.versionFor(values.label)}</strong></p>`}${methodBody({ steps: '', say: '', prepare: '', deadline: '', ...values })}`}</div>

      ${kind !== 'problem' && id && quotes(ctx.db, kind, id)}
      <p class="warning">${t.admin.standingWarning}</p>
      ${check.blocked.length > 0 && html`<div class="error"><p>${t.admin.blockedTitle}</p><ul>${check.blocked.map((b) => html`
        <li>${labels[b.field]}: <strong dir="auto">${b.word}</strong> (${t.admin.reasons[b.reason]})</li>`)}</ul></div>`}
      ${check.warnings.length > 0 && html`<fieldset class="warning"><legend>${t.admin.warningTitle}</legend>${check.warnings.map((w) => html`
        <label class="choice"><input type="checkbox" name="ack" value="${w.key}">
        <span>${labels[w.field]}: <strong dir="auto">${w.word}</strong> (${t.admin.reasons[w.reason]})</span></label>`)}</fieldset>`}
      <label class="choice"><input type="checkbox" name="confirmed" value="yes"> <span>${t.admin.confirm}</span></label>
      <p>
        <button name="action" value="publish">${t.admin.publish}</button>
        <button name="action" value="check" class="secondary">${t.admin.check}</button>
      </p>
    </form>
    ${row?.status === 'approved' && html`<form class="card" method="post" action="/admin/hide/${kind}/${id}">${hidden(ctx)}
      <p class="small">${row.hidden ? t.admin.showHelp : t.admin.unpublishHelp}</p>
      <button class="secondary" name="hidden" value="${row.hidden ? 0 : 1}">${row.hidden ? t.admin.show : t.admin.unpublish}</button></form>`}
    ${id && html`<form class="card delete" method="post" action="/admin/reject/${kind}/${id}">${hidden(ctx)}
      <label class="choice"><input type="checkbox" required> <span>${t.admin.sureDelete}</span></label>
      <button class="danger">${t.admin.reject}</button></form>`}`, status);
}

function editorContext(ctx, kind, rawId) {
  const id = rawId === 'new' ? null : Number(rawId);
  const row = id ? ctx.db.get(`SELECT * FROM ${KINDS[kind].table} WHERE id = ?`, id) : null;
  if (id && !row) return null;
  let problem = null;
  let split = null;
  if (kind === 'method') {
    const problemId = row ? row.problem_id : Number(ctx.query.get('problem'));
    problem = ctx.db.get('SELECT * FROM problems WHERE id = ?', problemId || 0);
    if (!problem) return null;
    if (!row && ctx.query.has('parent')) {
      const parent = ctx.db.get('SELECT * FROM methods WHERE id = ? AND problem_id = ? AND parent_id IS NULL', Number(ctx.query.get('parent')) || 0, problem.id);
      const phrase = ctx.query.get('phrase');
      if (!parent || !phrase) return null;
      split = { parent, phrase };
    }
  }
  return { id, row, problem, split };
}

function edit(ctx, kind, rawId) {
  const found = editorContext(ctx, kind, rawId);
  if (!found) return ctx.notFound();
  const { id, row, problem, split } = found;
  const { fields } = KINDS[kind];
  const isVersion = Boolean(split || row?.parent_id);
  const show = (values, more = {}) => editor(ctx, { kind, id, row, problem, values, split, isVersion, reviewText: row?.review_text, ...more });

  if (ctx.method === 'GET') {
    // A new version starts as a copy of the general method, labelled with the difference.
    const from = row ?? (split && { ...split.parent, label: toLabel(split.phrase) });
    return show(Object.fromEntries(fields.map((f) => [f, from?.[f] ?? (f === 'service' ? 'mobile' : '')])));
  }

  const values = Object.fromEntries(fields.map((f) => [f, f === 'emirates' ? tidyEmirates(ctx.form.getAll(f).flatMap((v) => v.split(',')))
    : f === 'services' ? ctx.form.getAll(f).filter((v) => Object.hasOwn(t.services, v)).join(',')
    : (ctx.form.get(f) ?? '').trim()]));
  if (ctx.form.get('action') !== 'publish') return show(values);
  const done = publish(ctx.db, {
    kind, id, problemId: problem?.id, parentId: split?.parent.id, values,
    seenHash: ctx.form.get('seen'), acks: ctx.form.getAll('ack'), confirmed: ctx.form.get('confirmed') === 'yes',
  });
  if (!done.ok) return show(values, { outcome: done.reason, status: 400 });
  if (split) {
    moveToVersion(ctx.db, split.parent.id, done.id, split.phrase);
    ctx.db.audit('admin', 'version.create', `method ${done.id}`);
  }
  return ctx.redirect('/admin');
}

// Takes a published item off the public site without losing it or its results.
function setHidden(ctx, kind, id) {
  const { table } = KINDS[kind];
  const value = ctx.form.get('hidden') === '1' ? 1 : 0;
  if (!ctx.db.run(`UPDATE ${table} SET hidden = ? WHERE id = ? AND status = 'approved'`, value, id).changes) return ctx.notFound();
  ctx.db.audit('admin', `${kind}.${value ? 'unpublish' : 'show'}`, `${kind} ${id}`);
  return ctx.redirect('/admin');
}

function reject(ctx, kind, id) {
  const { table } = KINDS[kind];
  // Deleting a problem also removes its methods, tries and results.
  const gone = ctx.db.run(`DELETE FROM ${table} WHERE id = ?`, id).changes;
  if (!gone) return ctx.notFound();
  ctx.db.audit('admin', `${kind}.reject`, `${kind} ${id}`);
  return ctx.redirect('/admin');
}

function decideResult(ctx, id) {
  const decision = ctx.form.get('decision');
  if (decision !== 'approve' && decision !== 'reject') return ctx.notFound();
  // A rejected result keeps only the fact that this try was already reported.
  const done = ctx.db.run(decision === 'approve'
    ? "UPDATE results SET status = 'approved' WHERE id = ? AND status = 'pending'"
    : "UPDATE results SET status = 'rejected', different = '', days = NULL, step = NULL, money = '' WHERE id = ? AND status = 'pending'", id).changes;
  if (!done) return ctx.notFound();
  ctx.db.audit('admin', `result.${decision}`, `result ${id}`);
  return ctx.redirect('/admin');
}

function names(ctx) {
  const rows = ctx.db.all('SELECT id, name FROM blocked_names ORDER BY name');
  return adminPage(ctx, t.nav.names, html`
    <h1>${t.nav.names}</h1>
    <p>${t.admin.namesIntro}</p>
    <form method="post" action="/admin/names">${hidden(ctx)}
      <label for="name">${t.admin.nameLabel}</label>
      <input id="name" name="name" maxlength="80" dir="auto" required>
      <p><button>${t.admin.addName}</button></p>
    </form>
    <ul class="rows">${rows.map((r) => html`<li class="row"><span dir="auto">${r.name}</span>
      <form method="post" action="/admin/names/delete">${hidden(ctx)}<input type="hidden" name="id" value="${r.id}">
      <button class="secondary">${t.admin.remove}</button></form></li>`)}</ul>`);
}

function addName(ctx) {
  const name = (ctx.form.get('name') ?? '').trim();
  if (name.length >= 2 && name.length <= 80) {
    ctx.db.run('INSERT OR IGNORE INTO blocked_names (name) VALUES (?)', name);
    ctx.db.audit('admin', 'blocked_name.add');
  }
  return ctx.redirect('/admin/names');
}

function removeName(ctx) {
  ctx.db.run('DELETE FROM blocked_names WHERE id = ?', Number(ctx.form.get('id')) || 0);
  ctx.db.audit('admin', 'blocked_name.remove');
  return ctx.redirect('/admin/names');
}

function auditLog(ctx) {
  const rows = ctx.db.all('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200');
  return adminPage(ctx, t.nav.log, html`
    <h1>${t.nav.log}</h1>
    <p>${t.admin.logIntro}</p>
    <div class="scroll"><table>
      <thead><tr><th>${t.admin.when}</th><th>${t.admin.who}</th><th>${t.admin.what}</th><th>${t.admin.target}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td>${r.at.slice(0, 19).replace('T', ' ')}</td><td>${r.actor}</td><td>${r.action}</td><td>${r.target}</td></tr>`)}</tbody>
    </table></div>`);
}

export function adminRoutes(ctx) {
  const { method, path } = ctx;
  if (path === '/admin/login') return method === 'POST' ? login(ctx) : loginPage(ctx);

  // Everything below is private: no valid session, no access.
  ctx.admin = adminSession(ctx);
  if (!ctx.admin) return method === 'GET' ? ctx.redirect('/admin/login') : ctx.forbidden();
  if (method === 'POST' && ctx.form.get('csrf') !== ctx.admin.csrf) return ctx.forbidden();

  let m;
  if (method === 'GET') {
    if (path === '/admin') return reviewList(ctx);
    if (path === '/admin/names') return names(ctx);
    if (path === '/admin/log') return auditLog(ctx);
  }
  if ((m = path.match(/^\/admin\/edit\/(problem|method|office)\/(new|\d+)$/))) return edit(ctx, m[1], m[2]);
  if ((m = path.match(/^\/admin\/official\/(\d+)$/))) return official(ctx, Number(m[1]));
  if ((m = path.match(/^\/admin\/moves\/(\d+)$/))) return messages(ctx, Number(m[1]));
  if (method === 'POST') {
    if ((m = path.match(/^\/admin\/play\/(\d+)$/))) return decidePlay(ctx, Number(m[1]));
    if ((m = path.match(/^\/admin\/source\/(\d+)$/))) return sourceRead(ctx, Number(m[1]));
    if (path === '/admin/logout') {
      ctx.db.run('DELETE FROM admin_sessions WHERE token_hash = ?', ctx.admin.token_hash);
      ctx.db.audit('admin', 'admin.logout');
      return ctx.redirect('/', { 'set-cookie': 'admin=; Path=/admin; Max-Age=0' });
    }
    if (path === '/admin/split/dismiss') return dismissSplit(ctx);
    if (path === '/admin/names') return addName(ctx);
    if (path === '/admin/names/delete') return removeName(ctx);
    if ((m = path.match(/^\/admin\/hide\/(problem|method|office)\/(\d+)$/))) return setHidden(ctx, m[1], Number(m[2]));
    if ((m = path.match(/^\/admin\/reject\/(problem|method|office)\/(\d+)$/))) return reject(ctx, m[1], Number(m[2]));
    if ((m = path.match(/^\/admin\/result\/(\d+)$/))) return decideResult(ctx, Number(m[1]));
    if ((m = path.match(/^\/admin\/alert\/(\d+)$/))) return decideAlert(ctx, Number(m[1]));
  }
  return null;
}
