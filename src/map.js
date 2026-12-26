// Builds the data for the visual map and puts it into one self-contained HTML file.
import fs from 'fs';
import path from './path.js';
import { fileURLToPath } from 'url';
import { check, lookup } from './core.js';

export function flat(s, pre = [], out = [], d = 0) {
  if (!s || d > 4) return out;
  if (s.k === 'list') return flat(s.i, [...pre, '[]'], out, d);
  if (s.k !== 'obj') return out;
  for (const k in s.f) { const v = s.f[k]; if (v.soft) continue; out.push({ p: [...pre, k], req: !!v.req, opt: !!v.opt }); flat(v.s, [...pre, k], out, d + 1); }
  return out;
}
const rank = (e) => (e.issues.some((i) => i.level === 'error' || i.lv === 'error') ? 0 : e.issues.length ? 1 : 2);
export const label = (p) => p.reduce((a, k) => (k === '[]' ? (a ? a + '[]' : '') : a ? `${a}.${k}` : k), '');
export function mapData(g, opts = {}) {
  const rel = (f) => (f ? path.relative(g.base, f) : ''); const apps = g.apps.filter((a) => a.calls !== undefined && (!opts.app || a.name === opts.app || a.name.split('/').pop() === opts.app)).map((a) => ({ name: a.name, kind: a.kind }));
  const ok = new Set(apps.map((a) => a.name)); const issues = check(g); const eps = []; const by = new Map();
  const ep = (key, mk) => { if (!by.has(key)) { by.set(key, eps.length); eps.push(mk()); } return eps[by.get(key)]; };
  for (const r of g.routes) {
    if (!r.calls?.some((c) => ok.has(c.app)) && !opts.all) continue;
    ep(`${r.method} ${r.path}`, () => ({ m: r.method, u: r.path, api: r.app, h: r.handler, hf: rel(r.handlerFile ?? r.file), hl: r.handlerLine ?? r.line, rq: r.request && { src: r.request.src, open: r.request.open, f: flat(r.request).map((x) => ({ n: label(x.p), req: x.req })) }, rs: { known: r.response.k !== 'any', empty: !!r.response.empty, open: !!(r.response.open || r.response.i?.open), src: r.resource, f: flat(r.response).map((x) => ({ n: label(x.p), opt: x.opt })) }, calls: [], issues: [] }));
  }
  for (const c of g.calls) {
    if (!ok.has(c.app) || c.status === 'external' || c.status === 'own') continue; const r = c.route;
    const e = r ? eps[by.get(`${r.method} ${r.path}`)] : ep(`${c.method} ${c.url}`, () => ({ m: c.method, u: c.url, bad: c.status, h: '', rq: null, rs: { f: [] }, calls: [], issues: [] })); if (!e) continue;
    const reads = {}; for (const x of c.reads) { if (r && lookup(r.response, x.path)) continue; const n = label(x.path); (reads[n] ??= []).push(`${rel(x.file)}:${x.line}`); }
    const chain = c.usedBy.map((u) => ({ fn: u.fn, f: rel(u.file), l: u.line, d: u.depth }));
    e.calls.push({ app: c.app, fn: c.fn, f: rel(c.file), l: c.line, sent: c.send?.k === 'obj' ? Object.keys(c.send.f) : c.hasBody ? null : [], open: !!c.send?.open, reads, types: c.type ? { src: c.type.src ?? c.type.i?.src, f: flat(c.type).map((x) => label(x.p)) } : null, chain, pages: c.pages.map((p) => ({ f: rel(p.file), page: p.page, via: rel(p.via), holder: p.holder })) });
  }
  for (const i of issues) if (!i.app || ok.has(i.app)) for (const k of i.endpoints) { const e = eps[by.get(k)]; if (e) e.issues.push({ lv: i.level, msg: i.msg, f: rel(i.file), l: i.line, key: i.key, rule: i.rule }); }
  const pages = sequences(g, ok, rel, (c) => { const r = c.route; return eps[by.get(r ? `${r.method} ${r.path}` : `${c.method} ${c.url}`)]; });
  eps.sort((a, b) => rank(a) - rank(b)); // problems first
  eps.forEach((e, i) => { e.id = i; }); for (const p of pages) for (const x of p.g) for (const y of x.items) { y.e = y.ep.id; delete y.ep; } eps.forEach((e) => delete e.id);
  return { apps, eps, pages, file: g.routes.some((r) => r.spec) && !g.apps.some((a) => a.kind === 'Laravel') || undefined, unread: g.unresolved.length, when: new Date().toISOString().slice(0, 10), title: opts.title ?? path.basename(g.base) };
}
// The order in which each screen's code calls the API, grouped by what sets the calls off.
export function sequences(g, ok, rel, epOf) {
  const P = new Map(); const less = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
  for (const c of g.calls) {
    if (!ok.has(c.app) || c.status === 'external' || c.status === 'own') continue; const ep = epOf(c); if (!ep) continue;
    for (const p of c.pages) {
      const o = P.get(p.file) ?? P.set(p.file, { f: rel(p.file), app: c.app, runs: [] }).get(p.file); const from = p.via ?? p.file; const rs = p.holder ? [] : c.runs.filter((r) => r.f === from);
      if (!rs.length) o.runs.push({ t: 'unknown', ep, fn: c.fn, lines: [c.line], own: 1 }); for (const r of rs) o.runs.push({ ...r, ep, via: p.via && rel(p.via), own: p.via ? 1 : 0, by: c.fn });
    }
  }
  const T = { load: 0, change: 1, action: 2, unknown: 3 };
  return [...P.values()].map((o) => {
    const G = new Map(); o.runs.sort((a, b) => T[a.t] - T[b.t] || a.own - b.own || (a.via ?? '').localeCompare(b.via ?? '') || less(a.lines, b.lines));
    for (const r of o.runs) {
      const k = r.t === 'action' ? `a:${r.via ?? ''}:${r.fn}:${r.label ?? ''}:${r.label ? r.lines[0] : r.id}` : r.t; const x = G.get(k) ?? G.set(k, { t: r.t, fn: r.t === 'action' ? r.fn : undefined, label: r.t === 'action' ? r.label : undefined, via: r.t === 'action' ? r.via : undefined, line: r.lines[0], items: [] }).get(k);
      let y = x.items.find((i) => i.ep === r.ep && i.via === r.via); if (!y) x.items.push((y = { ep: r.ep, n: 0, via: r.via, by: r.by ?? r.fn, seen: new Set() })); const s = r.lines[0]; // one line of this screen's code is one place
      if (!y.seen.has(s)) { y.seen.add(s); y.n++; } for (const f of ['loop', 'timer', 'par']) if (r[f]) y[f] = 1;
    }
    const gs = [...G.values()]; const nm = (x) => `${x.t}${x.via}${x.label ?? x.fn}`; for (const x of gs) { x.dup = gs.filter((y) => nm(y) === nm(x)).length > 1 || undefined; for (const y of x.items) delete y.seen; } return { f: o.f, app: o.app, g: [...G.values()] };
  });
}
export function mapHtml(data) {
  const t = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'map.html'), 'utf8');
  return t.replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' '));
}
