// What looks unnecessary: fields the API ignores, answers nobody reads, endpoints nobody calls.
import { check } from './core.js';
import { flat, label } from './map.js';

const plain = (n) => n.replace(/\[\]/g, '').replace(/^\./, '');
const parent = (n) => n.split('.').slice(0, -1).join('.');

export function unused(g, envelope = []) {
  const ignored = check(g).filter((f) => f.rule === 'unknown-sent').map((f) => ({ field: f.key, endpoints: f.endpoints, file: f.file, line: f.line }));

  // Several methods can share one route line (any, match, PUT with PATCH). One caller is enough for all of them.
  const maybe = new Set(g.calls.flatMap((c) => c.may ?? [])); // a URL built at run time could be any of these
  const group = new Map();
  for (const r of g.routes) { if (!r.spec && !/^\/api(\/|$)/.test(r.path)) continue; const k = `${r.path} ${r.handler === 'closure' || r.handler === '?' ? r.line : r.handler}`; const x = group.get(k) ?? group.set(k, { methods: [], path: r.path, file: r.file, line: r.line, calls: 0 }).get(k); if (!x.methods.includes(r.method)) x.methods.push(r.method); x.calls += (r.calls?.length ?? 0) + (maybe.has(r) ? 1 : 0); }
  const uncalled = [...group.values()].filter((x) => !x.calls).map((x) => ({ endpoint: `${x.methods.length === 5 ? 'ANY' : x.methods.join('|')} ${x.path}`, file: x.file, line: x.line }));

  const unread = [];
  for (const r of g.routes) {
    if (!r.calls?.length) continue;
    const all = [...new Set(flat(r.response).map((x) => plain(label(x.p))))].filter((n) => !envelope.includes(n)); const leaf = all.filter((n) => !all.some((o) => o.startsWith(n + '.')));
    const reads = r.calls.map((c) => [...c.reads.map((x) => plain(label(x.path))), ...(c.type ? flat(c.type).map((x) => plain(label([...(c.typeAt ?? []), ...x.p]))) : [])]);
    // A caller that reads no single field passes the answer on as a whole, so nothing can be said about it.
    if (!reads.every((l) => l.some((n) => leaf.includes(n)))) continue;
    const used = new Set(reads.flat());
    const fields = leaf.filter((n) => {
      if ([...used].some((u) => u === n || u.startsWith(n + '.'))) return false;
      for (let p = parent(n); p; p = parent(p)) if (!envelope.includes(p) && used.has(p) && ![...used].some((u) => u.startsWith(p + '.'))) return false; // its parent went on as a whole
      return leaf.some((o) => o !== n && parent(o) === parent(n) && used.has(o)); // a neighbour is read, so this object is really looked at
    });
    if (fields.length) unread.push({ endpoint: `${r.method} ${r.path}`, resource: r.resource, fields, file: r.handlerFile ?? r.file, line: r.handlerLine ?? r.line });
  }
  return { ignored, unread, uncalled };
}
