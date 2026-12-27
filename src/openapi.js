// Backend adapter: OpenAPI 3 and Swagger 2 files, in JSON or YAML. Works for every backend that can write one.
import fs from 'fs';
import path from './path.js';
import YAML from 'yaml';
import { walk, ANY, VAL, obj, dict, segs } from './ts.js';

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const NAME = /(openapi|swagger|api-?docs?|api-?spec|-api|^api)[^/]*\.(json|ya?ml)$/i;
const SPEC = /^\s*["']?(openapi|swagger)["']?\s*:\s*["']?[23]|"(openapi|swagger)"\s*:\s*"[23]/m;
const load = (f) => { const t = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); return { text: t, doc: /^\s*\{/.test(t) ? JSON.parse(t) : YAML.parse(t, { maxAliasCount: -1, logLevel: 'silent' }) }; };

export class OpenApi {
  constructor(file) { this.file = file; this.docs = dict(); this.refs = new Map(); this.unresolved = []; this.hosts = []; }
  // Files below a folder that look like an API description, the ones nearest to the top first.
  static findIn(dir) {
    return walk(dir).filter((f) => (NAME.test(path.basename(f)) || /(^|\/)(openapi|swagger)\/[^/]+\.(json|ya?ml)$/i.test(path.relative(dir, f))) && !/(^|\/)(tests?|fixtures?|examples?)\//i.test(path.relative(dir, f))).filter((f) => { try { return SPEC.test(fs.readFileSync(f, 'utf8')); } catch { return false; } }).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  }
  doc(f) { return (this.docs[f] ??= load(f)); }

  scan() {
    const { doc, text } = this.doc(this.file); if (!doc?.paths || !/^[23]/.test(String(doc.openapi ?? doc.swagger ?? ''))) throw new Error('This is not an OpenAPI 3 or Swagger 2 file');
    this.v2 = !doc.openapi; const at = { file: this.file, root: this.file };
    const bases = this.bases(doc); const out = []; this.index(text);
    for (const p in doc.paths) {
      if (!p.startsWith('/')) continue; const item = this.deref(doc.paths[p], at); if (!item.v) continue;
      for (const m of METHODS) {
        const op = item.v[m]; if (!op) continue; const base = this.base(op.servers ?? item.v.servers, bases[0]);
        const own = segs(p.replace(/\?.*$/, '')); const r = { method: m.toUpperCase(), path: '/' + [...segs(base), ...own].join('/'), file: this.file, line: this.lineOf(p, m), spec: true };
        if (base) r.alt = own; r.handler = `${op.tags?.[0] ?? 'Other'}@${op.operationId ?? `${m} ${p}`}`; r.handlerFile = r.file; r.handlerLine = r.line;
        r.request = this.request(op, item.v, item.at); r.request.src = 'API file'; r.request.srcFile = r.file; r.request.srcLine = r.line; this.response(op, r, item.at); out.push(r);
      }
    }
    return out;
  }
  // The path part of the server address, such as /api/v3.
  bases(doc) {
    if (this.v2) { if (doc.host) this.hosts.push(doc.host); return [(doc.basePath ?? '').replace(/\/$/, '')]; }
    return (doc.servers?.length ? doc.servers : [{ url: '' }]).map((s) => { const u = this.server(s); if (u.host) this.hosts.push(u.host); return u.base; });
  }
  server(s) { const u = String(s?.url ?? '').replace(/\{(\w+)\}/g, (m, k) => s.variables?.[k]?.default ?? m); const m = u.match(/^(?:https?:)?\/\/([^/]*)(.*)$/i); return { host: m?.[1], base: (m ? m[2] : u.startsWith('/') ? u : '').replace(/\/$/, '') }; }
  base(servers, other) { return servers?.length ? this.server(servers[0]).base : other; }

  // Line numbers come from the text, because the parsed data does not keep them.
  index(text) { this.keys = dict(); text.split('\n').forEach((l, i) => { const m = l.match(/^\s*["']?([^"'\s][^"']*?)["']?\s*:/); if (m) (this.keys[m[1]] ??= []).push(i + 1); }); }
  lineOf(p, m) { const a = this.keys[p]?.[0]; if (!a) return 1; return this.keys[m]?.find((l) => l > a) ?? a; }

  // ---- references ----------------------------------------------------
  deref(v, at, n = 0) {
    if (!v || typeof v !== 'object') return { v: null, at }; if (!v.$ref || n > 20) return { v: n > 20 ? null : v, at };
    const t = this.lookup(v.$ref, at); return t ? { ...this.deref(t.v, t.at, n + 1), key: t.key, name: t.name } : { v: null, at };
  }
  lookup(ref, at) {
    const [f, frag = ''] = String(ref).split('#'); let file = at.file; if (/^https?:/.test(f)) return null;
    if (f) { file = path.resolve(path.dirname(at.file), decodeURIComponent(f)); }
    let v; try { v = this.doc(file).doc; } catch { this.unresolved.push({ file: at.file, line: 1, why: 'referenced file could not be read', text: ref }); return null; }
    const ks = frag.split('/').slice(1).map((k) => decodeURIComponent(k).replace(/~1/g, '/').replace(/~0/g, '~')); for (const k of ks) { v = v?.[k]; }
    if (v === undefined) return null; return { v, at: { file }, key: `${file}#${ks.join('/')}`, name: ks.at(-1) ?? path.basename(file).replace(/\.\w+$/, '') };
  }

  // ---- schemas -------------------------------------------------------
  // side says who writes the value: "in" is sent to the API, "out" comes back from it.
  shape(s, at, side, d = 0) {
    if (s?.$ref) {
      const t = this.lookup(s.$ref, at); if (!t || d > 30) return ANY; const id = side + t.key; if (this.refs.has(id)) return this.refs.get(id);
      const hold = obj(); hold.busy = true; this.refs.set(id, hold); // a type may contain itself
      const r = this.shape(t.v, t.at, side, d + 1); if (r.k === 'obj') { Object.assign(hold, r, { src: t.name, srcFile: t.at.file, srcLine: this.keys[t.name]?.at(-1) ?? 1 }); delete hold.busy; return hold; }
      hold.open = true; delete hold.busy; this.refs.set(id, r); return r;
    }
    if (!s || typeof s !== 'object' || d > 30) return ANY;
    const types = [].concat(s.type ?? []).filter((t) => t !== 'null');
    if (s.allOf) {
      const o = obj(); for (const x of [...s.allOf, ...(s.properties ? [{ type: 'object', properties: s.properties, required: s.required }] : [])]) {
        if (!x.$ref && !x.properties && !x.allOf && !x.oneOf && !x.anyOf) { for (const k of x.required ?? []) if (o.f[k]) o.f[k] = { ...o.f[k], req: side === 'in', opt: false }; continue; } // only adds rules or a description
        const y = this.shape(x, at, side, d + 1); if (y.k !== 'obj') { if (s.allOf.length === 1) return y; o.open = true; continue; } if (y.busy) o.open = true; Object.assign(o.f, y.f); o.open ||= y.open; if (s.allOf.length === 1) o.src = y.src;
      }
      for (const k of s.required ?? []) if (o.f[k]) o.f[k] = { ...o.f[k], req: side === 'in', opt: false }; return o;
    }
    const any = s.oneOf ?? s.anyOf;
    if (any) {
      const xs = any.filter((x) => x?.type !== 'null' && !(x?.enum?.length === 1 && x.enum[0] === null)).map((x) => this.shape(x, at, side, d + 1)); if (!xs.length) return VAL; let o = xs.reduce(either);
      if (s.properties && o.k === 'obj') { const y = this.shape({ type: 'object', properties: s.properties, required: s.required }, at, side, d + 1); o = { ...o, f: dict({ ...o.f, ...y.f }) }; } return o;
    }
    if (types.length > 1) return ANY;
    if (types[0] === 'array' || s.items) return { k: 'list', i: s.items ? this.shape(s.items, at, side, d + 1) : ANY };
    if (s.properties) {
      const o = obj({}, s.additionalProperties === true || typeof s.additionalProperties === 'object' || !!s.patternProperties); const must = s.required && Array.isArray(s.required) ? new Set(s.required) : null;
      for (const k in s.properties) { const p = s.properties[k]; if (side === 'in' ? p?.readOnly : p?.writeOnly) { if (side === 'in') o.f[k] = { s: ANY, req: false, soft: true }; continue; } o.f[k] = { s: this.shape(p, at, side, d + 1), ...(side === 'in' && { rule: ruleOf(p) }), req: side === 'in' && !!must?.has(k) && p?.default === undefined, opt: side === 'out' && !!must && !must.has(k) }; }
      return o;
    }
    if (!types.length && !s.enum && !s.format) return ANY;
    return types[0] === 'object' ? ANY : VAL;
  }

  // ---- operations ----------------------------------------------------
  request(op, item, at) {
    const o = obj(); const ps = new Map(); for (const x of [...(item.parameters ?? []), ...(op.parameters ?? [])]) { const p = this.deref(x, at); if (p.v) ps.set(p.v.in + p.v.name, p); else o.open = true; }
    const body = (s, a) => { const b = this.shape(s, a, 'in'); if (b.k !== 'obj' || b.busy) o.open = true; else { for (const k in b.f) o.f[k] = b.f[k]; o.open ||= b.open; } };
    for (const { v: p, at: a } of ps.values()) {
      if (p.in === 'query' || p.in === 'formData') { const k = p.name.replace(/\[.*\]$/, ''); const s = p.schema ? this.shape(p.schema, a, 'in') : VAL; o.f[k] = { s, rule: ruleOf(p.schema ?? p), req: !!p.required && (p.schema ?? p).default === undefined, query: p.in === 'query' }; if (p.in === 'query' && s.k === 'obj' && p.style !== 'deepObject') { delete o.f[k]; Object.assign(o.f, s.f); o.open ||= s.open; } }
      else if (p.in === 'body') body(p.schema, a);
    }
    if (op.requestBody) { const b = this.deref(op.requestBody, at); const c = b.v && content(b.v.content); if (c?.schema) body(c.schema, b.at); else o.open = true; }
    return o;
  }
  response(op, r, at) {
    const ok = [], codes = Object.keys(op.responses ?? {}); const good = codes.filter((c) => /^2/.test(c)); r.failKeys = new Set(['detail']); // FastAPI, Django and .NET put errors there
    for (const c of codes) {
      const x = this.deref(op.responses[c], at); const isOk = good.length ? good.includes(c) : c === 'default'; const cs = x.v && (this.v2 ? (x.v.schema ? { 'application/json': { schema: x.v.schema } } : null) : x.v.content);
      if (!isOk) { const s = cs && content(cs)?.schema; const e = s && this.shape(s, x.at, 'out'); if (e?.k === 'obj') for (const k in e.f) r.failKeys.add(k); continue; }
      if (!x.v) { ok.push(ANY); continue; } if (!cs || !Object.keys(cs).length) { if (c !== '204' && c !== '205') ok.push({ k: 'val', empty: true }); continue; }
      const m = content(cs, true); if (!m?.schema) { ok.push(ANY); continue; } ok.push(this.shape(m.schema, x.at, 'out')); r.resource ??= this.named(m.schema, x.at);
    }
    // An answer without a described body is more often a gap in the file than an empty answer.
    const full = ok.filter((s) => !s.empty); r.response = full.length ? full.reduce(either) : ANY; if (r.response.busy) r.response = ANY;
    r.schemas = new Set(); const go = (s, d) => { if (!s || d > 3) return; if (s.src) r.schemas.add(s.src); if (s.k === 'list') go(s.i, d + 1); else if (s.k === 'obj') for (const k in s.f) go(s.f[k].s, d + 1); }; go(r.response, 0);
  }
  named(s, at, d = 0) { if (!s || d > 3) return undefined; if (s.$ref) return this.lookup(s.$ref, at)?.name; return this.named(s.items ?? (s.allOf?.length === 1 ? s.allOf[0] : null), at, d + 1); }
}
// The limits on a value, as text that can be compared.
const ruleOf = (p) => (!p || p.$ref ? undefined : ['type', 'format', 'enum', 'pattern', 'minimum', 'maximum', 'minLength', 'maxLength', 'nullable'].filter((k) => p[k] !== undefined).map((k) => (k === 'type' ? `${p[k]}` : `${k}:${p[k]}`)).join('|'));
function content(c, jsonOnly) { if (!c) return null; const ks = Object.keys(c); const k = ks.find((x) => /^application\/([\w.-]+\+)?json/i.test(x)) ?? ks.find((x) => x === '*/*') ?? (jsonOnly ? null : ks.find((x) => /form/i.test(x))); return k ? c[k] : null; }
// One of several shapes: a field counts as known when any of them has it, and as required when all of them need it.
function either(a, b) {
  if (a === b) return a; if (a.k !== b.k || a.k === 'any') return ANY; if (a.k === 'list') return { k: 'list', i: either(a.i, b.i) }; if (a.k !== 'obj') return a;
  const o = { k: 'obj', f: dict(), open: a.open || b.open || !!a.busy || !!b.busy };
  for (const k of new Set([...Object.keys(a.f), ...Object.keys(b.f)])) { const x = a.f[k], y = b.f[k]; o.f[k] = x && y ? { s: x.s === y.s ? x.s : x.s.k === y.s.k && x.s.k === 'val' ? VAL : ANY, req: x.req && y.req, opt: x.opt || y.opt } : { ...(x ?? y), req: false, opt: true }; }
  return o;
}
