// Client adapter: Dart and Flutter (Dio, package:http, Retrofit, and wrappers around them).
import fs from 'fs';
import path from './path.js';
import { parse, kids, line, find, walk, ANY, VAL, obj, dict } from './ts.js';
import { ClientBase, normUrl, VERB, HTTP_HINT, mark, urlParam, BODY, COMMON } from './client.js';

const lit = (n) => (n?.type === 'string_literal' ? n.text.replace(/^r?('''|"""|'|")|('''|"""|'|")$/g, '') : null);
const isSel = (n) => n.type === 'selector';
const TRANSPARENT = new Set(['unary_expression', 'await_expression', 'parenthesized_expression', 'argument', 'type_cast_expression', 'return_statement', 'function_expression_body', 'postfix_expression', 'expression_statement']);
// Splits a node's children into [primary, ...selectors] groups.
export function groups(n) {
  const out = [];
  for (const c of kids(n)) { if (isSel(c) && out.length) out.at(-1).push(c); else out.push([c]); }
  return out;
}
function sel(s) {
  const c = kids(s)[0]; if (!c) return {};
  if (c.type === 'argument_part') { const a = kids(c).find((x) => x.type === 'arguments'); return { args: a ? kids(a) : [], type: kids(c).find((x) => x.type === 'type_arguments') }; }
  const i = kids(c)[0]; if (!i) return {};
  if (i.type === 'index_selector') return { index: kids(i)[0] };
  return { prop: i.text };
}
const named = (args, ...names) => { for (const a of args) if (a.type === 'named_argument') { const l = kids(a)[0].text.replace(':', ''); if (names.includes(l)) return { nodes: kids(a).slice(1), host: a }; } return null; };
const positional = (args) => args.filter((a) => a.type === 'argument');

// Files given in an argument of their own, such as multipartFiles: [...], are sent as well.
const withFiles = (s, args) => (s?.k === 'obj' && args.some((a) => a.type === 'named_argument' && /^\w*(files?|multipart|attachments?)\w*\s*:/i.test(a.text)) ? { ...s, open: true } : s);
export class DartClient extends ClientBase {
  static detect(dir) { return fs.existsSync(path.join(dir, 'pubspec.yaml')); }
  site(n) {
    const s = {};
    for (let p = n.parent; p && p.type !== 'class_body' && p.type !== 'program'; p = p.parent) {
      if (/^(for_statement|while_statement|do_statement|for_element)$/.test(p.type)) s.loop = true;
      if (p.type === 'named_argument') { const k = kids(p)[0].text.replace(':', ''); if (/^on[A-Z]/.test(k)) { s.t ??= 'action'; s.label ??= k; } else if (k === 'future') s.t ??= 'load'; }
      if (p.type === 'arguments') { const a = p.parent?.parent; const b = a?.previousNamedSibling; const c = b?.previousNamedSibling; const f = (c?.text ?? '') + (b?.text ?? ''); if (/Timer\.periodic$/.test(f)) s.timer = true; else if (/Future\.wait$/.test(f)) s.par = true; else if (/\.(forEach|map)$/.test(f)) s.loop = true; }
    }
    return s;
  }
  onLoad(fn) { return !fn || /^(initState|didChangeDependencies|build|onInit|onReady)$/.test(fn); }
  // Blocs, cubits, notifiers and controllers are reached through events or providers, not direct calls.
  holders(call) {
    const top = new Set([call.info, ...call.usedBy.map((u) => u.info)].map((i) => i?.cls?.name).filter((n) => /(Bloc|Cubit|Notifier|Provider|Controller|ViewModel|Store)$/.test(n ?? ''))); const out = [];
    for (const n of top) { const re = new RegExp(`\\b(${n}|${n[0].toLowerCase()}${n.slice(1)}(Provider)?|${n.replace(/Notifier$/, '')}Provider)\\b`); for (const f in this.ui ?? {}) if (re.test(this.srcs[f])) out.push({ file: f, holder: n }); } return out;
  }
  resolve(from, spec) {
    if (this.pkg === undefined) this.pkg = fs.readFileSync(path.join(this.root, 'pubspec.yaml'), 'utf8').match(/^name:\s*['"]?(\w+)/m)?.[1];
    const x = spec.startsWith(`package:${this.pkg}/`) ? path.join(this.root, 'lib', spec.slice(`package:${this.pkg}/`.length)) : /^\w+:/.test(spec) ? null : path.resolve(path.dirname(from), spec); return x && this.trees[x] ? x : null;
  }
  scan() {
    this.files = walk(path.join(this.root, 'lib')).filter((f) => f.endsWith('.dart') && !/\.(g|freezed|gr|config|mocks)\.dart$/.test(f));
    this.classes = dict();
    for (const f of this.files) {
      const src = fs.readFileSync(f, 'utf8');
      this.imports ??= {}; for (const m of src.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) (this.imports[f] ??= []).push(m[1]);
      (this.srcs ??= {})[f] = src;
      if (/extends\s+\w*(Widget|State<|ConsumerState|GetView)/.test(src)) (this.ui ??= {})[f] = /(^|[\\/])(pages?|screens?|views?)[\\/]|_(page|screen|view)\.dart$/i.test(path.relative(this.root, f)) ? 'page' : 'part';
      const root = parse('dart', src); this.trees[f] = root; this.members(root, null, f);
    }
    this.handlers = dict(); for (const n in this.fns) for (const fn of this.fns[n]) if (/Bloc$/.test(fn.cls?.name ?? '') || /extends\s+Bloc</.test(fn.cls?.node.text.slice(0, 300) ?? '')) for (const t of fn.event ? [fn.event] : find(fn.sig, 'formal_parameter').map((p) => kids(p).find((k) => k.type === 'type_identifier')?.text)) if (t && this.classes[t]) (this.handlers[t] ??= []).push(fn);
    for (this.pass = 0; this.pass < 8; this.pass++) { const all = Object.values(this.fns).flat(); const count = () => all.map((f) => (f.ret ? 'r' + f.ret.path.join('.') + (f.ret.cls ?? '') + f.ret.stage : '') + (f.wrapper ? 'w' + Object.keys(f.wrapper.cb) : '') + Object.keys(f.cb ?? {})).join(); const n = count(); this.fresh(); for (const fn of all) this.evalFn(fn); if (this.pass && n === count()) break; }
    this.finish(); return this.calls;
  }
  members(n, cls, f) {
    const c = kids(n); let ann = null;
    for (let i = 0; i < c.length; i++) {
      const x = c[i];
      if (x.type === 'class_definition' || x.type === 'mixin_declaration' || x.type === 'extension_declaration') {
        const name = x.childForFieldName('name')?.text ?? kids(x).find((k) => /identifier/.test(k.type))?.text; const body = kids(x).find((k) => /body/.test(k.type));
        const info = { name, node: x, file: f, fields: dict(), ctors: dict() }; (this.classes[name] ??= []).push(info);
        if (body) this.members(body, info, f);
        const g = dict(); const strip = (s) => s.replace(/\/\/.*$/gm, ''); if (body) { const k = kids(body); k.forEach((m, i) => { if (m.type === 'method_signature' && k[i + 1]?.type === 'function_body') { const s = kids(m).at(-1); if (s.type === 'getter_signature') g[s.childForFieldName('name')?.text ?? kids(s).find((x) => x.type === 'identifier')?.text] = strip(k[i + 1].text); } }); } this.klass[name] = { get: g }; continue;
      }
      if (x.type === 'annotation') { ann = x; continue; }
      if (x.type === 'method_signature' || x.type === 'function_signature') {
        const s = x.type === 'method_signature' ? kids(x).find((k) => /signature$/.test(k.type)) ?? kids(x).at(-1) : x; const body = c[i + 1]?.type === 'function_body' ? c[i + 1] : null; if (body) i++;
        if (s.type === 'factory_constructor_signature' || s.type === 'constructor_signature') this.ctor(s, body, null, cls, f);
        else if (s.type === 'function_signature' || s.type === 'getter_signature') this.addFn(s.childForFieldName('name')?.text ?? kids(s).find((k) => k.type === 'identifier')?.text, { sig: s, body, cls, file: f });
      } else if (x.type === 'declaration') {
        const s = kids(x).find((k) => /signature$/.test(k.type));
        if (s?.type === 'function_signature' && ann) this.retrofit(ann, s, f);
        else if (s && /constructor/.test(s.type)) this.ctor(s, null, kids(x).find((k) => k.type === 'initializers'), cls, f);
        this.fields(x, cls);
        this.constants(x, cls);
      } else this.constants(x, cls);
      ann = null;
    }
  }
  fields(x, cls) { if (!cls) return; const t = kids(x).find((k) => k.type === 'type_identifier')?.text; for (const i of find(x, 'initialized_identifier')) cls.fields[kids(i)[0].text] = { type: t }; if (t && !find(x, 'initialized_identifier').length) for (const i of find(x, ['static_final_declaration'])) cls.fields[kids(i)[0].text] = { type: t }; }
  constants(x, cls) { for (const d of find(x, ['static_final_declaration', 'initialized_identifier', 'initialized_variable_definition'], [], ['function_body'])) { const k = kids(d).filter((q) => !/builtin|type_/.test(q.type)); if (k.length < 2 || k[0].type !== 'identifier') continue; const e = { node: d, group: k.slice(1), cls }; if (cls) this.consts[`${cls.name}.${k[0].text}`] = e; else this.consts[k[0].text] = e; } }
  ctor(s, body, init, cls, f) {
    // Bloc handlers written inline: on<Event>((event, emit) async { ... })
    if (cls && body && /\bon<\w+>\(/.test(body.text)) for (const st of [body, ...find(body, ['expression_statement', 'block'])]) for (const g of groups(st)) {
      if (g[0].text !== 'on' || !g[1]) continue; const a = sel(g[1]); const ev = a.type?.text.slice(1, -1); const fx = a.args && positional(a.args)[0]; const c = fx && kids(fx)[0]; if (!ev || c?.type !== 'function_expression') continue;
      const name = `on<${ev}>`; if (this.fns[name]?.some((x) => x.cls === cls)) continue; this.addFn(name, { sig: c, body: c.childForFieldName('body'), cls, file: f, name, event: ev });
    }
    if (!cls) return; const ids = kids(s).filter((k) => k.type === 'identifier'); if (ids.length < 2) return;
    const p = find(s, 'formal_parameter')[0]; if (!p) return;
    cls.ctors[ids[1].text] = { param: this.pname(p), body: body ?? init, file: f, cls };
  }
  pname(p) { return p.childForFieldName('name')?.text ?? kids(p).filter((k) => k.type === 'identifier').at(-1)?.text; }

  // ---- strings -------------------------------------------------------
  // Resolves a [primary, ...selectors] group to text with {} for unknown parts.
  text(g, ctx, d = 0) {
    if (!g?.length || d > 6) return null; const n = g[0];
    if (n.type === 'string_literal' && g.length === 1) {
      const subs = find(n, 'template_substitution'); let t = n.text, out = '', pos = n.startIndex;
      for (const s of subs) { out += t.slice(pos - n.startIndex, s.startIndex - n.startIndex); const inner = groups(s)[0]; let v = null; if (inner) { if (inner[0].type === 'identifier_dollar_escaped') v = this.ident(inner[0].text, ctx, d + 1); else v = this.text(inner, ctx, d + 1); } out += v ?? '{}'; pos = s.endIndex; }
      out += t.slice(pos - n.startIndex);
      return out.replace(/^r?('''|"""|'|")/, '').replace(/('''|"""|'|")$/, '').replace(/['"]\s*\n\s*['"]/g, '');
    }
    if (n.type === 'additive_expression' && g.length === 1) { const gs = groups(n).filter((x) => x[0].type !== 'additive_operator'); const ps = gs.map((x) => this.text(x, ctx, d + 1)); return ps.some((p) => p && p !== '{}') ? ps.map((p) => p ?? '{}').join('') : null; }
    if (n.type === 'parenthesized_expression' && g.length === 1) return this.text(groups(n)[0], ctx, d + 1);
    if (n.type === 'conditional_expression' && g.length === 1) { const p = groups(n); return this.text(p[p.length === 3 ? 1 + (ctx.pick ?? 0) : p.length - 2 + (ctx.pick ?? 0)], ctx, d + 1); }
    if (n.type === 'if_null_expression' && g.length === 1) { const ts = groups(n).map((x) => this.text(x, ctx, d + 1)).filter(Boolean); return ts.find((t) => !/^\u0001\w+\u0001$/.test(t)) ?? ts[0] ?? null; }
    if (n.type === 'identifier') {
      if (g.length === 1) return this.ident(n.text, ctx, d + 1);
      const a = sel(g[1]), b = g[2] && sel(g[2]);
      if (a.args && /^(Uri)$/.test(n.text)) return this.text(groups(positional(a.args)[0] ?? n)[0], ctx, d + 1);
      if (n.text === 'Uri' && b?.args) { const p = positional(b.args); if (a.prop === 'parse' || a.prop === 'tryParse') return p[0] && this.text(groups(p[0])[0], ctx, d + 1); if (/^https?$/.test(a.prop)) return p[1] && this.text(groups(p[1])[0], ctx, d + 1); }
      if (a.prop && g.length === 2) return this.konst(`${n.text}.${a.prop}`, ctx, d + 1);
      if (a.prop && b?.args && g.length === 3) { const fn = (this.fns[a.prop] ?? []).find((x) => x.cls?.name === n.text); if (fn) return this.fnText(fn, d + 1); }
      if (a.args && g.length === 2) { const fn = this.uniq(n.text); if (fn) return this.fnText(fn, d + 1); }
    }
    return null;
  }
  fnText(fn, d) { if (!fn.body) return null; const r = find(fn.body, 'return_statement'); const g = r.length === 1 ? groups(r[0])[0] : !r.length ? groups(fn.body)[0] : null; return g && g[0].type !== 'block' ? this.text(g, { cls: fn.cls, vars: {} }, d) : null; }
  konst(k, ctx, d) { const e = this.consts[k]; return e ? this.text(e.group, { cls: e.cls, vars: {} }, d) : null; }
  ident(name, ctx, d) { if (ctx.vars?.[name]) return this.text(ctx.vars[name], { ...ctx, vars: { ...ctx.vars, [name]: null } }, d); return (ctx.fn?.sig && ctx.fn.sig.type === 'function_signature' && this.params(ctx.fn).includes(name) ? mark(name) : null) ?? (ctx.cls && this.konst(`${ctx.cls.name}.${name}`, ctx, d)) ?? this.konst(name, ctx, d); }
  params(fn) { return (fn.params ??= find(fn.sig, 'formal_parameter').map((p) => this.pname(p))); }

  // ---- payloads ------------------------------------------------------
  payload(g, ctx, d = 0) {
    if (!g?.length || d > 6) return null; const n = g[0];
    if (n.type === 'set_or_map_literal' && g.length === 1) {
      const o = obj();
      for (const c of kids(n)) {
        if (/type_arguments/.test(c.type)) continue;
        const pairs = c.type === 'pair' ? [c] : c.type === 'if_element' ? find(c, 'pair') : null;
        if (!pairs?.length) { o.open = true; continue; }
        for (const p of pairs) { const k = lit(kids(p)[0]); if (k === null || k.includes('$')) { o.open = true; continue; } const vg = groups(p)[1]; o.f[k] = { lit: lit(kids(p)[1]), s: vg?.[0].type === 'set_or_map_literal' && vg.length === 1 ? this.payload(vg, ctx, d + 1) ?? ANY : ANY, opt: c.type === 'if_element', line: line(p) }; }
      }
      return o;
    }
    if (n.type === 'identifier') {
      if (g.length === 1) { const v = ctx.vars?.[n.text]; if (v) { const s = this.payload(v, { ...ctx, vars: { ...ctx.vars, [n.text]: null } }, d + 1); if (s && ctx.fn?.body) { const t = ctx.fn.body.text; if (new RegExp(`\\b${n.text}\\.(addAll|putIfAbsent|remove)`).test(t)) s.open = true; for (const m of t.matchAll(new RegExp(`\\b${n.text}\\[(?:['"](\\w+)['"]|[^\\]]+)\\]\\s*=[^=]`, 'g'))) if (m[1]) s.f[m[1]] ??= { s: ANY, opt: true }; else s.open = true; } return s; } return null; }
      const a = sel(g[1]), b = g[2] && sel(g[2]);
      if (n.text === 'jsonEncode' && a.args) return this.payload(groups(positional(a.args)[0] ?? n)[0], ctx, d + 1);
      if ((n.text === 'json' && a.prop === 'encode') || (n.text === 'FormData' && a.prop === 'fromMap')) return b?.args && this.payload(groups(positional(b.args)[0] ?? n)[0], ctx, d + 1);
      const lastp = g.length > 2 && sel(g.at(-2)).prop;
      if (/^(toJson|toMap)$/.test(lastp)) { const t = g.length === 3 ? this.typeOf(n.text, ctx) : /^[A-Z]/.test(n.text) && g.length === 4 ? n.text : null; return this.toJson(t, d + 1); }
    }
    return null;
  }
  toJson(t, d) { const c = t && this.classes[t]?.length === 1 && this.classes[t][0]; if (!c) return null; const fn = ['toJson', 'toMap'].flatMap((k) => this.fns[k] ?? []).find((x) => x.cls === c); if (!fn?.body) return null; const r = find(fn.body, 'return_statement'); const g = r.length === 1 ? groups(r[0])[0] : r.length ? null : groups(fn.body)[0]; const ctx = this.ctx(fn); const s = g && this.payload(g, ctx, d); if (s) s.src = `${t}.toJson`; return s; }
  typeOf(name, ctx) { const p = ctx.fn && find(ctx.fn.sig, 'formal_parameter').find((x) => this.pname(x) === name); if (p) return kids(p).find((k) => k.type === 'type_identifier')?.text; const v = ctx.vars?.[name]; if (v?.[0].type === 'identifier' && /^[A-Z]/.test(v[0].text)) return v[0].text; const ta = v?.map((x) => (isSel(x) ? sel(x).type?.text.slice(1, -1) : null)).filter(Boolean).at(-1); if (ta) return ta; const lt = ctx.fn?.body && ctx.fn.body.text.match(new RegExp(`\\b([A-Z]\\w*)\\??\\s+${name}\\s*[=;]`)); if (lt) return lt[1]; return ctx.cls?.fields[name]?.type; }
  ctx(fn) { if (fn.ctx) return fn.ctx; const vars = dict(); if (fn.body) for (const d of find(fn.body, 'initialized_variable_definition')) { const k = d.childForFieldName('name'); const i = d.namedChildren.findIndex((x) => x && k && x.id === k.id); const g = d.namedChildren.slice(i + 1).filter((x) => x && x.type !== 'comment'); if (k && g.length) vars[k.text] = k.text in vars ? null : [g[0], ...g.slice(1).filter(isSel)]; } return (fn.ctx = { vars, cls: fn.cls, fn }); }

  // ---- calls ---------------------------------------------------------
  retrofit(ann, s, f) {
    const verb = ann.childForFieldName('name')?.text; if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(verb)) return;
    const a = kids(kids(ann).find((k) => k.type === 'arguments') ?? s)[0]; const raw = a && lit(kids(a)[0]); const u = normUrl(raw?.replace(/\{\w+\}/g, '{}')); const name = s.childForFieldName('name').text;
    if (!u) { this.unresolved.push({ file: f, line: line(ann), why: 'Retrofit path is not a plain string' }); return; }
    const ret = kids(kids(s).find((k) => k.type === 'type_arguments') ?? { namedChildren: [] }); const tx = ret[0]?.text; let model = tx, list = false;
    if (tx === 'List' || tx === 'HttpResponse') { model = kids(ret[1])[0]?.text; list = tx === 'List'; }
    const bp = find(s, 'formal_parameter').find((p) => /@Body\(/.test(p.text));
    const inf = { sig: s, body: null, file: f, retro: { model, list, bodyType: bp && kids(bp).find((k) => k.type === 'type_identifier')?.text, call: { app: this.app, method: verb, ...u, file: f, line: line(ann), fn: name, send: null } } }; inf.retro.call.info = inf; this.addFn(name, inf);
  }
  isParam(a, ctx) { return ctx.fn.sig?.type === 'function_signature' && find(ctx.fn.sig, 'formal_parameter').some((x) => this.pname(x) === a.text); }
  tryCall(g, i, ctx) {
    // g[i] is the selector with arguments. Returns a call or null.
    const mr = this.multipart(g, i, ctx); if (mr) return mr;
    const args = sel(g[i]).args; const prev = i > 1 ? sel(g[i - 1]).prop : null; let verb = i === 1 ? g[0].text : prev;
    if (!VERB.has(verb)) return null;
    const recv = i === 1 ? '' : g.slice(0, i - 1).map((x) => x.text).join('').replace(/\(.*\)$/s, ''); const p = positional(args); if (!p.length) return null;
    const type = i === 2 ? this.typeOf(g[0].text, ctx) : null;
    const hinted = i > 1 && (HTTP_HINT.test(recv) || HTTP_HINT.test(type ?? '') || /^(dio|_dio)$/i.test(type ?? ''));
    const tg = groups(p[0])[0]; const raw = this.text(tg, ctx);
    if (i > 1 && !hinted) return null;
    if (i === 1 && (raw === null ? !(this.fns[verb] && this.isParam(p[0], ctx)) : !(this.fns[verb] || raw.includes('/')))) return null;
    const at = { file: ctx.fn.file, line: line(g[i]) };
    const up = urlParam(raw); if (up) return this.wrapper(up, raw, verb.toUpperCase(), at, ctx);
    const u = normUrl(raw, this.cfg.hosts);
    if (false) {
      const ps = find(ctx.fn.sig, 'formal_parameter').filter((x) => !/^\{/.test(x.parent.text)); const id = p[0].text.match(/^(?:Uri\.parse\()?['"]?(?:\$\{?\w+\}?\/?)?\$?\{?(\w+)\}?['"]?\)?$/)?.[1]; const idx = ps.findIndex((x) => this.pname(x) === id);
      if (idx >= 0) return this.wrap(ctx.fn.sig.childForFieldName('name')?.text, { idx, method: verb.toUpperCase(), ...at });
    }
    if (!u) { this.unresolved.push({ ...at, method: verb.toUpperCase(), why: 'URL is built at runtime', text: p[0].text.slice(0, 80) }); return null; }
    const body = named(args, 'data', 'body', 'json', 'payload'); let bg = body ? groups(body.host).slice(1)[0] : verb !== 'get' && p[1] ? groups(p[1])[0] : null;
    return { app: this.app, method: verb.toUpperCase(), ...u, ...at, fn: ctx.fn.sig?.childForFieldName('name')?.text, info: ctx.fn, site: this.site(g[i]), send: withFiles(bg ? this.payload(bg, ctx) : null, args), hasBody: !!bg, dioLike: /dio/i.test(recv + (type ?? '')) };
  }

  wrapper(param, raw, method, at, ctx, more = []) {
    const t = ctx.fn.body?.text ?? ''; const adds = [...t.matchAll(/\b\w+\[['"](\w+)['"]\]\s*=[^=]/g)].map((m) => m[1]);
    return this.wrap(ctx.fn, { param, idx: this.params(ctx.fn).indexOf(param), raw, method: adds.includes('_method') ? '?' : method, body: this.params(ctx.fn).find((p) => BODY.test(p)), bodyIdx: this.params(ctx.fn).findIndex((p) => BODY.test(p)), adds: [...adds, ...more], ...at });
  }
  multipart(g, i, ctx) {
    const nm = i === 1 ? g[0].text : sel(g[i - 1]).prop; if (!/^(MultipartRequest|Request)$/.test(nm)) return null; const p = positional(sel(g[i]).args); const verb = p[0] && lit(kids(p[0])[0]); if (!verb || !p[1]) return null;
    const raw = this.text(groups(p[1])[0], ctx); const at = { file: ctx.fn.file, line: line(g[i]) }; const up = urlParam(raw); if (up) return this.wrapper(up, raw, verb.toUpperCase(), at, ctx);
    const u = normUrl(raw, this.cfg.hosts); if (!u) { this.unresolved.push({ ...at, method: verb, why: 'URL is built at runtime', text: p[1].text.slice(0, 80) }); return null; }
    return { app: this.app, method: verb.toUpperCase(), ...u, ...at, fn: ctx.name, info: ctx.fn, site: this.site(g[i]), send: null, hasBody: true };
  }
  // A call to a wrapper, with its own URL and body put in place.
  through(w, args, node, ctx) {
    const byName = (k) => { const a = named(args, k); return a && a.nodes; }; const pick = (k, idx) => byName(k) ?? (idx >= 0 && positional(args)[idx] ? groups(positional(args)[idx])[0] : null);
    const ug = pick(w.param, w.idx); const t = ug && this.text(ug, ctx); const at = { file: ctx.fn.file, line: line(node) }; if (!t) { if (ug) this.unresolved.push({ ...at, method: w.method, why: 'URL is built at runtime', text: ug.map((x) => x.text).join('').slice(0, 80) }); return null; }
    const raw = w.raw.split(mark(w.param)).join(t).replace(/\u0001(\w+)\u0001/g, (m, k) => (t.includes(m) ? m : '{}')); const up = urlParam(raw); if (up) return this.wrapper(up, raw, w.method, at, ctx, w.adds);
    const u = normUrl(raw, this.cfg.hosts); if (!u) return null; const bg = w.body && pick(w.body, w.bodyIdx); let send = bg ? this.payload(bg, ctx) : w.body ? obj() : null; if (send) for (const fk of ['file', 'files', 'fileArrays', 'images']) { const fg = byName(fk); if (!fg) continue; const fm = this.payload(fg, ctx); if (fm) send = { ...send, f: dict({ ...send.f, ...fm.f }), open: send.open || fm.open }; else send = { ...send, open: true }; } if (send) { send = { ...send, f: dict(send.f) }; for (const k of w.adds ?? []) send.f[k] ??= { s: ANY, auto: true }; }
    return { app: this.app, ...u, ...at, fn: ctx.name, info: ctx.fn, site: this.site(node), send, hasBody: !!bg };
  }
  // ---- evaluation ----------------------------------------------------
  evalFn(fn) {
    if (fn.retro) { const name = fn.retro.call.fn; const c = this.call(`${fn.file}:${fn.sig.startIndex}`, () => fn.retro.call); { if (fn.retro.bodyType) c.send = this.toJson(fn.retro.bodyType, 0); this.model(fn.retro.model, 'fromJson', { call: c, path: fn.retro.list ? ['[]'] : [], stage: 'body' }, 0); } this.returns[name] ??= null; return; }
    if (!fn.body) return; const ctx = this.ctx(fn); ctx.env = dict(); ctx.ret = null; ctx.name = fn.name ?? fn.sig.childForFieldName('name')?.text;
    const v = this.ev(fn.body, ctx); const r = ctx.ret ?? (kids(fn.body)[0]?.type !== 'block' ? v : null);
    if (r) { this.returns[ctx.name] = r; fn.ret = r; }
  }
  ev(n, ctx) {
    if (!n) return null; const t = n.type;
    if (t === 'initialized_variable_definition' || t === 'for_loop_parts') {
      const k = n.childForFieldName('name'); const i = n.namedChildren.findIndex((x) => x && k && x.id === k.id); const rest = n.namedChildren.slice(i + 1).filter((x) => x && x.type !== 'comment');
      if (k && rest.length && !(t === 'for_loop_parts' && /;/.test(n.text))) { const g = [rest[0], ...rest.slice(1).filter(isSel)]; const v = this.chain(g, ctx); ctx.env[k.text] = t === 'for_loop_parts' ? this.item(v) : v; return null; }
    }
    if (t === 'assignment_expression') { const l = n.childForFieldName('left'); const gs = groups(n); const v = this.chain(gs.at(-1), ctx); if (l && /^\w+$/.test(l.text) && v) ctx.env[l.text] = v; else if (l) this.ev(l, ctx); return v; }
    if (t === 'if_null_expression') { const gs = groups(n); const o = ctx.soft; ctx.soft = true; const v = this.chain(gs[0], ctx); ctx.soft = o; for (const g of gs.slice(1)) this.chain(g, ctx); return v; }
    if (t === 'function_expression') { this.ev(n.childForFieldName('body'), ctx); return null; }
    let last = null; for (const g of groups(n)) last = this.chain(g, ctx);
    if (t === 'return_statement' && last) ctx.ret ??= last;
    return TRANSPARENT.has(t) || (t === 'function_body' && kids(n)[0]?.type !== 'block') ? (t === 'type_cast_expression' ? this.chain(groups(n)[0], ctx) : last) : null;
  }
  item(v) { return v && { ...v, stage: 'body', path: [...v.path, '[]'] }; }
  model(name, ctor, v, d) {
    const c = this.classes[name]?.length === 1 ? this.classes[name][0].ctors[ctor] : null; if (!c?.body || !v || d > 5) return;
    const fn = { file: c.file, cls: c.cls, body: c.body, sig: c.body }; const ctx = { vars: {}, cls: c.cls, fn, env: dict({ [c.param]: { ...v, stage: 'body', depth: d, model: name } }), depth: d };
    this.ev(c.body, ctx);
  }
  cb(arg, v, ctx) {
    // Binds a callback's first parameter to v and evaluates it.
    const g = groups(arg)[0]; const f = g?.[0]; if (!f) return null;
    if (f.type === 'function_expression') { const p = find(f.childForFieldName('parameters') ?? f, 'formal_parameter')[0]; const name = p && this.pname(p); const old = ctx.env[name], oldRet = ctx.ret; if (name) ctx.env[name] = v; ctx.ret = null; const b = f.childForFieldName('body'); let r = this.ev(b, ctx); r = ctx.ret ?? r; ctx.ret = oldRet; if (name) ctx.env[name] = old; return r; }
    if (f.type === 'identifier' && g.length === 2 && sel(g[1]).prop && v) { this.model(f.text, sel(g[1]).prop, v, (ctx.depth ?? 0) + 1); }
    return null;
  }
  memberType(c, p) { const f = this.classes[c]?.[0]?.fields[p]?.type; if (f) return f; const m = (this.fns[p] ?? []).find((x) => x.cls?.name === c); return m && kids(m.sig).find((k) => k.type === 'type_identifier')?.text; }
  fnFor(name, n, g, i, ctx) {
    const recv = i > 1 ? n.text : null; const ty = recv && (g.slice(1, i - 1).map((x) => sel(x).type?.text.slice(1, -1)).filter(Boolean).at(-1) ?? (i === 2 ? this.typeOf(recv, ctx) : null));
    const own = (c) => c && this.fns[name].filter((f) => f.cls?.name === c); const only = (l) => (l?.length === 1 ? l[0] : null);
    let mt = null; if (recv && i === 3) { const p = sel(g[1]).prop; const c0 = this.klass[recv] ? recv : this.typeOf(recv, ctx); mt = p && c0 && this.memberType(c0, p); }
    return only(own(mt)) ?? only(own(recv)) ?? only(own(ty)) ?? (i === 1 || recv === 'this' ? only(own(ctx.cls?.name)) : null) ?? (i > 1 && ((COMMON.has(name) && !/^[A-Z]/.test(sel(g[1]).args ? n.text : '')) || (mt ?? ty) && this.classes[mt ?? ty]) ? null : this.uniq(name));
  }
  fire(type, n, ctx) { for (const h of this.handlers?.[type] ?? []) if (h !== ctx.fn && ctx.fn.sig) this.calledBy(h, { file: ctx.fn.file, fn: ctx.name, line: line(n), info: ctx.fn, site: this.site(n) }); }
  chain(g, ctx) {
    const n = g[0]; let v = null, i = 1;
    if (/^(const_object_expression|new_expression)$/.test(n.type)) this.fire(kids(n).find((k) => k.type === 'type_identifier')?.text, n, ctx); else if (n.type === 'identifier' && g[1] && this.handlers?.[n.text] && sel(g[1]).args) this.fire(n.text, g[1], ctx);
    if (n.type === 'identifier') {
      v = ctx.env[n.text] ?? null;
      // Model.fromJson(x), jsonDecode(x), json.decode(x)
      const a = g[1] && sel(g[1]), b = g[2] && sel(g[2]);
      if (a?.args && /^[A-Z]/.test(n.text) && !ctx.env[n.text] && this.klass[n.text] && Object.keys(this.klass[n.text].get).length) { const p = positional(a.args)[0]; const x = p ? this.ev(p, ctx) : null; if (x) { v = { ...x, stage: 'body', cls: n.text }; i = 2; } }
      const cbArgs = a?.args ?? (/^call$/.test(a?.prop) ? b?.args : null);
      if (cbArgs && ctx.fn.wrapper && this.params(ctx.fn).includes(n.text)) { const p = positional(cbArgs)[0]; const x = p ? this.ev(p, ctx) : null; if (x && x.call === ctx.fn.wrapper.call) ctx.fn.wrapper.cb[n.text] = { path: x.path, cls: x.cls, stage: x.stage }; return null; }
      if (cbArgs && ctx.fn.sig?.type === 'function_signature' && this.params(ctx.fn).includes(n.text)) { const p = positional(cbArgs)[0]; const x = p ? this.ev(p, ctx) : null; if (x) (ctx.fn.cb ??= dict())[n.text] = { ...x }; return null; }
      const dec = n.text === 'jsonDecode' && a?.args ? 1 : n.text === 'json' && a?.prop === 'decode' && b?.args ? 2 : 0;
      if (dec) { const p = positional(sel(g[dec]).args)[0]; v = p ? this.ev(p, ctx) : null; if (v) v = { ...v, stage: 'body' }; i = dec + 1; }
      else if (/^[A-Z]/.test(n.text) && a?.prop && b?.args) {
        const p = positional(b.args)[0]; const isList = n.text === 'List' && a.prop === 'from';
        if (this.classes[n.text]?.length === 1 && this.classes[n.text][0].ctors[a.prop]) { const x = p ? this.ev(p, ctx) : null; for (const q of b.args.slice(1)) this.ev(q, ctx); if (x) this.model(n.text, a.prop, x, (ctx.depth ?? 0) + 1); return null; }
        if (isList || (n.text === 'Map' && a.prop === 'from')) { v = p ? this.ev(p, ctx) : null; i = 3; }
      }
    } else v = this.ev(n, ctx);
    for (; i < g.length; i++) {
      const s = sel(g[i]);
      if (s.args) {
        const prop = i > 1 || n.type !== 'identifier' ? sel(g[i - 1]).prop : null;
        if (v?.pend) { // method call on a tracked value
          const m = v.pend; v = { ...v }; delete v.pend; const a0 = positional(s.args)[0];
          if (['map', 'forEach', 'where', 'expand', 'any', 'every', 'firstWhere', 'singleWhere'].includes(m)) { this.cb(a0, this.item(v), ctx); v = m === 'where' ? v : m.endsWith('Where') ? this.item(v) : null; }
          else if (m === 'then') { v = this.cb(a0, v, ctx); }
          else if (['toList', 'cast', 'toSet', 'send', 'bytesToString', 'timeout', 'catchError', 'whenComplete', 'reversed'].includes(m)) { /* same value */ }
          else { for (const x of s.args) this.ev(x, ctx); v = null; }
          continue;
        }
        const id = `${ctx.fn.file}:${g[i].startIndex}`;
        const c = n.type === 'identifier' || n.type === 'this' || n.type === 'parenthesized_expression' ? this.call(id, () => this.tryCall(g, i, ctx)) : null;
        const cn = i === 1 ? n.text : prop; const tgt = !c && cn && this.fns[cn] ? this.fnFor(cn, n, g, i, ctx) : null;
        if (!tgt?.wrapper) for (const x of s.args) if (!c || x.type !== 'argument') { const k = x.type === 'named_argument' && tgt?.cb?.[kids(x)[0].text.replace(':', '')]; const fx = k && kids(x)[1]; if (fx?.type === 'function_expression') this.cb({ namedChildren: [fx] }, k, ctx); else this.ev(x, ctx); }
        if (c) { v = { call: c, path: [], stage: 'resp' }; continue; }
        const name = i === 1 ? n.text : prop; const recv = i > 1 ? n.text : null;
        if (tgt?.wrapper) {
          const w = this.viaWrapper(tgt, id, (w) => this.through(w, s.args, g[i], ctx)); const alt = (named(s.args, tgt.wrapper.param)?.nodes ?? [])[0]; if (w && alt?.type === 'conditional_expression') this.viaWrapper(tgt, id + ':b', (w) => this.through(w, s.args, g[i], { ...ctx, pick: 1 }));
          for (const x of s.args) { const l = x.type === 'named_argument' ? kids(x)[0].text.replace(':', '') : null; const k = l && tgt.wrapper.cb[l]; if (k && w?.call && !w.call.template) { const fx = kids(x)[1]; if (fx?.type === 'function_expression') { this.cb({ namedChildren: [fx] }, { ...k, call: w.call }, ctx); continue; } if (fx?.type === 'identifier' && ctx.fn.sig?.type === 'function_signature' && this.params(ctx.fn).includes(fx.text)) { (ctx.fn.cb ??= dict())[fx.text] = { ...k, call: w.call }; continue; } } this.ev(x, ctx); }
          if (w) { v = w.stage === 'gone' ? null : w; continue; }
        }
        if (name && this.fns[name]) {
          const fn = tgt;
          if (fn) { if (fn !== ctx.fn) this.calledBy(fn, { file: ctx.fn.file, fn: ctx.name ?? ctx.fn.name, line: line(g[i]), info: ctx.fn, site: this.site(g[i]) }); const r = fn.ret; v = r ? { ...r } : null; if (fn.retro) v = null; continue; }
        }
        v = null; continue;
      }
      if (!v) continue;
      const nextArgs = g[i + 1] && sel(g[i + 1]).args;
      if (v.cls) { const k = s.index ? this.dataKey(v.cls) : this.envKey(v.cls, s.prop); if (!k) { v = null; continue; } v = { ...v, cls: null, stage: 'body', path: [...v.path, k] }; if (!s.index) continue; }
      if (s.index) { const k = lit(s.index); if (k !== null && !k.includes('$')) { v = { ...v, stage: 'body', path: [...v.path, k] }; this.read(v, { file: ctx.fn.file, line: line(g[i]), model: v.model, soft: ctx.soft }); } else if (/integer/.test(s.index.type)) v = this.item(v); else v = null; }
      else if (s.prop) { if (nextArgs) v = { ...v, pend: s.prop }; else if (v.stage === 'resp' && s.prop === 'stream') { /* same value */ } else if (v.stage === 'resp' && /^(data|body|bodyBytes)$/.test(s.prop)) v = { ...v, stage: 'body' }; else if (/^(first|last|single)$/.test(s.prop)) v = this.item(v); else v = null; }
    }
    return v?.pend ? null : v;
  }
}
