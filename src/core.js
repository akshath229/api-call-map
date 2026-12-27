// Matches client calls to backend routes, then compares fields.
import fs from 'fs';
import path from './path.js';
import { initParsers, segs } from './ts.js';
import { Laravel } from './laravel.js';
import { OpenApi } from './openapi.js';
import { DartClient } from './dart.js';
import { JsClient } from './js.js';

const PREFIX = /^(api|v\d+)$/i;
const PACKAGE = /^\/(sanctum|oauth|broadcasting|livewire|telescope|horizon|_ignition|storage)\//; // routes that come from packages
const WRAPS = /^(data|status|success|ok|code|message|errors?|meta|results?|items|payload|response|content|pagination)$/i; // in a file, common names such as id are fields and not wrappers
const isParam = (s) => /^\{.*\}$/.test(s);
export async function scan(cfg) {
  await initParsers();
  const routes = [], calls = [], unresolved = [], apps = [];
  const isFile = (r) => fs.statSync(r).isFile(); const given = cfg.roots.filter(isFile); const folders = cfg.roots.filter((r) => !isFile(r)); cfg = { ...cfg, hosts: [...(cfg.hosts ?? [])] };
  const dirs = folders.flatMap((r) => findApps(r)); dirs.sort((a, b) => Laravel.detect(b) - Laravel.detect(a)); // the API first: clients are read with its response envelope in mind
  let specs = false;
  // The Laravel code itself is a better source than a file about it, so a file is only looked for when there is no such code.
  const readSpecs = () => {
    if (specs) return; specs = true; const auto = given.length || routes.length ? [] : [...new Set(folders.flatMap((r) => OpenApi.findIn(r)))]; const flatPath = (r) => `${r.method} ${r.path.replace(/\{[^}]*\}/g, '{}')}`; const have = new Set(routes.map(flatPath));
    for (const f of [...given, ...auto]) {
      const a = new OpenApi(f); let all; try { all = a.scan(); } catch (e) { if (given.includes(f)) throw new Error(`${path.relative(cfg.base, f)}: ${e.message}`); unresolved.push({ file: f, line: 1, why: `API file could not be read: ${e.message.split('\n')[0]}` }); continue; }
      const r = all.filter((x) => !have.has(flatPath(x))); const name = path.relative(cfg.base, f) || path.basename(f); for (const x of r) { x.app = name; have.add(flatPath(x)); } routes.push(...r); cfg.hosts.push(...a.hosts); unresolved.push(...a.unresolved); apps.push({ name, kind: 'OpenAPI', routes: r.length });
    }
    cfg.envelope = envelope(routes);
  };
  {
    for (const d of dirs) {
      if (!Laravel.detect(d)) readSpecs();
      const name = path.relative(cfg.base, d) || path.basename(d);
      if (Laravel.detect(d)) { const l = new Laravel(d); const r = l.scan(); for (const x of r) x.app = name; for (const x of r) if (x.request) x.request.shared = l.shared; for (const x of r) x.failKeys = l.failKeys; routes.push(...r); cfg.envelope = envelope(routes); unresolved.push(...l.unresolved); apps.push({ name, kind: 'Laravel', routes: r.length }); }
      if (DartClient.detect(d)) { const c = new DartClient(d, name, cfg); c.scan(); link(c, calls, unresolved); apps.push({ name, kind: 'Flutter/Dart', calls: c.calls.length }); }
      if (JsClient.detect(d)) { const c = new JsClient(d, name, { ...cfg, nested: dirs.filter((x) => JsClient.detect(x)) }); c.scan(); if (c.calls.length || c.unresolved.length) { link(c, calls, unresolved); apps.push({ name, kind: 'TypeScript/JavaScript', calls: c.calls.length }); } }
    }
  }
  readSpecs(); for (const c of calls) match(c, routes);
  return { base: cfg.base, envelope: cfg.envelope ?? [], routes, calls, unresolved, apps };
}
// Keys that wrap every answer, such as status and data.
function envelope(routes) { const n = {}; let t = 0; for (const r of routes) { const s = r.response; if (s.k !== 'obj') continue; t++; for (const k in s.f) n[k] = (n[k] ?? 0) + 1; } const file = routes.some((r) => r.spec); return Object.keys(n).filter((k) => n[k] >= 3 && n[k] > t * 0.15 && (!file || WRAPS.test(k))); }
function link(c, calls, unresolved) { for (const x of c.calls) { delete x.seen; if (c.isOwn?.(x)) x.own = true; x.usedBy = callers(x.info, 0, new Set()); x.pages = pages(c, x); x.runs = runs(c, x); } for (const x of c.calls) { for (const u of x.usedBy) delete u.info; delete x.info; } for (const x of c.calls) delete x.site; calls.push(...c.calls); unresolved.push(...c.unresolved); }
function callers(info, d, seen) { if (!info || d > 6 || seen.has(info)) return []; seen.add(info); const out = []; for (const x of info.callers?.values() ?? []) { out.push({ ...x, depth: d }); out.push(...callers(x.info, d + 1, seen)); } return out; }
// Every way a screen's code reaches a call, with what sets it off and the lines passed on the way.
function runs(c, call) {
  const ui = c.ui ?? {}, out = []; let left = 300;
  const go = (at, trail, seen) => {
    if (left-- < 0 || trail.length > 8) return; const s = at.site ?? {}; const t = [{ line: at.line, s, fn: at.fn }, ...trail]; const inUi = !!ui[at.file];
    let ups = at.info && !(inUi && s.t) ? [...(at.info.callers?.values() ?? [])].filter((x) => !seen.has(x.info ?? x) && (!inUi || x.file === at.file)) : [];
    if (inUi && !ups.length) { const any = (k) => t.some((x) => x.s[k]); out.push({ f: at.file, id: (at.info?.node ?? at.info?.sig)?.startIndex, fn: at.fn, t: s.t ?? (c.onLoad(at.fn, at.file) ? 'load' : 'action'), label: s.label, lines: t.map((x) => x.line), loop: any('loop'), timer: any('timer'), par: any('par') }); return; }
    for (const u of ups) go(u, t, new Set([...seen, at.info]));
  };
  go(call, [], new Set()); return out;
}
// Screens that end up making a call: UI files on the call chain, then the pages those parts are placed in.
function pages(c, call) {
  const ui = c.ui ?? {}; if (!c.importers) { c.importers = {}; for (const f in c.imports ?? {}) for (const s of c.imports[f]) { const t = c.resolve(f, s); if (t) (c.importers[t] ??= new Set()).add(f); } }
  const out = new Map(); const direct = new Set([call.file, ...call.usedBy.map((u) => u.file)].filter((f) => ui[f])); const held = {};
  if (!direct.size && c.holders) for (const h of c.holders(call)) { direct.add(h.file); held[h.file] = h.holder; }
  for (const f of direct) {
    if (ui[f] === 'page') { out.set(f, { file: f, page: true, holder: held[f] }); continue; }
    const q = [f], seen = new Set(q); let hit = false;
    while (q.length && seen.size < 400) { const x = q.shift(); for (const y of c.importers[x] ?? []) { if (seen.has(y) || !ui[y]) continue; seen.add(y); if (ui[y] === 'page') { hit = true; if (!out.has(y)) out.set(y, { file: y, page: true, via: f, holder: held[f] }); } else q.push(y); } }
    if (!hit) out.set(f, { file: f, page: false, holder: held[f] });
  }
  return [...out.values()];
}
export function findApps(dir, d = 0, out = []) {
  let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  const names = new Set(ents.map((e) => e.name)); const app = names.has('pubspec.yaml') || names.has('package.json') || names.has('composer.json');
  if (app) out.push(dir);
  if (d < 3 && (!app || (names.has('package.json') && /"workspaces"/.test(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))) || d === 0)) for (const e of ents) if (e.isDirectory() && !/^(node_modules|vendor|\.|build|dist|ios|android|public|storage)/.test(e.name)) findApps(path.join(dir, e.name), d + 1, out);
  // A package.json app that contains the other apps would scan their files twice.
  return out.filter((a, i) => out.indexOf(a) === i);
}
function score(cs, rs) {
  let opt = 0; for (let i = rs.length - 1; i >= 0 && /\?\}$/.test(rs[i]); i--) opt++;
  let best = -1;
  for (let L = rs.length - opt; L <= rs.length; L++) for (const [a, b] of [[cs, rs.slice(0, L)], [drop(cs), rs.slice(0, L)], [cs, drop(rs.slice(0, L))]]) {
    if (!a || !b || a.length !== b.length || !a.length) continue; let s = 1, ok = true;
    for (let i = 0; i < a.length; i++) { const x = a[i], y = b[i]; if (isParam(y)) s += x.includes('{}') ? 2 : 1; else if (x.toLowerCase() === y.toLowerCase()) s += 3; else if (x === '{}') { s += 0; ok = ok && a.length > 1; s -= 1; } else if (x.endsWith('{}') && x.length > 2 && x.slice(0, -2) === y) s += 2; else { ok = false; break; } }
    if (ok && a.some((x, i) => !isParam(b[i]) && x !== '{}')) best = Math.max(best, s);
  }
  return best;
}
const drop = (s) => { let i = 0; while (i < s.length - 1 && PREFIX.test(s[i])) i++; return i ? s.slice(i) : null; };
function match(c, routes) {
  if (c.own) { c.status = 'own'; return; }
  // Laravel accepts a POST that names another method, which file uploads rely on.
  const sp = c.spoof ?? c.send?.f?._method?.lit?.toUpperCase(); if (c.method === 'POST' && sp) c.method = sp; else if (c.method === 'POST' && c.send?.f?._method) c.method = '?';
  let best = -1, hits = [], other = new Set();
  for (const r of routes) { const s = Math.max(score(c.segs, (r.segs ??= segs(r.path))), r.alt ? score(c.segs, r.alt) : -1); if (s < 0) continue; const ok = c.method === '?' || r.method === c.method; if (!ok) { if (!c.segs.some((x, i) => /^[a-z_-]+$/i.test(x) && isParam(r.segs[i + r.segs.length - c.segs.length] ?? ''))) other.add(r.method); continue; } if (s > best) { best = s; hits = [r]; } else if (s === best) hits.push(r); }
  if (hits.length) {
    const h = hits[0]; const same = hits.every((x) => x.path === h.path || x.handler === h.handler); const guess = c.segs.some((x, i) => x === '{}') && !same;
    if (guess) { c.status = 'ambiguous'; c.may = hits; c.options = hits.slice(0, 5).map((x) => `${x.method} ${x.path}`); return; }
    if (c.method === '?') c.may = hits;
    c.status = 'linked'; c.route = h; (h.calls ??= []).push(c); return;
  }
  if (c.host) { c.status = 'external'; return; }
  // The start of this URL was held in a variable. When it is the end of longer routes, that variable holds the rest and not only a host.
  if (c.cut && !other.size) { const n = c.segs.length; const ends = routes.filter((r) => r.segs.length > n + 1 && (drop(r.segs) ?? r.segs).length > n && (r.alt ?? r.segs).length > n && c.segs.every((s, i) => { const x = r.segs[r.segs.length - n + i]; return isParam(x) ? s.includes('{}') : x === s; })); if (ends.length) { c.status = 'ambiguous'; c.may = ends; c.options = ends.slice(0, 5).map((x) => `${x.method} ${x.path}`); return; } }
  if (PACKAGE.test(c.url)) { c.status = 'package'; return; }
  c.status = other.size ? 'wrong-method' : 'no-route'; c.other = [...other];
}

// ---- checks ----------------------------------------------------------
const dots = (p, n) => p.slice(0, n + 1).join('.').replace(/\.?\[\]\.?/g, '[].').replace(/^\[\]\./, '');
const norm = (s) => s.toLowerCase().replace(/[_-]/g, '');
function near(k, list) {
  const a = norm(k); let best = null, bs = 0;
  for (const x of list) { const b = norm(x); let s = a === b ? 1 : a.length > 2 && b.length > 2 && (a.endsWith(b) || b.endsWith(a) || a.startsWith(b) || b.startsWith(a)) ? 0.8 : 1 - lev(a, b) / Math.max(a.length, b.length); if (s > bs) { bs = s; best = x; } }
  return bs >= 0.7 ? best : null;
}
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])); return d[a.length][b.length]; }
// Walks a read path through a response shape. Returns the missing key, or null when fine or unknown.
export function lookup(shape, p) {
  let s = shape;
  for (let i = 0; i < p.length; i++) {
    const k = p[i]; if (!s || s.k === 'any' || s.k === 'val') return null;
    if (s.k === 'list') { if (s.paged && i === 0 && /^(data|meta|links)$/.test(k)) { if (k !== 'data') return null; continue; } if (k === '[]') { s = s.i; continue; } if (/^\d+$/.test(k)) { s = s.i; continue; } return { key: k, at: i, list: true }; }
    if (k === '[]') return null; // iterating an object: could be a keyed map
    if (!s.f[k]) { if (i <= 1 && /^(errors?|message|exception)$/.test(k)) return null; // Laravel's own error answer
      if (s.open || (s.paged && /^(links|meta)$/.test(k))) return null; return { key: k, at: i, have: Object.keys(s.f), src: s.src, srcFile: s.srcFile, srcLine: s.srcLine }; }
    s = s.f[k].s;
  }
  return null;
}
function compareType(t, s, p, out, d = 0) {
  if (!t || !s || d > 5) return; if (t.k === 'list' && s.k === 'list') return compareType(t.i, s.i, p, out, d + 1); if (t.k !== 'obj' || s.k !== 'obj' || s.open) return;
  for (const k in t.f) { if (t.f[k].opt) continue; if (!s.f[k]) out.push({ key: k, path: [...p, k], type: t.src, file: t.f[k].file ?? t.srcFile, line: t.f[k].line, have: Object.keys(s.f), src: s.src }); else compareType(t.f[k].s, s.f[k].s, [...p, k], out, d + 1); }
}
export function check(g) {
  const out = new Map(); const add = (f) => { const k = f.group ?? f.rule + f.file + f.line + f.key; const o = out.get(k); if (o) { if (!o.endpoints.includes(f.endpoint)) o.endpoints.push(f.endpoint); if (f.group && !(o.also ??= []).some((x) => x.file === f.file && x.line === f.line) && (f.file !== o.file || f.line !== o.line)) o.also.push({ file: f.file, line: f.line }); } else out.set(k, { ...f, endpoints: [f.endpoint] }); };
  // An app that shares no route with this backend most likely talks to another one.
  const linked = {}; for (const c of g.calls) { if (c.own || c.status === 'external') continue; (linked[c.app] ??= [0, 0])[0]++; if (c.status === 'linked') linked[c.app][1]++; }
  for (const c of g.calls) {
    const at = { file: c.file, line: c.line, app: c.app, endpoint: `${c.method} ${c.url}` };
    if (c.status === 'own' || c.status === 'external') continue;
    if (linked[c.app][1] / linked[c.app][0] >= 0.2) {
      if (c.status === 'no-route') { add({ ...at, rule: 'no-route', level: c.partial ? 'warning' : 'error', key: c.url, msg: `No ${g.routes.some((r) => r.spec) ? 'endpoint in the API file' : 'backend route'} for ${c.method} ${c.url}${c.partial ? ' (the start of this URL could not be read)' : ''}` }); continue; }
      if (c.status === 'wrong-method') { const mb = c.method === 'POST' && c.hasBody && (!c.send || c.send.open); add({ ...at, rule: 'wrong-method', level: mb ? 'warning' : 'error', key: c.url, msg: `${c.url} exists, but not for ${c.method} (backend accepts ${c.other.join(', ')})${mb ? '. Fine if the body sets _method' : ''}` }); continue; }
    }
    if (c.status !== 'linked') continue; const r = c.route; at.endpoint = `${r.method} ${r.path}`; at.route = r;
    if (r.missingHandler) add({ rule: 'missing-handler', level: 'error', file: r.file, line: r.line, key: r.handler, endpoint: at.endpoint, msg: `Route points to ${r.handler}, which does not exist` });
    // sent fields
    const q = r.request; let s = c.send; if (s?.k === 'obj') { const f = {}; for (const k in s.f) f[k.replace(/\[.*\]$/, '')] = s.f[k]; s = { ...s, f: Object.assign(Object.create(null), f) }; } // images[] arrives as images
    if (q && s && s.k === 'obj') {
      const known = Object.keys(q.f); const unknown = q.open ? [] : Object.keys(s.f).filter((k) => !q.f[k] && !s.f[k].auto && !q.shared?.has(k) && !['_method', '_token'].includes(k) && !(k.endsWith('_confirmation') && q.f[k.replace(/_confirmation$/, '')]));
      if (!s.open && q.prepared !== true) for (const k of known) if (q.f[k].req && !new RegExp(`['"]${k}['"]|->${k}\\b`).test(q.prepared ?? '') && !s.f[k] && !c.query?.names.has(k) && !(c.query?.open && q.f[k].query)) { const hint = near(k, unknown); if (hint) unknown.splice(unknown.indexOf(hint), 1); add({ ...at, rule: 'missing-required', level: 'error', key: k, msg: `API requires "${k}", but it is not sent${hint ? ` (it sends "${hint}")` : ''}`, ref: `${q.src}`, refFile: q.srcFile, refLine: q.srcLine }); }
      if (!s.typed) for (const k of unknown) { const hint = near(k, known.filter((x) => !s.f[x])); add({ ...at, line: s.f[k].line && !s.src ? s.f[k].line : at.line, rule: 'unknown-sent', level: 'warning', key: k, msg: `Sends "${k}", which the API ${r.spec ? 'file does not list' : 'does not read'}${hint ? ` (did you mean "${hint}"?)` : ''}`, ref: q.src, refFile: q.srcFile, refLine: q.srcLine }); }
    }
    // read fields
    const bad = new Set();
    for (const x of c.reads) { const m = lookup(r.response, x.path); if (!m || r.failKeys?.has(m.key)) continue; if (c.twin?.route && !lookup(c.twin.route.response, x.path)) continue; // sent only when something went wrong
      // Code that tries several names for one thing is fine as long as one of them exists.
      if (c.reads.some((y) => y !== x && y.file === x.file && Math.abs(y.line - x.line) <= 3 && y.path.length === x.path.length && y.path.slice(0, -1).join() === x.path.slice(0, -1).join() && !lookup(r.response, y.path) && near(m.key, [y.path.at(-1)]))) continue; if (x.maybe || (m.at === 0 && x.path[0] === 'data' && c.mode === 'wrap')) continue; if (bad.has(x.path.slice(0, m.at + 1).join('.') + x.line)) continue; bad.add(x.path.slice(0, m.at + 1).join('.') + x.line); const hint = m.have && near(m.key, m.have); add({ ...at, file: x.file, line: x.line, rule: 'missing-response-field', group: r.spec ? `r ${at.endpoint} ${x.path.slice(0, m.at + 1).join('.')}` : undefined, level: x.soft || r.spec ? 'warning' : 'error', key: m.key, msg: r.spec ? (m.list ? `Reads "${dots(x.path, m.at)}", but the API file says this is a list` : `Reads "${dots(x.path, m.at)}", which the API file does not list${hint ? ` (did you mean "${hint}"?)` : ''}`) : m.list ? `Reads "${m.key}" from a response that is a list` : `Reads "${m.key}", which the API does not return${hint ? ` (did you mean "${hint}"?)` : m.have.length === 1 && m.have[0] === 'data' ? ' at this level (it is inside "data")' : ''}${x.soft ? '. The fallback value is always used' : ''}`, ref: m.src, refFile: m.srcFile, refLine: m.srcLine, via: x.model }); }
    if (c.type && !c.twin) { const miss = []; let rs = c.typeOff ? null : r.response; for (const k of c.typeAt ?? []) rs = rs?.k === 'obj' ? rs.f[k]?.s : null; compareType(c.type, rs, [], miss); for (const m of miss) { const hint = near(m.key, m.have); add({ ...at, file: m.file ?? c.file, line: m.line ?? c.line, rule: 'type-mismatch', level: 'warning', key: m.key, msg: `Type ${m.type ?? ''} expects "${m.key}", which the API ${r.spec ? 'file does not list' : 'does not return'}${hint ? ` (did you mean "${hint}"?)` : ''}`, ref: m.src }); } }
  }
  return [...out.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1) || a.file.localeCompare(b.file) || a.line - b.line);
}
