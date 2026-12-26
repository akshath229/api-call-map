// Shared by the client adapters.
import { segs, dict } from './ts.js';
export const HTTP_HINT = /(^|[._$])(dio|https?|axios|api|client|ky|got|rest|request|network)\w*$|(http|api|web|rest|network)_?(client|service|provider|helper|request|caller)?$|(Client|Http|Api|Dio)$/i;
export const VERB = new Set(['get', 'post', 'put', 'patch', 'delete']);
// Text with "{}" for each unknown part. Returns null when it says nothing about the path.
export function normUrl(raw, hosts = [], proxies = []) {
  if (raw != null) raw = unmark(raw);
  if (raw == null) return null;
  if (/^[A-Z][\w]*-[\w-]+$/.test(raw)) return null; // a header name
  raw = raw.replace(/\{\w+\}/g, '{}'); // generated clients keep the names
  let u = raw.replace(/[?#].*$/, '');
  const m = u.match(/^[a-z]+:\/\/([^/]*)(.*)$/i);
  let external = null;
  if (m) { external = m[1].includes('{}') ? null : m[1]; u = m[2]; }
  for (const p of proxies) if (u.startsWith(p)) { u = u.slice(p.length); external = null; break; }
  let s = segs(u);
  const before = s.length; while (s.length > 1 && s[0] === '{}') s = s.slice(1); // a base URL held in a variable
  // "{}orders" at the front is also a base URL
  if (s[0]?.startsWith('{}') && s[0].length > 2 && !raw.startsWith('/')) s[0] = s[0].slice(2);
  if (!s.length || s.every((x) => /^(api|v\d+)?\{\}$/i.test(x))) return null;
  const qs = raw.match(/\?(.*)$/)?.[1]; const query = qs === undefined ? (/\{\}$/.test(raw) ? { names: new Set(), open: true } : undefined) : { names: new Set([...qs.matchAll(/(?:^|&)([\w.-]+)(?:\[[^\]=]*\])?=/g)].map((x) => x[1])), open: /(^|&)\{\}|\}\{\}/.test(qs) };
  return { url: '/' + s.join('/'), query, segs: s, cut: before !== s.length, partial: before !== s.length && s.filter((x) => x !== '{}').length === 1, spoof: raw.match(/[?&]_method=(\w+)/)?.[1]?.toUpperCase(), host: external && !hosts.includes(external) && !/^(localhost|127\.|10\.|192\.168\.)/.test(external) ? external : null, tail: raw.endsWith('{}') && s.at(-1).endsWith('{}') && s.at(-1) !== '{}' };
}
// Parameters stay marked while a URL is built, so a function that only passes its URL on can be recognised.
export const mark = (n) => `\u0001${n}\u0001`;
export const unmark = (s) => s?.replace(/\u0001\w+\u0001/g, '{}') ?? null;
// Parameter names that choose an endpoint, unlike an id.
const PART = /^(name|type|kind|resource|resources|entity|endpoint|path|url|uri|model|module|action|section|suffix|route)$/i;
// True when a URL names something besides its unknown parts.
export const says = (raw) => !!normUrl(unmark(raw))?.segs.some((s) => !/^(api|v\d+)?(\{\})*$/i.test(s));
// The parameter that carries the URL, when nothing else in the text says which endpoint it is.
export function urlParam(raw, proxies = []) {
  const ms = [...(raw ?? '').matchAll(/\u0001(\w+)\u0001/g)]; if (!ms.length) return null; const u = normUrl(unmark(raw), [], proxies);
  if (u && u.segs.some((s) => !/^(api|v\d+)?(\{\})*$/i.test(s))) {
    const path = raw.replace(/\?.*$/, ''); const glued = path.match(/([^/])\u0001(\w+)\u0001$/); if (glued && !/^(q|qs|query\w*|search|params?|filters?|suffix)$/i.test(glued[2]) && (/[}\u0001]/.test(glued[1]) || PART.test(glued[2]))) return glued[2]; // `/project/${id}${endpoint}`
    return [...path.matchAll(/\/\u0001(\w+)\u0001/g)].map((m) => m[1]).find((n) => PART.test(n)) ?? null;
  }
  return ms.at(-1)[1];
}
export const BODY = /^(parameters|params|body|data|payload|fields|json|formData|formdata)$/;
// Method names that streams, timers, controllers and lists also have. On an unknown object they prove nothing.
export const COMMON = new Set('cancel add addAll remove close dispose show hide build call start stop pause resume reset clear forward reverse repeat animateTo jumpTo contains listen notifyListeners toString copyWith complete push pop of read watch select open next previous toggle update delete get set has then map where execute run send focus blur click emit on off abort'.split(' '));
export class ClientBase {
  constructor(root, app, cfg = {}) { this.root = root; this.app = app; this.cfg = cfg; this.calls = []; this.unresolved = []; this.trees = {}; this.fns = dict(); this.returns = dict(); this.callers = dict(); this.consts = dict(); this.templates = []; this.klass = dict(); }
  // Response wrapper classes: which envelope key a getter such as dataMap leads to.
  envKey(cls, prop) {
    const c = this.klass[cls]; const keys = this.cfg.envelope; if (!c || !keys?.length) return null; c.memo ??= dict(); if (prop in c.memo) return c.memo[prop];
    const seen = new Set(), hit = new Set(); const go = (n) => { if (seen.has(n) || !c.get[n]) return; seen.add(n); const t = c.get[n]; for (const k of keys) if (new RegExp(`\\b${k}\\b`).test(t)) hit.add(k); for (const m of t.matchAll(/\b_?\w+\b/g)) go(m[0]); };
    go(prop); for (const k of [...hit]) if (/status|success|code/i.test(k)) hit.delete(k); return (c.memo[prop] = hit.size === 1 && !/^(is|has)[A-Z]/.test(prop) ? [...hit][0] : null);
  }
  dataKey(cls) { for (const p in this.klass[cls]?.get ?? {}) if (/data/i.test(p)) { const k = this.envKey(cls, p); if (k && !/extra|err/i.test(k)) return k; } return null; }
  addFn(name, info) { (this.fns[name] ??= []).push(info); }
  // Who calls whom is stored per function, not per name: many stores have a method called "store".
  calledBy(info, from) { (info.callers ??= new Map()).set(`${from.file}:${from.fn}:${from.line}`, from); }
  uniq(name) { return this.fns[name]?.length === 1 ? this.fns[name][0] : null; }
  call(id, mk) { this.memo ??= {}; if (!(id in this.memo)) { const c = mk(); if (c) { c.id = id; c.reads ??= []; if (!c.template) this.calls.push(c); } this.memo[id] = c; } return this.memo[id]; }
  // A function that takes the URL as a parameter is a wrapper: each call to it is an API call.
  wrap(info, w) { if (!info || info.wrapper) return info?.wrapper?.call; const call = { app: this.app, template: true, reads: [], url: '?', segs: [], mode: w.mode, file: w.file, line: w.line }; info.wrapper = { cb: dict(), ...w, call }; this.templates.push(call); return call; }
  viaWrapper(info, id, mk) { const w = info?.wrapper; if (!w) return null; const c = this.call('w:' + id, () => { const x = mk(w); return x?.template ? x : x && { ...x, method: x.method ?? w.method, mode: w.mode, template_: w.call, type: x.type ?? w.call.type }; }); if (c?.type && !c.template) { const at = info.ret?.call === w.call ? info.ret : null; c.typeAt = at && !at.cls ? at.path : at?.cls ? [...at.path, this.dataKey(at.cls)].filter(Boolean) : null; c.typeOff = !at; } if (!c) return null; const r = info.ret; return r?.call === w.call ? { ...r, call: c } : r ? null : { call: c, path: [], stage: 'gone' }; }
  finish() { for (const c of this.calls) if (c.twin && !c.twin.reads.length) c.twin.reads = c.reads; for (const c of this.calls) { if (c.template_) { c.reads = [...c.template_.reads, ...c.reads]; delete c.template_; } } }
  // Each pass knows more than the one before, so what was read is worked out afresh.
  fresh() { for (const c of [...this.calls, ...this.templates]) { c.reads = []; c.seen = undefined; } }
  read(v, at) {
    if (!v || !v.path.length || !v.call) return;
    const key = v.path.join('.') + at.file + at.line;
    v.call.seen ??= new Set(); if (v.call.seen.has(key)) return; v.call.seen.add(key);
    v.call.reads.push({ path: v.path, wasUnknown: v.stage === 'resp', ...at });
  }
}
