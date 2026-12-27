// Compares two states of the API as one version of the app sees them, and says what each change calls for.
import fs from 'fs';
import path from './path.js';
import { scan, check, findApps } from './core.js';
import { Laravel } from './laravel.js';
import { OpenApi } from './openapi.js';
import { DartClient } from './dart.js';
import { JsClient } from './js.js';
import { inGit, topOf, dateOf, atDate, mergeBase, tags, findVersion, releases, snapshot } from './git.js';

const under = (f, d) => f === d || f?.startsWith(d + '/');
const ep = (r) => `${r.method} ${r.path}`;
const at = (s, p) => { for (const k of p) { if (!s || s.k === 'any') return null; if (s.k === 'list') { if (k !== '[]' && !/^\d+$/.test(k)) return null; s = s.i; } else if (s.k === 'obj') s = k === '[]' ? null : s.f[k]?.s; else return null; } return s; };
const KIND = { obj: 'an object', list: 'a list', val: 'a single value' };

// Which folders are the API and which are the apps. Pages inside the API's own folder go live together with it.
function sides(roots) {
  const api = [], apps = [], files = roots.filter((r) => fs.statSync(r).isFile()); const dirs = roots.filter((r) => !files.includes(r));
  for (const r of dirs) for (const d of findApps(r)) { if (Laravel.detect(d)) api.push(d); else if ((DartClient.detect(d) || JsClient.detect(d)) && !api.some((a) => under(d, a))) apps.push(d); }
  if (!api.length) api.push(...(files.length ? files : dirs.flatMap((r) => OpenApi.findIn(r)).slice(0, 1))); else api.push(...files);
  return { api, apps: apps.filter((d) => !apps.some((o) => o !== d && under(o, d) && !DartClient.detect(d) && !fs.existsSync(path.join(d, 'src')))) };
}
const folder = (f) => (fs.existsSync(f) && fs.statSync(f).isFile() ? path.dirname(f) : f);
function past(f, c) { const file = fs.statSync(f).isFile(); const d = file ? path.dirname(f) : f; const s = snapshot(d, c); if (!s) return null; const p = file ? path.join(s, path.basename(f)) : s; return fs.existsSync(p) ? { path: p, from: s, to: d } : null; }

// What the old app needs from the API, now and at the time it was released.
export async function oldApp(cfg, version, opt = {}) {
  const s = sides(cfg.roots); const notes = []; if (!s.api.length) throw new Error('No Laravel API and no OpenAPI file was found. Add the folder or the file at the end of the command.');
  let apps = s.apps.filter((d) => !opt.app || path.basename(d) === opt.app); if (!apps.length) throw new Error('No app was found next to the API. Add the folder of the app at the end of the command.');
  const old = [], maps = []; let when = null, how = null; const known = new Set(), same = new Map();
  for (const d of apps) { if (!inGit(d)) { notes.push(`${path.basename(d)} is not in Git, so its old version cannot be read`); continue; } const v = findVersion(d, version); if (!v) { tags(d).slice(0, 8).forEach((t) => known.add(t)); notes.push(`${path.basename(d)} has no version "${version}"`); continue; } const p = past(d, v.commit); if (!p) continue; old.push(p); maps.push(p); same.set(topOf(d), v.commit); when = [when, dateOf(d, v.commit)].filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0]; how ??= v.how; }
  if (!old.length) throw new Error(`Version "${version}" was not found${known.size ? `. Tags: ${[...known].slice(0, 8).join(', ')}` : ''}. You can use a Git tag, a version from pubspec.yaml or package.json, a commit, or a date such as 2026-10-31.`);
  const then = []; for (const a of s.api) { const d = folder(a); if (!inGit(d)) { notes.push('The API is not in Git, so problems that the old app always had are listed too'); continue; } const c = opt.apiVersion ? findVersion(d, opt.apiVersion)?.commit : same.get(topOf(d)) ?? atDate(d, when); if (opt.apiVersion && !c) throw new Error(`API version "${opt.apiVersion}" was not found`); const p = c && past(a, c); if (p) { then.push(p); maps.push(p); } else notes.push('The API has no commit from that time, so problems that the old app always had are listed too'); }
  const files = old.map((o) => o.path); const keep = (g) => { const ok = (c) => files.some((f) => under(c.file, f)); g.calls = g.calls.filter(ok); for (const r of g.routes) if (r.calls) r.calls = r.calls.filter(ok); return g; };
  const now = keep(await scan({ ...cfg, roots: [...s.api, ...files] })); const was = then.length ? keep(await scan({ ...cfg, roots: [...then.map((t) => t.path), ...files] })) : null;
  return { version, how, when, notes: [...new Set(notes)], api: when, calls: now.calls.length, linked: now.calls.filter((c) => c.status === 'linked').length, unread: now.unresolved.filter((u) => files.some((f) => under(u.file, f))).length, baseline: !!was, endpoints: judge(was, now), home: home(maps) };
}
// The same for the latest released versions, when nobody says which ones people use. Equal findings are shown once, with their versions.
export async function oldApps(cfg, opt = {}) {
  const apps = sides(cfg.roots).apps.filter((d) => !opt.app || path.basename(d) === opt.app).filter(inGit); const lists = apps.map((d) => releases(d, opt.last ?? 3)).filter((l) => l.length).sort((a, b) => b.length - a.length); if (!lists.length) throw new Error('No released version was found in Git. Name one, such as a tag, a version from pubspec.yaml, a commit, or a date: api-call-map old-app 1.2.0');
  const runs = []; for (const v of lists[0]) runs.push({ name: v.name, r: await oldApp(cfg, v.name, opt) }); const E = new Map();
  for (const { name, r } of runs) for (const e of r.endpoints) {
    const x = E.get(e.endpoint) ?? E.set(e.endpoint, { ...e, breaks: [], look: [], refuses: undefined, used: [], verdict: 'code-only' }).get(e.endpoint); const h = (l, y) => { const f = l.find((z) => z.msg === y.msg); if (f) { if (!f.versions.includes(name)) f.versions.push(name); } else l.push({ ...y, file: y.file && r.home(y.file), versions: [name] }); };
    for (const b of e.breaks) h(x.breaks, b); for (const b of e.look) h(x.look, b); for (const b of e.refuses ?? []) h((x.refuses ??= []), b); x.used = [...new Set([...x.used, ...e.used.map(r.home)])]; x.at ??= e.at; if (RANK[e.verdict] < RANK[x.verdict]) x.verdict = e.verdict;
  }
  const f = runs[0].r; return { ...f, version: runs.map((x) => x.name).join(', '), versions: runs.map((x) => ({ name: x.name, how: x.r.how, when: x.r.when, calls: x.r.calls, linked: x.r.linked, breaks: x.r.endpoints.filter((e) => e.breaks.length).length })), notes: [...new Set(runs.flatMap((x) => x.r.notes))], home: (p) => p, endpoints: byRank([...E.values()]) };
}
// What the changes since another branch or commit break, for the apps as they are now.
export async function diff(cfg, ref) {
  const notes = [], maps = [], roots = []; let found = false;
  for (const r of cfg.roots) { const d = folder(r); const c = inGit(d) && mergeBase(d, ref); if (!c) { notes.push(`${path.basename(d)} has no "${ref}", so it is compared with itself`); roots.push(r); continue; } found = true; const p = past(r, c); if (p) { maps.push(p); roots.push(p.path); } }
  if (!found) throw new Error(`"${ref}" was not found in Git. Name a branch, tag or commit.`);
  const now = await scan(cfg); const was = await scan({ ...cfg, roots }); const h = home(maps); const id = (f) => [f.rule, h(f.file), f.key, f.endpoints[0]].join('|'); const a = check(was), b = check(now); const A = new Set(a.map(id)), B = new Set(b.map(id));
  const R = (g) => new Map(g.routes.map((r) => [ep(r), r])); const r0 = R(was), r1 = R(now);
  return { ref, notes, home: h, fresh: b.filter((f) => !A.has(id(f))), fixed: a.filter((f) => !B.has(id(f))), added: [...r1.keys()].filter((k) => !r0.has(k)), removed: [...r0.keys()].filter((k) => !r1.has(k)), changed: [...r1].filter(([k, r]) => r0.has(k)).map(([k, r]) => ({ endpoint: k, what: contract(r0.get(k), r), callers: [...new Set((r.calls ?? []).flatMap((c) => c.pages.map((p) => p.file)))] })).filter((x) => x.what.length) };
}
const home = (maps) => (f) => { const m = maps.find((x) => under(f, x.from)); return m ? path.join(m.to, f.slice(m.from.length + 1)) : f; };

function contract(a, b) {
  const out = []; const q0 = a.request?.f ?? {}, q1 = b.request?.f ?? {};
  for (const k in q1) { if (!q0[k] && !q1[k].soft) out.push(`takes new field "${k}"${q1[k].req ? ', required' : ''}`); else if (q0[k] && q1[k].req && !q0[k].req) out.push(`"${k}" is now required`); else if (q0[k]?.rule !== undefined && q1[k].rule !== undefined && q0[k].rule !== q1[k].rule) { const t = tighter(q0[k].rule, q1[k].rule); out.push(t ? `"${k}" ${t}` : `rule for "${k}" is looser`); }; }
  for (const k in q0) if (!q1[k] && !q0[k].soft && b.request && !b.request.open) out.push(`no longer takes "${k}"`);
  const w = (x, y, p, d) => { if (!x || !y || d > 4 || x.k === 'any' || y.k === 'any') return; if (x.k !== y.k) { out.push(`"${p || 'answer'}" was ${KIND[x.k]} and is now ${KIND[y.k]}`); return; } if (x.k === 'list') return w(x.i, y.i, p ? p + '[]' : '[]', d + 1); if (x.k !== 'obj') return; for (const k in x.f) { const n = p ? `${p}.${k}` : k; if (!y.f[k]) { if (!y.open) out.push(`no longer returns "${n}"`); } else w(x.f[k].s, y.f[k].s, n, d + 1); } for (const k in y.f) if (!x.f[k] && !x.open) out.push(`returns new field "${p ? `${p}.${k}` : k}"`); };
  w(a.response, b.response, '', 0); return out;
}

const short = (t) => (t.length > 110 ? t.slice(0, 107) + '...' : t);
// What a rule asks for that it did not ask for before. Null when it only became looser.
function tighter(a, b) {
  const A = a.split('|').filter(Boolean), B = b.split('|').filter(Boolean); const list = (l) => l.find((t) => /^(in|enum):/.test(t))?.replace(/^\w+:/, '').split(',').map((v) => v.trim()); const x = list(A), y = list(B); const out = [];
  if (x && y) { const gone = x.filter((v) => !y.includes(v)); if (gone.length) out.push(`no longer accepts ${gone.slice(0, 6).join(', ')}`); }
  const more = B.filter((t) => !A.includes(t) && !(x && y && /^(in|enum):/.test(t)) && !/^(nullable|string)/.test(t)); if (A.includes('nullable') && !B.includes('nullable')) out.push('may no longer be empty'); if (more.length) out.push(`has a new rule: ${more.join(', ')}`);
  return out.length ? short(out.join(' and ')) : null;
}
const RANK = { 'new-endpoint': 0, 'new-name': 1, 'keep-route': 2, 'same-endpoint': 3, check: 4, 'code-only': 5 };
const byRank = (l) => l.sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || a.endpoint.localeCompare(b.endpoint));
const BREAK = { 'no-route': 1, 'wrong-method': 1, 'missing-required': 1, 'missing-response-field': 1, 'type-mismatch': 1, shape: 1 };
function judge(was, now) {
  const E = new Map(); const get = (k) => E.get(k) ?? E.set(k, { endpoint: k, breaks: [], look: [], used: [] }).get(k); const id = (f) => [f.rule, f.file, f.line, f.key].join('|'); const before = new Set(was ? check(was).map(id) : []);
  const seen = new Set(); const put = (k, where, x) => { const s = k + where + x.msg; if (seen.has(s)) return; seen.add(s); get(k)[where].push(x); };
  for (const f of check(now)) {
    if (before.has(id(f))) continue; const x = { rule: f.rule, key: f.key, msg: f.msg, file: f.file, line: f.line };
    for (const k of f.endpoints) { if (f.rule === 'missing-response-field' && /fallback value/.test(f.msg)) put(k, 'look', { ...x, msg: `"${f.key}" is gone. The old app shows its fallback value instead` }); else if (BREAK[f.rule]) put(k, 'breaks', { ...x, ...advice(f, !!was) }); else if (f.rule === 'unknown-sent') put(k, 'look', { ...x, msg: `The old app sends "${f.key}", which the API now ignores` }); }
  }
  const pair = new Map(now.calls.map((c) => [`${c.file}|${c.line}|${c.url}`, c]));
  for (const c0 of was?.calls ?? []) {
    const c = pair.get(`${c0.file}|${c0.line}|${c0.url}`), a = c0.route, b = c?.route; if (!a || !b) continue; const k = ep(b); const w = { file: c.file, line: c.line };
    for (const x of c.reads) { const p = at(a.response, x.path), q = at(b.response, x.path); if (p && q && p.k !== q.k && KIND[p.k] && KIND[q.k] && !p.empty && !q.empty) put(k, 'breaks', { rule: 'shape', key: x.path.at(-1), file: x.file, line: x.line, msg: `"${x.path.join('.')}" was ${KIND[p.k]} and is now ${KIND[q.k]}`, fix: `Keep "${x.path.at(-1)}" as it was and return the new form under a new name`, kind: 'name' }); }
    if (a.request && b.request) for (const f in b.request.f) {
      const q0 = a.request.f[f], q1 = b.request.f[f]; const sent = c.send?.k === 'obj' && (c.send.f[f] || !c.send.open);
      if (q1.req && !q0?.req && (!sent || (b.request.prepared && !c.send.f[f])) && !seen.has(k + 'breaks' + `"${f}" is required, and the old app does not send it`)) put(k, 'look', { ...w, key: f, msg: `"${f}" is now required, and ${sent ? `the old app does not send it. The request changes the input before it is checked, so "${f}" may be filled in there` : `what the old app sends could not be read. If it does not send "${f}", this breaks`}` });
      const lit = c.send?.f?.[f]?.lit, set = (q) => q?.rule?.match(/(?:^|\|)(?:in|enum):([^|]+)/)?.[1].split(',').map((v) => v.trim()); const s1 = set(q1);
      if (lit != null && s1 && !s1.includes(lit) && (set(q0) ?? [lit]).includes(lit)) { put(k, 'breaks', { ...w, rule: 'value', key: f, msg: `The old app sends "${lit}" as "${f}", which is no longer accepted`, fix: `Keep accepting "${lit}"`, kind: 'field' }); continue; }
      const t = q0 && q1.rule !== undefined && q0.rule !== undefined ? tighter(q0.rule, q1.rule) : null; if (t && c.send?.k === 'obj' && !c.send.open && !c.send.f[f]) continue; // the old app does not send it
      if (t && !(q1.req && !q0.req && !c.send?.f?.[f])) put(k, 'look', { ...w, key: f, msg: `"${f}" ${t}. Check that what the old app sends still passes` });
    }
    const no = Object.keys(b.refuses ?? {}).filter((m) => !(m in (a.refuses ?? {}))); if (no.length) { get(k).refuses = no.map((m) => ({ msg: m, code: b.refuses[m] })); }
    if (a.code && b.code && a.code !== b.code) get(k).code = true;
  }
  for (const [k, e] of E) {
    const r = now.routes.find((x) => ep(x) === k); const cs = now.calls.filter((c) => (c.route ? ep(c.route) === k : `${c.method} ${c.url}` === k)); e.used = [...new Set(cs.flatMap((c) => c.pages.map((p) => p.file)))]; if (r) e.at = { file: r.handlerFile ?? r.file, line: r.handlerLine ?? r.line };
    const kinds = new Set(e.breaks.map((b) => b.kind)); e.verdict = kinds.has('new') || new Set(e.breaks.map((b) => b.key)).size > 4 ? 'new-endpoint' : kinds.has('name') ? 'new-name' : kinds.has('route') ? 'keep-route' : e.breaks.length ? 'same-endpoint' : e.look.length || e.refuses ? 'check' : 'code-only';
  }
  return byRank([...E.values()]);
}
function advice(f, was) {
  const other = f.msg.match(/sends "([^"]+)"|did you mean "([^"]+)"/); const o = other?.[1] ?? other?.[2];
  if (f.rule === 'no-route') return { msg: was ? 'This endpoint is gone' : 'The API has no such endpoint', fix: 'Keep the old route until this version is no longer used. It can call the new code', kind: 'route' };
  if (f.rule === 'wrong-method') return { msg: f.msg.replace(/^\S+ exists, but not/, 'It no longer works'), fix: 'Keep accepting the old method as well', kind: 'route' };
  if (f.rule === 'missing-required') return { msg: o ? `"${f.key}" is required. The old app sends "${o}"` : `"${f.key}" is required, and the old app does not send it`, fix: o ? `Accept "${o}" too` : `Make "${f.key}" optional and use a default. If there is no sensible default, make a new endpoint`, kind: 'field' };
  if (/is a list|that is a list/.test(f.msg)) return { msg: `The answer is now a list, and the old app reads "${f.key}" from it`, fix: 'Make a new endpoint for the new form', kind: 'new' };
  return { msg: `"${f.key}" is ${was ? 'no longer' : 'not'} returned, and the old app uses it`, fix: `Keep returning "${f.key}" next to the new fields`, kind: 'field' };
}
