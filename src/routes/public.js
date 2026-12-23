import t from '../text/en.js';
import { html, marks } from '../views.js';
import { icon, tile } from '../icons.js';
import { clean } from '../../public/clean.js';
import { findInsults } from '../safety.js';
import { problemText } from '../search.js';
import { parseSteps, methodName } from '../steps.js';
import { EMIRATES, covers } from '../places.js';
import { summarise, rankMethods, groupVersions, whatHelped } from '../rank.js';
import { freshness } from '../freshness.js';
import { recordReport, liveAlerts, RULES } from '../alerts.js';
import { publicProblems, publicProblem, publicMethods, publicOffices, sourcesOf, visible, VISITOR_PROBLEM_FIELDS, VISITOR_METHOD_FIELDS } from '../publish.js';
import { sha256, randomToken } from '../db.js';
import { gameOf, readPlay, savePlay, answerScores, changedMoves, movesOf } from '../play.js';
import { READER } from '../reader-path.js';

export const ASK_AFTER_DAYS = 3;
export const LIVE_SEARCH = 200; // longer text is checked by the person before it is sent
const LIMITS = { name: 60, text: 4000, title: 120, recognise: 1000, steps: 3000, say: 1500, prepare: 1000, deadline: 200, different: 300 };

const ownerHash = (ctx) => (ctx.cookies.who ? sha256(ctx.cookies.who) : null);

// The oldest try on this browser that is ready to be asked about.
export function dueAttempt(ctx) {
  const owner = ownerHash(ctx);
  if (!owner) return null;
  const cutoff = new Date(ctx.db.now().getTime() - ASK_AFTER_DAYS * 86400000).toISOString();
  return ctx.db.get(`SELECT a.id FROM attempts a LEFT JOIN results r ON r.attempt_id = a.id
    WHERE a.owner_hash = ? AND a.created_at <= ? AND r.id IS NULL ORDER BY a.id LIMIT 1`, owner, cutoff)?.id ?? null;
}

// Who this browser is: a private random code, created the first time it is needed.
function identify(ctx) {
  const who = ctx.cookies.who ?? randomToken();
  return { owner: sha256(who), cookie: { 'set-cookie': `who=${who}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${ctx.secure}` } };
}

const tooMany = (ctx) => ctx.page(t.errors.title, errorBox({ message: t.errors.tooMany }), { status: 429 });

// Counts towards early warnings, unless this computer has already sent several for the same problem.
function countReport(ctx, problemId, owner) {
  const already = ctx.db.get('SELECT 1 AS yes FROM reports WHERE problem_id = ? AND owner_hash = ? AND at > ?',
    problemId, owner, new Date(ctx.db.now().getTime() - RULES.repeatDays * 86400000).toISOString());
  return !already && ctx.allow('report', `problem ${problemId}`) && recordReport(ctx.db, problemId, owner);
}

const followed = (db, owner) => db.all('SELECT service FROM follows WHERE owner_hash = ?', owner).map((r) => r.service);

// Current warnings for the types of service this browser follows.
export function myAlerts(ctx) {
  const owner = ownerHash(ctx);
  if (!owner) return [];
  const services = new Set(followed(ctx.db, owner));
  return liveAlerts(ctx.db).filter((a) => services.has(a.service) && publicProblem(ctx.db, a.problem_id));
}

// Refuses text that still holds private details, or that insults or accuses.
function textProblems(values) {
  const privateFields = Object.values(values).filter((v) => clean(v, t.tokens).found.length);
  if (privateFields.length) return { message: t.errors.private, detail: privateFields.map((v) => clean(v, t.tokens).text) };
  const insults = Object.values(values).flatMap(findInsults);
  if (insults.length) return { message: t.errors.insult, detail: insults };
  return null;
}

const errorBox = (error) => error && html`<div class="error banner" role="alert" tabindex="-1">${icon('alert')}<div><p>${error.message}</p>
  ${error.detail && html`<ul>${error.detail.map((d) => html`<li dir="auto">${d}</li>`)}</ul>`}</div></div>`;

const empty = (name, message) => html`<div class="empty">${icon(name)}<p>${message}</p></div>`;

// Where the person is in: paste, check, match.
const steps = (current) => html`<ol class="steps">${t.start.steps.map((label, i) => html`<li ${i === current ? 'class=now' : ''}>${label}</li>`)}</ol>`;

const tooLong = (values) => Object.entries(values).some(([k, v]) => v.length > (LIMITS[k] ?? 200));

// Everyone who tried any method for this problem.
const problemStats = (db, id) => summarise(publicMethods(db, id).flatMap((m) => approvedResults(db, m.id)));

const numbers = (stats) => (stats.enough
  ? html`${marks(stats, true)}<span>${t.home.people(stats)}</span>`
  : html`<span>${stats.tried ? t.problem.notEnough : t.home.noResults}</span>`);

const area = (emirates) => (emirates === 'all' ? t.emirates.all : emirates.split(',').map((e) => t.emirates[e]).join(', '));

const problemList = (db, problems, showService = true) => html`<ul class="rows">${problems.map((p) => html`
  <li><a href="/p/${p.id}">
    <span class="title" dir="auto">${p.title}</span>
    <span class="meta">${numbers(problemStats(db, p.id))}${p.emirates !== 'all' && html`<span class="badge">${area(p.emirates)}</span>`}${showService && html`<span>${t.services[p.service]}</span>`}</span>
  </a></li>`)}</ul>`;

// One question and two ways in. Nothing is typed here, so nothing can be sent from here.
function home(ctx) {
  const any = publicProblems(ctx.db).length > 0;
  const door = (href, name, label, help) => html`<a class="door" href="${href}">${icon(name)}<span class="title">${label}</span><span>${help}</span></a>`;
  return ctx.page(t.siteName, html`
    <section class="ask">
      <h1>${t.home.title}</h1>
      <div class="doors">
        ${door('/start?pick=1', 'camera', t.home.photo, t.home.photoHelp)}
        ${door('/start?paste=1', 'clipboard', t.home.paste, t.home.pasteHelp)}
      </div>
      <p class="note">${t.home.promise}</p>
      <p class="note"><a href="/search">${t.home.searchInstead}</a></p>
      ${!any && html`<p class="note">${t.home.empty}</p>`}
    </section>`);
}

// Search by typing a few words, for people who prefer it.
function searchPage(ctx) {
  return ctx.page(t.search.title, html`
    <section class="ask">
      <h1>${t.search.title}</h1>
      <noscript><p class="error">${t.start.noScript}</p></noscript>
      <label for="ask" class="unseen">${t.search.label}</label>
      <div class="prompt">
        <textarea id="ask" rows="2" maxlength="${LIMITS.text}" dir="auto" autocomplete="off" placeholder="${t.search.placeholder}" aria-describedby="askNote"></textarea>
        <div class="tools"><button type="button" class="round go" id="go" aria-label="${t.search.send}" title="${t.search.send}">${icon('up')}</button></div>
      </div>
      <p class="note" id="askNote">${t.search.privacy}</p>
      <div id="long" class="notice" hidden><p>${t.search.long}</p><a class="button" href="/start?from=home">${t.search.checkFirst}</a></div>
      <section id="results" aria-live="polite" aria-label="${t.search.results}"></section>
    </section>
    <p class="note"><a href="/problems">${t.home.list}</a></p>`, { script: '/search.js' });
}

// Every problem by type of service, or one type when it is chosen.
function allProblems(ctx) {
  const problems = publicProblems(ctx.db);
  const chosen = Object.hasOwn(t.services, ctx.query.get('service') ?? '') ? ctx.query.get('service') : null;
  const one = (name) => html`<li><span class="marks" aria-hidden="true"><i class="${name}"></i></span>${t.home.marks[name]}</li>`;
  const of = (service) => problems.filter((p) => p.service === service);
  if (chosen) {
    return ctx.page(t.services[chosen], html`
      <p class="facts">${tile(chosen)}</p>
      <h1>${t.services[chosen]}</h1>
      ${of(chosen).length ? problemList(ctx.db, of(chosen), false) : empty('search', t.home.empty)}
      <p class="center"><a href="/problems">${t.home.list}</a></p>`);
  }
  return ctx.page(t.home.list, html`
    <h1>${t.home.list}</h1>
    <p class="small center">${t.home.markTitle}</p>
    <ul class="key">${one('worked')}${one('partly')}${one('failed')}</ul>
    ${problems.length ? Object.entries(t.services).map(([service, name]) => {
      const list = of(service);
      return list.length > 0 && html`<details class="group"><summary><span class="title">${tile(service)}${name}</span><span class="meta">${t.home.count(list.length)}</span></summary>${problemList(ctx.db, list, false)}</details>`;
    }) : empty('search', t.home.empty)}`);
}

const matches = (ctx, text) =>
  ctx.search(text, publicProblems(ctx.db).map((p) => ({ ...p, text: problemText(p, t.services[p.service]) })));
// The search answers at once without the model, and later with it.
const after = (found, show) => (found instanceof Promise ? found.then(show) : show(found));

// Results while the person types. The text was cleaned in the browser, is checked again here, and is never saved.
function liveSearch(ctx) {
  const text = (ctx.form.get('text') ?? '').trim();
  if (!text || text.length > LIVE_SEARCH || clean(text, t.tokens).found.length) return ctx.part('', 400);
  if (!ctx.allow('search')) return ctx.part(html`<p class="notice">${t.errors.tooMany}</p>`, 429);
  return after(matches(ctx, text), (found) => ctx.part(found.length
    ? html`<h2>${t.search.results}</h2>${problemList(ctx.db, found)}`
    : html`<p class="small" data-nothing>${t.search.nothing} <a href="/start?from=home">${t.search.startNew}</a></p>`));
}

function start(ctx) {
  // The first box and the file have no name and are in no form, so the browser can never send them.
  return ctx.page(t.start.title, html`
    <h1>${t.start.title}</h1>
    ${steps(0)}
    <noscript><p class="error">${t.start.noScript}</p></noscript>
    ${ctx.query.get('share') === 'retry' && html`<p class="notice" role="status">${t.start.shareRetry}</p>`}
    <section>
      <div class="drop">
        <label for="file">${t.start.file}</label>
        <input id="file" type="file" accept="image/*,application/pdf" aria-describedby="fileHelp">
        <p class="small" id="fileHelp">${t.start.fileHelp}</p>
        <div id="reading" hidden><progress id="progress" max="100" value="0" aria-label="${t.start.readLoading}"></progress></div>
        <p id="readNote" class="removed" role="status" hidden></p>
      </div>
      <p class="or">${t.start.or}</p>
      <label for="raw">${t.start.label}</label>
      <p class="small" id="intro">${t.start.intro}</p>
      <textarea id="raw" rows="7" maxlength="${LIMITS.text}" dir="auto" autocomplete="off" aria-describedby="intro" placeholder="${t.start.example}"></textarea>
      <p><button type="button" id="cleanButton" class="wide">${icon('shield')}${t.start.clean}</button></p>
    </section>
    <form id="sendForm" class="card" method="post" action="/match" hidden>
      <h2>${t.start.checkTitle}</h2>
      <p id="removed" class="removed" role="status"></p>
      <p class="small">${t.start.checkHelp}</p>
      <label for="text">${t.start.cleanedLabel}</label>
      <textarea id="text" name="text" rows="7" maxlength="${LIMITS.text}" dir="auto"></textarea>
      <p id="note" class="notice" role="status" hidden></p>
      <input type="hidden" name="agreed" value="yes">
      <p><button class="wide">${icon('check')}${t.start.agree}</button></p>
    </form>
    <p id="readerPath" data-path="${READER}" hidden></p>`, { script: '/paste.js', reader: true });
}

// Text that arrives from the visitor's browser after they agreed to send it.
function agreedText(ctx) {
  const text = ctx.form.get('text') ?? '';
  if (ctx.form.get('agreed') !== 'yes') return { error: { message: t.errors.notAgreed } };
  if (!text) return { error: { message: t.errors.missing } };
  if (text.length > LIMITS.text) return { error: { message: t.errors.tooLong } };
  const found = clean(text, t.tokens);
  if (found.found.length) return { error: { message: t.errors.private, detail: [found.text] } };
  return { text };
}

function match(ctx) {
  const { text, error } = agreedText(ctx);
  if (error) return ctx.page(t.match.title, errorBox(error), { status: 400 });
  // Nothing is saved here.
  return after(matches(ctx, text), (found) => ctx.page(t.match.title, html`
    <h1>${found.length ? t.match.title : t.match.none}</h1>
    ${steps(2)}
    ${found.length ? problemList(ctx.db, found) : empty('search', t.match.noneHelp)}
    <p class="center"><a href="/problems">${t.home.list}</a></p>
    <form method="post" action="/new">
      <input type="hidden" name="text" value="${text}">
      <input type="hidden" name="agreed" value="yes">
      <p><button class="secondary wide">${t.match.noneOfThese}</button></p>
    </form>`));
}

function newProblemForm(ctx, { text, values = {}, error = null, status = 200 }) {
  const field = (name, label, rows) => html`<label for="${name}">${label}</label>
    ${rows ? html`<textarea id="${name}" name="${name}" rows="${rows}" maxlength="${LIMITS[name]}" dir="auto">${values[name]}</textarea>`
      : html`<input id="${name}" name="${name}" maxlength="${LIMITS[name]}" dir="auto" value="${values[name]}">`}`;
  return ctx.page(t.newProblem.title, html`
    <h1>${t.newProblem.title}</h1>
    <p>${t.newProblem.intro}</p>
    ${errorBox(error)}
    <form class="card" method="post" action="/problems">
      <input type="hidden" name="text" value="${text}">
      <input type="hidden" name="agreed" value="yes">
      <label for="service">${t.newProblem.service}</label>
      <select id="service" name="service" required>
        <option value=""></option>
        ${Object.entries(t.services).map(([key, label]) => html`<option value="${key}" ${values.service === key ? 'selected' : ''}>${label}</option>`)}
      </select>
      ${field('title', t.newProblem.problemTitle)}
      ${field('recognise', t.newProblem.recognise, 4)}
      <p>${t.newProblem.methodIntro}</p>
      ${field('name', t.share.name)}
      ${field('steps', t.newProblem.steps, 5)}
      ${field('say', t.newProblem.say, 3)}
      ${field('prepare', t.newProblem.prepare, 3)}
      ${field('deadline', t.newProblem.deadline)}
      <p><button class="wide">${t.newProblem.send}</button></p>
    </form>`, { status });
}

function newProblem(ctx) {
  const { text, error } = agreedText(ctx);
  if (error) return ctx.page(t.newProblem.title, errorBox(error), { status: 400 });
  return newProblemForm(ctx, { text });
}

function submitProblem(ctx) {
  const { text, error } = agreedText(ctx);
  if (error) return ctx.page(t.newProblem.title, errorBox(error), { status: 400 });
  const values = Object.fromEntries([...VISITOR_PROBLEM_FIELDS, ...VISITOR_METHOD_FIELDS].map((f) => [f, (ctx.form.get(f) ?? '').trim()]));
  const fail = (e) => newProblemForm(ctx, { text, values, error: e, status: 400 });

  const hasMethod = VISITOR_METHOD_FIELDS.some((f) => values[f]);
  if (!Object.hasOwn(t.services, values.service) || !values.title || !values.recognise || (hasMethod && !values.steps)) {
    return fail({ message: t.errors.missing });
  }
  const { service, ...written } = values;
  if (tooLong(written)) return fail({ message: t.errors.tooLong });
  const refused = textProblems(written);
  if (refused) return fail(refused);

  const thanks = () => ctx.page(t.newProblem.title, html`${empty('check', t.newProblem.thanks)}<p class="center"><a class="button" href="/">${t.nav.home}</a></p>`);
  // An identical copy is not stored again.
  if (ctx.db.get('SELECT 1 AS yes FROM problems WHERE title = ? AND recognise = ?', values.title, values.recognise)) return thanks();
  if (!ctx.allow('send')) return newProblemForm(ctx, { text, values, error: { message: t.errors.tooMany }, status: 429 });

  const problemId = Number(ctx.db.run(
    "INSERT INTO problems (service, title, recognise, status, review_text, created_at) VALUES (?,?,?,'pending',?,?)",
    service, values.title, values.recognise, text, ctx.db.stamp()).lastInsertRowid);
  ctx.db.audit('visitor', 'problem.submit', `problem ${problemId}`);
  if (hasMethod) {
    const methodId = Number(ctx.db.run(
      "INSERT INTO methods (problem_id, name, steps, say, prepare, deadline, status, created_at) VALUES (?,?,?,?,?,?,'pending',?)",
      problemId, values.name, values.steps, values.say, values.prepare, values.deadline, ctx.db.stamp()).lastInsertRowid);
    ctx.db.audit('visitor', 'method.submit', `method ${methodId}`);
  }
  return thanks();
}

function shareForm(ctx, problem, { values = {}, error = null, status = 200 } = {}) {
  const field = (name, label, rows) => html`<label for="${name}">${label}</label>
    ${rows ? html`<textarea id="${name}" name="${name}" rows="${rows}" maxlength="${LIMITS[name]}" dir="auto" ${name === 'steps' ? 'required' : ''}>${values[name]}</textarea>`
      : html`<input id="${name}" name="${name}" maxlength="${LIMITS[name]}" dir="auto" value="${values[name]}">`}`;
  return ctx.page(t.share.title, html`
    <h1>${t.share.title}</h1>
    <p><a href="/p/${problem.id}" dir="auto">${problem.title}</a></p>
    <p>${t.share.intro}</p>
    ${errorBox(error)}
    <form class="card" method="post" action="/p/${problem.id}/share">
      ${field('name', t.share.name)}
      ${field('steps', t.newProblem.steps, 6)}
      ${field('say', t.newProblem.say, 3)}
      ${field('prepare', t.newProblem.prepare, 3)}
      ${field('deadline', t.newProblem.deadline)}
      <p><button class="wide">${t.newProblem.send}</button></p>
    </form>`, { status });
}

function share(ctx, id) {
  const problem = publicProblem(ctx.db, id);
  if (!problem) return ctx.notFound();
  if (ctx.method === 'GET') return shareForm(ctx, problem);

  const values = Object.fromEntries(VISITOR_METHOD_FIELDS.map((f) => [f, (ctx.form.get(f) ?? '').trim()]));
  const fail = (error, status = 400) => shareForm(ctx, problem, { values, error, status });
  if (!values.steps) return fail({ message: t.errors.missing });
  if (tooLong(values)) return fail({ message: t.errors.tooLong });
  const refused = textProblems(values);
  if (refused) return fail(refused);

  const thanks = () => ctx.page(t.share.title, html`${empty('check', t.newProblem.thanks)}<p class="center"><a class="button" href="/p/${problem.id}">${t.share.back}</a></p>`);
  if (ctx.db.get('SELECT 1 AS yes FROM methods WHERE problem_id = ? AND steps = ?', problem.id, values.steps)) return thanks();
  if (!ctx.allow('send')) return fail({ message: t.errors.tooMany }, 429);
  const methodId = Number(ctx.db.run(
    "INSERT INTO methods (problem_id, name, steps, say, prepare, deadline, status, created_at) VALUES (?,?,?,?,?,?,'pending',?)",
    problem.id, values.name, values.steps, values.say, values.prepare, values.deadline, ctx.db.stamp()).lastInsertRowid);
  ctx.db.audit('visitor', 'method.submit', `method ${methodId}`);
  return thanks();
}

// Visitors see each part folded behind its name. The admin sees everything open.
export function methodBody(method, fold = false) {
  const part = (label, content) => (fold ? html`<details class="part"><summary><span class="title">${label}</span></summary>${content}</details>` : html`<h4>${label}</h4>${content}`);
  const lines = (text) => text.split('\n').map((s) => s.trim()).filter(Boolean);
  return html`${part(t.problem.steps, html`<ol class="stepper">${parseSteps(method.steps).map((s) => html`<li><div><p dir="auto">${s.text}</p>${s.wait && html`<p class="wait">${t.problem.wait(s.wait)}</p>`}</div></li>`)}</ol>`)}
    ${method.say && part(t.problem.say, html`<blockquote class="pre say" dir="auto">${method.say}</blockquote>`)}
    ${method.prepare && part(t.problem.prepare, html`<ul class="ticks">${lines(method.prepare).map((l) => html`<li dir="auto">${l}</li>`)}</ul>`)}
    ${method.deadline && part(t.problem.deadline, html`<p class="pre" dir="auto">${method.deadline}</p>`)}`;
}

function approvedResults(db, methodId) {
  // Shared cases count for the official route they followed. They hold only a month.
  return db.all(`SELECT r.outcome, r.days, r.step, r.money, r.created_at AS at FROM results r JOIN attempts a ON a.id = r.attempt_id
    WHERE a.method_id = ? AND r.status = 'approved'
    UNION ALL SELECT p.result, p.days, NULL, '', p.month || '-01T00:00:00.000Z' FROM plays p JOIN methods m ON m.problem_id = p.problem_id
    WHERE m.id = ? AND m.official = 1 AND p.status = 'approved'`, methodId, methodId);
}

const niceDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function sourceList(sources) {
  if (!sources.length) return null;
  const pages = [...Map.groupBy(sources, (s) => s.url)];
  return html`${sources.some((s) => s.state === 'changed') && html`<div class="warning banner">${icon('alert')}<p>${t.problem.sourceChanged}</p></div>`}
    <details class="sources"><summary>${t.problem.sources}</summary><ul>${pages.map(([url, list]) => html`
      <li><a href="${url}" rel="noopener noreferrer" target="_blank">${new URL(url).hostname}</a> <span class="tag">${t.problem.readOn(niceDate(list[0].read_on))}</span></li>`)}</ul></details>`;
}

function problemPage(ctx, id) {
  const problem = publicProblem(ctx.db, id);
  if (!problem) return ctx.notFound();
  const now = ctx.db.now();
  const offices = new Map(publicOffices(ctx.db).map((o) => [o.key, o]));
  const ranked = rankMethods(publicMethods(ctx.db, problem.id).map((m) => {
    const results = approvedResults(ctx.db, m.id);
    return { ...m, stats: summarise(results), helped: whatHelped(results), flag: freshness({ checkedAt: m.published_at ?? m.created_at, results }, now) };
  }));
  const groups = groupVersions(ranked);
  const game = gameOf(ctx.db, problem.id);
  // The quotes behind the messages belong to the sources of the route.
  const sourcesFor = (m) => [...sourcesOf(ctx.db, 'method', m.id), ...(game && m.official ? movesOf(ctx.db, problem.id).flatMap((x) => x.sources) : [])];

  const versionName = (m, group) => (m.label ? t.problem.versionFor(m.label) : group.length > 1 ? t.problem.generalVersion : null);
  const badges = (m) => html`${m.official === 1 && html`<span class="badge">${t.problem.official}</span>`}${m.emirates !== 'all' && html`<span class="badge">${area(m.emirates)}</span>`}`;

  // What the browser needs to build a case. It holds public text only.
  const caseData = (m) => JSON.stringify({
    problem: problem.id, title: problem.title, method: m.id, name: methodName(m), steps: parseSteps(m.steps), official: m.official === 1,
    say: m.say, prepare: m.prepare.split('\n').map((s) => s.trim()).filter(Boolean), office: offices.get(m.office)?.name ?? '',
    ...(game && m.official === 1 && { game }),
  });

  const body = (m) => html`
      ${m.flag && html`<div class="warning banner">${icon('alert')}<p><strong>${t.problem.mayHaveStopped}</strong> ${t.problem.flagReason[m.flag]}</p></div>`}
      ${m.stats.enough
        ? html`<p class="score"><strong><span class="unseen">${m.stats.worked}</span><span aria-hidden="true" data-count>${m.stats.worked}</span></strong><span>${t.problem.ofPeople(m.stats.tried)}</span></p>${marks(m.stats)}<p class="counts">${t.problem.counts(m.stats)}</p>
          ${m.helped.step && html`<p><strong>${t.problem.solvedAt(m.helped.step)}</strong></p>`}${m.helped.money && html`<p>${t.problem.moneyBack(t.attempt.ranges[m.helped.money])}</p>`}`
        : html`<p class="few">${m.stats.tried ? t.problem.notEnough : t.home.nobody}</p>`}
      <p class="small">${m.official ? t.problem.officialHelp : t.problem.peopleHelp}${offices.has(m.office) && html` ${t.problem.office}: <strong>${offices.get(m.office).name}</strong>.`}</p>
      <form method="post" action="/try" data-case="${caseData(m)}"><input type="hidden" name="method" value="${m.id}"><button class="wide big">${t.problem.startCase}</button></form>
      <p class="small">${game && m.official ? t.problem.gameHelp : t.problem.caseHelp}</p>
      ${methodBody(m, true)}
      ${sourceList(sourcesFor(m))}`;

  const [first, ...others] = groups.flatMap((group) => group.map((m) => ({ m, version: versionName(m, group) })));

  return ctx.page(problem.title, html`
    <p class="facts">${tile(problem.service)}${t.services[problem.service]}<span class="badge">${area(problem.emirates)}</span></p>
    <h1 dir="auto">${problem.title}</h1>
    <h2 class="unseen">${t.problem.recognise}</h2>
    <p class="pre lead" dir="auto">${problem.recognise}</p>
    ${ctx.query.has('noted') && html`<p class="notice" role="status">${t.problem.noted}</p>`}
    ${first ? html`<h2 class="unseen">${t.problem.best}</h2>
      <article class="method best" id="m${first.m.id}">
        <h3 dir="auto">${methodName(first.m)}</h3>
        ${first.version && html`<p><strong dir="auto">${first.version}</strong></p>`}
        ${(first.m.official === 1 || first.m.emirates !== 'all') && html`<p>${badges(first.m)}</p>`}${body(first.m)}
      </article>` : html`<h2>${t.problem.methods}</h2>${empty('clipboard', t.problem.noMethods)}`}
    ${others.length > 0 && html`<h2>${t.problem.others}</h2>
      <div class="others">${others.map(({ m, version }) => html`<details id="m${m.id}">
        <summary><span class="title" dir="auto">${methodName(m)}</span><span class="meta">${numbers(m.stats)}${version && html`<span dir="auto">${version}</span>`}${badges(m)}${m.flag && html`<span>${t.problem.mayHaveStopped}</span>`}</span></summary>
        <article class="method">${body(m)}</article></details>`)}</div>
      <p class="small">${t.problem.ordering}</p>`}
    <section class="more">
      ${!ctx.query.has('noted') && html`<form method="post" action="/report"><input type="hidden" name="problem" value="${problem.id}"><button class="secondary">${icon('bell')}${t.problem.happening}</button></form>`}
      <a class="button secondary" href="/p/${problem.id}/share">${t.share.title}</a>
      ${!ctx.query.has('noted') && html`<p class="small">${t.problem.happeningHelp}</p>`}
    </section>`, { script: '/start-case.js' });
}

// Type of problem and emirate give the right office.
function who(ctx) {
  const service = Object.hasOwn(t.services, ctx.query.get('service') ?? '') ? ctx.query.get('service') : '';
  const emirate = EMIRATES.includes(ctx.query.get('emirate')) ? ctx.query.get('emirate') : '';
  const option = (key, label, chosen) => html`<option value="${key}" ${key === chosen ? 'selected' : ''}>${label}</option>`;
  const found = service && emirate ? publicOffices(ctx.db).filter((o) => o.services.split(',').includes(service) && covers(o.emirates, emirate)) : [];
  const routes = service && emirate ? publicProblems(ctx.db).filter((p) => p.service === service && covers(p.emirates, emirate)) : [];
  return ctx.page(t.who.title, html`
    <h1>${t.who.title}</h1>
    <p class="lead">${t.who.lead}</p>
    <form method="get" action="/who">
      <div class="pair">
        <div><label for="service">${t.who.service}</label><select id="service" name="service" required>${option('', t.who.choose, service)}${Object.entries(t.services).map(([k, l]) => option(k, l, service))}</select></div>
        <div><label for="emirate">${t.who.emirate}</label><select id="emirate" name="emirate" required>${option('', t.who.choose, emirate)}${EMIRATES.map((e) => option(e, t.emirates[e], emirate))}</select></div>
      </div>
      <p><button class="wide">${t.who.show}</button></p>
    </form>
    ${service && emirate && html`<div role="status">${found.length ? found.map((o) => html`<article class="method">
      <h2>${o.name}</h2>
      <p><span class="badge">${area(o.emirates)}</span></p>
      <p class="pre">${o.handles}</p>
      ${o.wait_first && html`<h3>${t.who.waitFirst}</h3><p class="pre">${o.wait_first}</p>`}
      ${o.not_accept && html`<h3>${t.who.notAccept}</h3><ul class="ticks">${o.not_accept.split('\n').filter(Boolean).map((l) => html`<li>${l}</li>`)}</ul>`}
      ${o.contact && html`<h3>${t.who.contact}</h3><p class="pre">${o.contact}</p>`}
      ${sourceList(sourcesOf(ctx.db, 'office', o.id))}
    </article>`) : empty('building', t.who.none)}</div>
    ${routes.length > 0 && html`<h2>${t.who.routes}</h2>${problemList(ctx.db, routes, false)}`}`}`);
}

// An empty frame. The browser fills it from what is kept on the device, so the server never sees a case.
// The numbers of every answer come with it, the same for everybody, so nobody has to ask for the ones they need.
const casePage = (ctx) => ctx.page(t.case.listTitle, html`
    <noscript><h1>${t.case.listTitle}</h1><p class="error">${t.case.noScript}</p></noscript>
    ${ctx.demo && html`<p class="notice no-print">${t.moves.demoNote}</p>`}
    <div id="case" data-scores="${JSON.stringify(answerScores(ctx.db))}" data-changed="${JSON.stringify(changedMoves(ctx.db))}"></div>
    <p class="small mid no-print"><a href="/mine">${t.attempt.listTitle}</a></p>`, { script: '/case.js', due: false, alerts: false });

function tryMethod(ctx) {
  const id = Number(ctx.form.get('method'));
  const method = ctx.db.get("SELECT * FROM methods WHERE id = ? AND status = 'approved' AND hidden = 0", id || 0);
  if (!method || !publicProblem(ctx.db, method.problem_id) || !visible(ctx.db, 'method', method)) return ctx.notFound();

  const { owner, cookie } = identify(ctx);
  let attempt = ctx.db.get('SELECT id FROM attempts WHERE method_id = ? AND owner_hash = ?', id, owner);
  if (!attempt) {
    if (!ctx.allow('tap', `method ${id}`)) return tooMany(ctx);
    attempt = { id: Number(ctx.db.run('INSERT INTO attempts (method_id, owner_hash, created_at) VALUES (?,?,?)', id, owner, ctx.db.stamp()).lastInsertRowid) };
    ctx.db.audit('visitor', 'attempt.create', `attempt ${attempt.id}`);
    countReport(ctx, method.problem_id, owner);
  }
  // My case asks for the private link; a plain form press goes to the page.
  if (ctx.form.get('case') === 'yes') return ctx.json({ link: `/a/${ctx.db.attemptToken(attempt.id)}` }, cookie);
  return ctx.redirect(`/mine/${attempt.id}`, cookie);
}

// A finished case the person agreed to share: five facts, no cookie, no text. It counts after review.
function shareResult(ctx) {
  const play = readPlay(ctx.form);
  if (!play || !publicProblem(ctx.db, play.problem) || !gameOf(ctx.db, play.problem)) return ctx.part('', 400);
  if (!ctx.allow('send', `play ${play.problem}`)) return ctx.part('', 429);
  savePlay(ctx.db, play);
  return ctx.json({ ok: true });
}

function report(ctx) {
  const problem = publicProblem(ctx.db, Number(ctx.form.get('problem')) || 0);
  if (!problem) return ctx.notFound();
  const { owner, cookie } = identify(ctx);
  if (countReport(ctx, problem.id, owner)) ctx.db.audit('visitor', 'problem.report', `problem ${problem.id}`);
  return ctx.redirect(`/p/${problem.id}?noted=1`, cookie);
}

function followPage(ctx) {
  const owner = ownerHash(ctx);
  const mine = new Set(owner ? followed(ctx.db, owner) : []);
  const warnings = myAlerts(ctx);
  return ctx.page(t.follow.title, html`
    <h1>${t.follow.title}</h1>
    <p>${t.follow.intro(RULES.showDays)}</p>
    ${ctx.query.has('saved') && html`<p class="notice" role="status">${t.follow.saved}</p>`}
    <h2>${t.follow.now}</h2>
    ${warnings.length ? html`<ul class="rows">${warnings.map((a) => html`<li><a href="/p/${a.problem_id}">
      <span class="tag">${t.services[a.service]}</span><span dir="auto">${a.title}</span></a></li>`)}</ul>`
      : empty('bell', mine.size ? t.follow.none : t.follow.notFollowing)}
    <form class="card" method="post" action="/follow">
      <fieldset><legend>${t.follow.choose}</legend>
        ${Object.entries(t.services).map(([key, label]) => html`<label class="choice pick"><input type="checkbox" name="service" value="${key}" ${mine.has(key) ? 'checked' : ''}> ${tile(key)}<span>${label}</span></label>`)}
      </fieldset>
      <p><button class="wide">${t.follow.save}</button></p>
    </form>`, { alerts: false });
}

function saveFollows(ctx) {
  const chosen = ctx.form.getAll('service').filter((s) => Object.hasOwn(t.services, s));
  const { owner, cookie } = identify(ctx);
  if (!ctx.allow('tap')) return tooMany(ctx);
  ctx.db.run('DELETE FROM follows WHERE owner_hash = ?', owner);
  for (const service of chosen) ctx.db.run('INSERT OR IGNORE INTO follows (owner_hash, service) VALUES (?,?)', owner, service);
  ctx.db.audit('visitor', 'follow.update');
  return ctx.redirect('/follow?saved=1', cookie);
}

function loadAttempt(db, id) {
  return db.get(`SELECT a.id, a.owner_hash, a.method_id, m.problem_id, m.steps, p.title, r.id AS result_id, r.status AS result_status
    FROM attempts a JOIN methods m ON m.id = a.method_id JOIN problems p ON p.id = m.problem_id
    LEFT JOIN results r ON r.attempt_id = a.id WHERE a.id = ?`, id);
}

function attemptPage(ctx, attempt, base, { error = null, values = {}, status = 200 } = {}) {
  const link = `/a/${ctx.db.attemptToken(attempt.id)}`;
  const problem = publicProblem(ctx.db, attempt.problem_id);
  const radio = (value, label) => html`<label class="choice pick"><input type="radio" name="outcome" value="${value}" required ${values.outcome === value ? 'checked' : ''}> ${label}</label>`;
  return ctx.page(t.attempt.title, html`
    <h1>${t.attempt.title}</h1>
    ${problem && html`<p><a href="/p/${problem.id}#m${attempt.method_id}" dir="auto">${problem.title}</a></p>`}
    <section class="card">
      <p class="saved">${icon('check')}${t.attempt.saved}</p>
      <p class="small">${t.attempt.linkHelp}</p>
      <p class="link-box" dir="ltr"><a href="${link}">${ctx.site}${link}</a></p>
    </section>
    ${errorBox(error)}
    ${attempt.result_id
      ? html`<p class="notice">${t.attempt.reported} ${attempt.result_status === 'pending' && t.attempt.pending}</p>`
      : html`<form class="card" method="post" action="${base}/result">
        <fieldset><legend>${t.attempt.question}</legend>
          ${radio('worked', t.attempt.worked)}${radio('partly', t.attempt.partly)}${radio('failed', t.attempt.failed)}
        </fieldset>
        <label for="days">${t.attempt.days}</label>
        <input id="days" name="days" type="number" min="0" max="365" inputmode="numeric" value="${values.days}">
        <p class="small">${t.attempt.daysHelp}</p>
        <label for="step">${t.attempt.step}</label>
        <select id="step" name="step"><option value="">${t.attempt.unsure}</option>${parseSteps(attempt.steps).map((s, i) => html`<option value="${i + 1}" ${values.step === String(i + 1) ? 'selected' : ''}>${t.attempt.stepOption(i + 1, s.text.length > 60 ? `${s.text.slice(0, 57)}…` : s.text)}</option>`)}</select>
        <label for="money">${t.attempt.money}</label>
        <select id="money" name="money"><option value="">${t.attempt.noMoney}</option>${Object.entries(t.attempt.ranges).map(([key, label]) => html`<option value="${key}" ${values.money === key ? 'selected' : ''}>${label}</option>`)}</select>
        <label for="different">${t.attempt.different}</label>
        <textarea id="different" name="different" rows="3" maxlength="${LIMITS.different}" dir="auto">${values.different}</textarea>
        <p class="small">${t.attempt.differentHelp}</p>
        <p><button class="wide">${t.attempt.send}</button></p>
      </form>`}`, { status, due: false });
}

function submitResult(ctx, attempt, base) {
  if (attempt.result_id) return ctx.redirect(base);
  const values = {
    outcome: ctx.form.get('outcome') ?? '',
    days: (ctx.form.get('days') ?? '').trim(),
    different: (ctx.form.get('different') ?? '').trim(),
    step: ctx.form.get('step') ?? '',
    money: ctx.form.get('money') ?? '',
  };
  const fail = (error) => attemptPage(ctx, attempt, base, { error, values, status: 400 });
  if (!['worked', 'partly', 'failed'].includes(values.outcome)) return fail({ message: t.errors.missing });
  const days = values.days === '' ? null : Number(values.days);
  if ((days === null && values.outcome !== 'failed') || (days !== null && !(Number.isInteger(days) && days >= 0 && days <= 365))) {
    return fail({ message: t.errors.days });
  }
  // A step or an amount only makes sense when something was solved.
  const solved = values.outcome !== 'failed';
  const step = solved && Number(values.step) >= 1 && Number(values.step) <= parseSteps(attempt.steps).length ? Math.floor(Number(values.step)) : null;
  const money = solved && Object.hasOwn(t.attempt.ranges, values.money) ? values.money : '';
  if (values.different.length > LIMITS.different) return fail({ message: t.errors.tooLong });
  const refused = textProblems({ different: values.different });
  if (refused) return fail(refused);

  if (!ctx.allow('send', `method ${attempt.method_id}`)) return attemptPage(ctx, attempt, base, { error: { message: t.errors.tooMany }, values, status: 429 });
  const resultId = Number(ctx.db.run(
    "INSERT INTO results (attempt_id, outcome, days, different, step, money, status, created_at) VALUES (?,?,?,?,?,?,'pending',?)",
    attempt.id, values.outcome, days, values.different, step, money, ctx.db.stamp()).lastInsertRowid);
  ctx.db.audit('visitor', 'result.submit', `result ${resultId}`);
  return ctx.redirect(base);
}

// A try can be opened by the browser that made it, or with its private link.
function ownedAttempt(ctx, id) {
  const attempt = loadAttempt(ctx.db, id);
  return attempt && attempt.owner_hash === ownerHash(ctx) ? attempt : null;
}

function linkedAttempt(ctx, token) {
  const id = Number(token.split('.')[0]);
  if (!Number.isInteger(id) || id < 1 || ctx.db.attemptToken(id) !== token) return null;
  return loadAttempt(ctx.db, id);
}

function mine(ctx) {
  const owner = ownerHash(ctx);
  const rows = owner ? ctx.db.all(`SELECT a.id, p.id AS problem_id, r.id AS result_id FROM attempts a
    JOIN methods m ON m.id = a.method_id JOIN problems p ON p.id = m.problem_id
    LEFT JOIN results r ON r.attempt_id = a.id WHERE a.owner_hash = ? ORDER BY a.id DESC`, owner) : [];
  return ctx.page(t.attempt.listTitle, html`
    <h1>${t.attempt.listTitle}</h1>
    ${rows.length ? html`<ul class="rows">${rows.map((r) => html`<li><a href="/mine/${r.id}">
      <span dir="auto">${publicProblem(ctx.db, r.problem_id)?.title ?? t.attempt.title}</span>
      <span class="tag">${r.result_id ? t.attempt.reported : t.attempt.question}</span></a></li>`)}</ul>`
      : empty('list', t.attempt.empty)}`, { due: false });
}

export function publicRoutes(ctx) {
  const { method, path } = ctx;
  let m;
  if (method === 'GET') {
    if (path === '/') return home(ctx);
    if (path === '/problems') return allProblems(ctx);
    if (path === '/search') return searchPage(ctx);
    if (path === '/start') return start(ctx);
    if (path === '/mine') return mine(ctx);
    if (path === '/who') return who(ctx);
    if (path === '/case') return casePage(ctx);
    if (path === '/follow') return followPage(ctx);
    if ((m = path.match(/^\/p\/(\d+)$/))) return problemPage(ctx, Number(m[1]));
  }
  if (method === 'POST') {
    if (path === '/match') return match(ctx);
    if (path === '/search') return liveSearch(ctx);
    if (path === '/new') return newProblem(ctx);
    if (path === '/problems') return submitProblem(ctx);
    if (path === '/try') return tryMethod(ctx);
    if (path === '/report') return report(ctx);
    if (path === '/result') return shareResult(ctx);
    if (path === '/follow') return saveFollows(ctx);
  }
  if ((m = path.match(/^\/p\/(\d+)\/share$/))) return share(ctx, Number(m[1]));
  if ((m = path.match(/^\/(mine|a)\/([\w.-]+?)(\/result)?$/))) {
    const [, kind, key, result] = m;
    const attempt = kind === 'mine' ? ownedAttempt(ctx, Number(key)) : linkedAttempt(ctx, key);
    if (!attempt) return ctx.notFound();
    const base = `/${kind}/${key}`;
    if (method === 'GET' && !result) return attemptPage(ctx, attempt, base);
    if (method === 'POST' && result) return submitResult(ctx, attempt, base);
  }
  return null;
}
