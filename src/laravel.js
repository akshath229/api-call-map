// Backend adapter: Laravel. Produces routes with request and response shapes.
import fs from 'fs';
import path from './path.js';
import { parse, kids, line, find, walk, ANY, VAL, obj, segs, dict } from './ts.js';

const VERBS = ['get', 'post', 'put', 'patch', 'delete', 'any', 'match', 'options'];
const str = (n) => {
  if (!n) return null;
  if (n.type === 'argument') return str(kids(n).at(-1));
  if (n.type === 'string' || n.type === 'encapsed_string') {
    const parts = kids(n);
    if (parts.some((p) => !/string_content|escape_sequence|string_value/.test(p.type))) return null;
    return n.text.slice(1, -1);
  }
  return null;
};
const argVal = (a) => (a?.type === 'argument' ? kids(a).at(-1) : a);
const argsOf = (n) => { const a = kids(n).find((c) => c.type === 'arguments'); return a ? kids(a).map(argVal) : []; };
const METHODS = new Set(['user', 'headers', 'server', 'attributes', 'files', 'query', 'cookies', 'session', 'route', 'request']);
const singular = (w) => w.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1').replace(/-/g, '_');
const isClosure = (n) => n && /anonymous_function|arrow_function/.test(n.type);

// Route::a()->b() becomes {root:'Route', calls:[{name,args,node}]}
function chain(n) {
  if (n.type === 'member_call_expression' || n.type === 'nullsafe_member_call_expression') {
    const c = kids(n);
    const inner = chain(c[0]);
    if (!inner) return null;
    inner.calls.push({ name: c[1]?.text, args: argsOf(n), node: n });
    return inner;
  }
  if (n.type === 'scoped_call_expression') {
    const c = kids(n);
    return { root: c[0].text.split('\\').pop(), calls: [{ name: c[1]?.text, args: argsOf(n), node: n }] };
  }
  return { root: null, base: n, calls: [] };
}
const arrItems = (n) => (n?.type === 'array_creation_expression' ? kids(n).filter((c) => c.type === 'array_element_initializer') : []);
const arrEntries = (n) => arrItems(n).map((e) => {
  const c = kids(e);
  if (c.length === 1) return { key: null, val: c[0], node: e, spread: c[0].type === 'variadic_unpacking' };
  return { key: str(c[0]), val: c[1], node: e, dyn: str(c[0]) === null };
});
const listOf = (args) => args.flatMap((a) => (a?.type === 'array_creation_expression' ? arrEntries(a).map((e) => str(e.val)) : [str(a)])).filter(Boolean);

export class Laravel {
  constructor(root) { this.root = root; this.files = walk(root).filter((f) => f.endsWith('.php') && !/[\\/](tests?|database|lang)[\\/]/i.test(f.slice(root.length))); this.trees = {}; this.routes = []; this.unresolved = []; this.done = new Set(); }
  static detect(dir) { try { return /"laravel\/(framework|lumen-framework)"/.test(fs.readFileSync(path.join(dir, 'composer.json'), 'utf8')); } catch { return false; } }
  tree(f) {
    if (!this.trees[f]) {
      const root = parse('php', fs.readFileSync(f, 'utf8'));
      const uses = dict();
      for (const u of find(root, 'namespace_use_clause')) {
        const c = kids(u); const full = c[0].text.replace(/^\\/, '');
        const alias = c.length > 1 ? c.at(-1).text.replace(/^as\s+/, '') : full.split('\\').pop();
        uses[alias] = full;
      }
      const ns = find(root, 'namespace_definition')[0];
      this.trees[f] = { root, uses, ns: ns ? kids(ns)[0].text : '' };
    }
    return this.trees[f];
  }
  index() {
    this.classes = dict(); this.short = dict(); this.noWrap = false; this.shared = new Set();
    for (const f of this.files) {
      const t = fs.readFileSync(f, 'utf8');
      if (/(JsonResource|Resource)::withoutWrapping\(\)/.test(t)) this.noWrap = true;
      // Fields read by middleware or through the global request() helper can belong to any endpoint.
      if (/[\\/]Middleware[\\/]/.test(f)) for (const m of t.matchAll(/\$request->(?:input|get|has|query|string|filled)\(\s*['"](\w+)/g)) this.shared.add(m[1]); for (const m of t.matchAll(/\brequest\(\)->(?:input|get|has|query|string|filled|integer|boolean|file)\(\s*['"](\w+)|\brequest\(\s*['"](\w+)|\brequest\(\)->(\w+)(?!\w*\()/g)) this.shared.add(m[1] ?? m[2] ?? m[3]);
      const ns = t.match(/^\s*namespace\s+([\w\\]+)/m)?.[1] ?? '';
      for (const m of t.matchAll(/^\s*(?:(?:abstract|final|readonly)\s+)*(?:class|trait)\s+(\w+)/gm)) {
        this.classes[(ns ? ns + '\\' : '') + m[1]] = f;
        (this.short[m[1]] ??= []).push((ns ? ns + '\\' : '') + m[1]);
      }
    }
  }
  cls(name, fromFile) {
    if (!name) return null;
    name = name.replace(/^\?/, '');
    const t = fromFile && this.tree(fromFile);
    let fqn = name.startsWith('\\') ? name.slice(1) : null;
    if (!fqn && t) { const [h, ...r] = name.split('\\'); fqn = t.uses[h] ? [t.uses[h], ...r].join('\\') : (t.ns ? t.ns + '\\' : '') + name; }
    if (!this.classes[fqn]) { if (this.classes[name]) fqn = name; else { const s = this.short[name.split('\\').pop()]; if (t?.uses[name.split('\\')[0]] || s?.length !== 1) return null; fqn = s[0]; } }
    const file = this.classes[fqn]; const sn = fqn.split('\\').pop();
    const node = find(this.tree(file).root, ['class_declaration', 'trait_declaration']).find((c) => kids(c).find((k) => k.type === 'name')?.text === sn);
    if (!node) return null;
    const parent = kids(kids(node).find((k) => k.type === 'base_clause') ?? { namedChildren: [] })[0]?.text;
    return { fqn, name: sn, file, node, parent };
  }
  method(c, name, depth = 0) {
    if (!c || depth > 5) return null;
    const body = kids(c.node).find((k) => k.type === 'declaration_list');
    const m = body && kids(body).find((k) => k.type === 'method_declaration' && kids(k).find((x) => x.type === 'name')?.text === name);
    if (m) return { node: m, cls: c };
    for (const u of body ? kids(body).filter((k) => k.type === 'use_declaration') : []) for (const t of kids(u)) { const r = this.method(this.cls(t.text, c.file), name, depth + 1); if (r) return r; }
    return this.method(this.cls(c.parent, c.file), name, depth + 1);
  }
  // True when a parent or trait lives in a package, so methods may exist that cannot be seen.
  external(c, d = 0) { if (!c || d > 6) return true; if (/function __call\b/.test(c.node.text)) return true; const b = kids(c.node).find((k) => k.type === 'declaration_list'); for (const u of b ? kids(b).filter((k) => k.type === 'use_declaration') : []) for (const t of kids(u)) { const x = this.cls(t.text, c.file); if (!x || this.external(x, d + 1)) return true; } return c.parent ? !/^(Base)?Controller$/.test(c.parent.split('\\').pop()) || this.cls(c.parent, c.file) ? this.cls(c.parent, c.file) ? this.external(this.cls(c.parent, c.file), d + 1) && !/^(Base)?Controller$/.test(c.parent.split('\\').pop()) : true : false : false; }
  isA(c, re, d = 0) { if (!c || d > 6) return false; if (c.parent && re.test(c.parent.split('\\').pop())) { const p = this.cls(c.parent, c.file); if (!p) return true; return this.isA(p, re, d + 1) || re.test(p.name); } return this.isA(this.cls(c.parent, c.file), re, d + 1); }

  scan() {
    this.index();
    const isRoute = (f) => /[\\/]routes[\\/].*\.php$/i.test(f.slice(this.root.length)) && !/console\.php|channels\.php/.test(f);
    // Providers and bootstrap say which prefix a route file is mounted under.
    for (const f of this.files.filter((f) => /ServiceProvider\.php$/.test(f))) if (/base_path\(|routes\//.test(fs.readFileSync(f, 'utf8')) && /Route::/.test(fs.readFileSync(f, 'utf8'))) this.block(this.tree(f).root, { prefix: '', file: f });
    const boot = path.join(this.root, 'bootstrap/app.php');
    let apiPrefix = 'api';
    if (fs.existsSync(boot)) { this.block(this.tree(boot).root, { prefix: '', file: boot }); const m = fs.readFileSync(boot, 'utf8').match(/apiPrefix:\s*['"]([^'"]*)['"]/); if (m) apiPrefix = m[1]; }
    for (const f of this.files.filter(isRoute)) if (!this.done.has(f)) this.routeFile(f, path.basename(f) === 'api.php' ? apiPrefix : '');
    const seen = new Set();
    this.routes = this.routes.filter((r) => { const k = r.method + r.path + r.file + r.line; return !seen.has(k) && seen.add(k); });
    return this.routes;
  }
  routeFile(f, prefix, ctx = {}) { if (this.done.has(f)) return; this.done.add(f); this.block(this.tree(f).root, { ...ctx, prefix, file: f }); }
  block(n, ctx) {
    for (const c of kids(n)) {
      if (/^(member_call|scoped_call)_expression$/.test(c.type)) {
        const ch = chain(c);
        if (ch?.root === 'Route' || (ch?.base && /^\$(router|app|api)$/.test(ch.base.text) && ch.calls.length)) { this.routeChain(ch, ctx); continue; }
      }
      this.block(c, ctx);
    }
  }
  routeChain(ch, ctx) {
    let prefix = ctx.prefix, controller = ctx.controller, only = null, except = null, mount = null;
    for (const c of ch.calls) {
      if (c.name === 'prefix') { const s = str(c.args[0]); prefix = [ctx.prefix, s ?? '{?}'].filter(Boolean).join('/'); }
      else if (c.name === 'controller') controller = c.args[0]?.text.replace(/::class$/, '');
      else if (c.name === 'only') only = listOf(c.args);
      else if (c.name === 'except') except = listOf(c.args);
      else if (c.name === 'group') {
        let body = c.args.find(isClosure); let p = prefix;
        for (const e of arrEntries(c.args[0])) if (e.key === 'prefix') p = [prefix, str(e.val) ?? '{?}'].filter(Boolean).join('/');
        if (body) this.block(body, { ...ctx, prefix: p, controller });
        else mount = c.args.at(-1)?.text.match(/['"]\/?([^'"]*routes[^'"]*\.php)['"]/)?.[1];
        if (mount) { const f = this.files.find((x) => x.endsWith(path.sep + mount.replace(/^\//, ''))); if (f) this.routeFile(f, p, { controller }); }
        return;
      }
    }
    for (const c of ch.calls) {
      const at = { file: ctx.file, line: line(c.node.type === 'member_call_expression' ? kids(c.node)[1] : c.node) };
      if (VERBS.includes(c.name)) {
        const multi = c.name === 'match'; const p = str(c.args[multi ? 1 : 0]);
        if (p === null) { if (c.args.length > 1) this.unresolved.push({ ...at, why: 'route path is not a plain string' }); return; }
        const ms = multi ? listOf([c.args[0]]).map((m) => m.toUpperCase()) : c.name === 'any' ? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] : [c.name.toUpperCase()];
        for (const m of ms) this.add(m, prefix, p, c.args[multi ? 2 : 1], controller, ctx, at);
        return;
      }
      if (['apiResource', 'resource', 'apiResources', 'resources'].includes(c.name)) {
        const list = c.name.endsWith('s') ? arrEntries(c.args[0]).map((e) => [e.key, e.val]) : [[str(c.args[0]), c.args[1]]];
        for (const e of arrEntries(c.args[2])) { if (e.key === 'only') only = listOf([e.val]); if (e.key === 'except') except = listOf([e.val]); }
        for (const [name, ctl] of list) {
          if (!name) continue;
          const parts = name.split('.'); const id = (x) => `{${singular(x.split('/').pop())}}`;
          const base = parts.map((x, i) => (i < parts.length - 1 ? `${x}/${id(x)}` : x)).join('/'); const one = `${base}/${id(parts.at(-1))}`;
          const acts = [['index', 'GET', base], ['store', 'POST', base], ['show', 'GET', one], ['update', 'PUT', one], ['update', 'PATCH', one], ['destroy', 'DELETE', one]];
          for (const [a, m, p] of acts) if ((!only || only.includes(a)) && !except?.includes(a)) this.add(m, prefix, p, null, null, ctx, at, [ctl?.text.replace(/::class$/, ''), a]);
        }
        return;
      }
    }
  }
  add(method, prefix, p, h, ctl, ctx, at, given) {
    let cname, mname, closure;
    if (given) [cname, mname] = given;
    else if (h?.type === 'array_creation_expression') { const e = arrEntries(h); cname = e[0]?.val.text.replace(/::class$/, ''); mname = str(e[1]?.val); if (e.some((x) => x.key === 'uses')) [cname, mname] = (str(e.find((x) => x.key === 'uses').val) ?? '').split('@'); }
    else if (h?.type === 'class_constant_access_expression') { cname = h.text.replace(/::class$/, ''); mname = '__invoke'; }
    else if (str(h)) { const s = str(h); if (s.includes('@')) [cname, mname] = s.split('@'); else if (ctl) { cname = ctl; mname = s; } }
    else if (isClosure(h)) closure = h;
    const full = '/' + segs([prefix, p].filter(Boolean).join('/')).join('/');
    const r = { method, path: full, ...at, handler: closure ? 'closure' : cname ? `${cname.split('\\').pop()}@${mname}` : '?', request: null, response: ANY };
    let fn = closure ? { node: closure, cls: { file: ctx.file } } : null;
    if (cname) { const c = this.cls(cname, ctx.file); fn = this.method(c, mname) ?? (mname === 'patch' ? null : null); if (fn) { r.handlerFile = fn.cls.file; r.handlerLine = line(kids(fn.node).find((x) => x.type === 'name') ?? fn.node); } else if (c && !this.external(c)) r.missingHandler = true; }
    if (fn) { r.refuses = this.refusals(fn); r.code = fn.node.text.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '').replace(/\s+/g, ''); try { r.request = this.request(fn); r.response = this.response(fn, r); } catch (e) { if (process.env.API_CALL_MAP_DEBUG) throw e; } }
    this.routes.push(r);
  }

  // Reasons for which a handler turns a request away, also in the methods that it calls: { "message": code }.
  refusals(fn, d = 0, out = dict(), seen = new Set()) {
    const c0 = fn.cls; const inner = (n) => (n?.type === 'function_call_expression' && kids(n)[0].text === 'json_encode' ? text(arrEntries(argsOf(n)[0]).find((e) => /^(message|msg|error|errors|reason)$/.test(e.key ?? ''))?.val) : null); const text = (n) => inner(n) ?? raw(n); const raw = (n) => (n?.type === 'function_call_expression' && kids(n)[0].text === 'json_encode' ? null : rawText(n)); const rawText = (n) => (n ? str(n) ?? (/^(string|encapsed_string|binary_expression|function_call_expression)$/.test(n.type) ? n.text.replace(/^["']|["']$/g, '') : null) : null)?.replace(/\s+/g, ' ').slice(0, 140) ?? null; const put = (m, code) => { if (m && !/^5\d\d/.test(code ?? '')) out[m] = code ?? ''; }; const code = (a) => a?.text.match(/\b[45]\d\d\b/)?.[0] ?? (/HTTP_(BAD|UNAUTH|FORB|NOT_F|UNPROC|CONFL|GONE|TOO)/.test(a?.text ?? '') ? a.text.split('::').pop() : null);
    for (const n of find(fn.node, ['member_call_expression', 'scoped_call_expression', 'function_call_expression', 'object_creation_expression'])) {
      const args = argsOf(n), nm = n.type === 'object_creation_expression' ? '' : n.type === 'function_call_expression' ? kids(n)[0].text : kids(n)[1]?.text;
      if (nm === 'json') { const es = arrEntries(args[0]); const no = es.some((e) => /^(success|status|ok)$/.test(e.key ?? '') && /^(false|0|['"](error|fail\w*)['"])$/i.test(e.val.text)); const k = code(args[1]); if ((k || no) && !/^5/.test(k ?? '')) put(text(es.find((e) => /^(message|msg|error|errors|reason)$/.test(e.key ?? ''))?.val), k); continue; }
      if (/^abort(_if|_unless)?$/.test(nm)) { const i = nm === 'abort' ? 0 : 1; if (/^4/.test(args[i]?.text ?? '')) put(text(args[i + 1]) ?? args[i].text, args[i].text); continue; }
      if (nm === 'withMessages') { for (const e of arrEntries(args[0])) put(`${e.key}: ${text(e.val) ?? text(arrEntries(e.val)[0]?.val) ?? ''}`, '422'); continue; }
      if (n.type === 'object_creation_expression') { if (n.parent?.type.startsWith('throw') && args[0]) put(text(args[0]), code(args[1])); continue; }
      if (/^(Log|logger\(\)|\\?Illuminate\\Support\\Facades\\Log)$/.test(n.type === 'function_call_expression' ? '' : kids(n)[0].text) || /^(report|info|logger)$/.test(nm ?? '')) continue; // written down, not answered
      if (/^(error|fail|failure|sendError|errorResponse|respondWithError|badRequest|unprocessable|forbidden|notFound)$/i.test(nm ?? '')) { const m = args.map(text).find(Boolean); if (m && !/^\d+$/.test(m)) { put(m, args.map(code).find(Boolean)); continue; } }
      if (d >= 2 || !c0?.node || n.type === 'function_call_expression') continue; const o = kids(n)[0].text; const pt = o.match(/^\$this->(\w+)$/)?.[1];
      const c = o === '$this' || /^(self|static)$/.test(o) ? c0 : n.type === 'scoped_call_expression' ? this.cls(o, c0.file) : pt ? this.cls(this.propType(c0, pt)?.replace(/^\?/, ''), c0.file) : null; const m = c && this.method(c, nm); if (!m || seen.has(m.node.id + m.cls.file)) continue; seen.add(m.node.id + m.cls.file); this.refusals(m, d + 1, out, seen);
    }
    return out;
  }
  // ---- request -------------------------------------------------------
  request(fn) {
    const params = find(fn.node, ['simple_parameter', 'property_promotion_parameter'], [], ['compound_statement']);
    for (const p of params) {
      const type = kids(p).find((c) => /named_type|optional_type/.test(c.type))?.text; const v = kids(p).find((c) => c.type === 'variable_name')?.text;
      if (!type) continue;
      const c = this.cls(type, fn.cls.file);
      if (c && this.isA(c, /Request$/)) {
        const rules = this.method(c, 'rules');
        const out = rules ? this.rules(rules) : obj({}, true);
        out.src = c.name; out.srcFile = c.file; out.srcLine = rules ? line(rules.node) : 1;
        const pre = ['prepareForValidation', 'validationData'].map((k) => this.method(c, k)?.node.text ?? '').join(''); // it may fill in fields: those named in it, or any field when the whole input goes through other code
        if (pre) out.prepared = /\$this->(?!merge|replace|all|input|only|except|request)\w+\(\s*(\$\w+\s*[,)]|\$this->(all|input)\()|parent::|=>\s*\$|\[\s*\$|\.\.\./.test(pre) ? true : pre;
        for (const m of c.node.text.matchAll(/\$this->(?:(?:input|string|boolean|integer|get|date|file|has|filled|array|float|enum)\(\s*['"]([\w.]+)['"]|(\w+)(?!\w*\())/g)) this.touch(out, m[1] ?? m[2]);
        this.touches(fn, v, out);
        return out;
      }
    }
    const rv = params.find((p) => /Request/.test(kids(p)[0]?.text ?? '')); const v = rv && kids(rv).find((c) => c.type === 'variable_name')?.text;
    for (const call of find(fn.node, ['member_call_expression', 'scoped_call_expression'])) {
      const ch = chain(call); const last = ch?.calls.at(-1); if (!last) continue;
      const arr = last.name === 'validate' || last.name === 'validateWithBag' ? last.args.find((a) => a?.type === 'array_creation_expression') : ch.root === 'Validator' && last.name === 'make' ? last.args[1] : null;
      if (arr?.type === 'array_creation_expression') { const out = this.rulesArr(arr); out.src = 'validate()'; out.srcFile = fn.cls.file; out.srcLine = line(arr); this.touches(fn, v ?? '$request', out); return out; }
      const rn = arr ?? (last.name === 'validate' ? last.args.find((a) => a?.type === 'variable_name') : null); if (rn?.type === 'variable_name') { const as = find(fn.node, 'assignment_expression').filter((a) => kids(a)[0].text === rn.text && kids(a)[1].type === 'array_creation_expression'); if (as.length === 1) { const out = this.rulesArr(kids(as[0])[1]); out.src = 'validate()'; out.srcFile = fn.cls.file; out.srcLine = line(as[0]); if (new RegExp('\\' + rn.text + '\\[').test(fn.node.text)) out.open = true; this.touches(fn, v ?? '$request', out); return out; } }
    }
    // Nothing is validated: list what the code reads, without claiming that it is everything.
    const o = obj({}, true); this.touches(fn, v ?? '$request', o); for (const k in o.f) if (METHODS.has(k)) delete o.f[k]; if (!Object.keys(o.f).length) return null; for (const k in o.f) delete o.f[k].soft; o.src = 'read in ' + (fn.cls.name ?? 'the route'); o.srcFile = fn.cls.file; o.srcLine = line(fn.node); return o;
  }
  touch(s, dotted) { const k = dotted?.split('.')[0]; if (k && !s.f[k]) s.f[k] = { s: ANY, req: false, soft: true }; }
  touches(fn, v, s) {
    if (!v) return;
    const q = v.replace('$', '\\$'); const t = fn.node.text.replace(new RegExp('Validator::make\\(\\s*' + q + '->all\\(\\)', 'g'), 'Validator::make([]');
    if (new RegExp('[(,]\\s*' + q + '\\s*[,)]').test(t.slice(t.indexOf('{')))) s.open = true; // handed on to other code
    if (new RegExp(q + '->(all|toArray|except|collect)\\(\\)').test(t)) s.open = true;
    for (const m of t.matchAll(new RegExp(q + "->(?:\\w+\\(\\s*['\"]([\\w.]+)['\"]|(\\w+)(?!\\w*\\())", 'g'))) this.touch(s, m[1] ?? m[2]);
  }
  // True when a variable gets its value once, not inside an if, and is not rewritten as a whole.
  plainVar(m, v) { const as = find(m.node, 'assignment_expression').filter((a) => kids(a)[0].text === v); const body = kids(m.node).find((k) => k.type === 'compound_statement'); return as.length === 1 && as[0].parent?.type === 'expression_statement' && as[0].parent.parent?.id === body?.id && !new RegExp(`unset\\(\\s*\\${v}|\\${v}\\[\\s*[^'"\\]\\s]`).test(m.node.text); }
  rules(m) {
    const rets = find(m.node, 'return_statement', [], ['anonymous_function_creation_expression', 'arrow_function']); const v = kids(rets[0] ?? { namedChildren: [] })[0];
    if (rets.length !== 1 || !v) return obj({}, true);
    if (v.type === 'array_creation_expression') return this.rulesArr(v);
    const out = obj({}, true);
    for (const a of find(v, 'array_creation_expression', v.type === 'array_creation_expression' ? [v] : [])) if (arrEntries(a).some((e) => e.key)) { Object.assign(out.f, this.rulesArr(a).f); break; }
    const fixed = v.type === 'variable_name' && this.plainVar(m, v.text); if (v.type === 'variable_name') for (const a of find(m.node, 'assignment_expression')) { const [l, r] = kids(a); if (l.text === v.text && r.type === 'array_creation_expression') { const s = this.rulesArr(r); for (const k in s.f) if (!fixed || new RegExp(`\\${v.text}\\[\\s*['"]${k}['"]`).test(m.node.text)) s.f[k].req = false; Object.assign(out.f, s.f); } }
    return out;
  }
  rulesArr(arr) {
    const out = obj();
    for (const e of arrEntries(arr)) {
      if (!e.key) { out.open = true; continue; }
      const val = e.val; let toks = [];
      if (str(val) !== null) toks = str(val).split('|'); else for (const x of arrEntries(val)) toks.push(str(x.val) ?? x.val.text);
      if (val.type === 'binary_expression') toks = (val.text.match(/['"]([^'"]*)['"]/)?.[1] ?? '').split('|');
      const req = toks.some((t) => t === 'required' || t === 'present' || /^Rule::required\(\)/.test(t)) && !toks.some((t) => t === 'sometimes' || /Rule::sometimes\(/.test(t));
      const isArr = toks.includes('array');
      let cur = out; const ps = e.key.split('.');
      ps.forEach((p, i) => {
        const lastp = i === ps.length - 1;
        if (p === '*') return;
        const slot = (cur.f[p] ??= { s: lastp ? (isArr ? ANY : VAL) : obj(), req: false });
        if (lastp) { slot.req = req; slot.rule = toks.filter((t) => !/^(required|present|sometimes|bail|filled)$/.test(t) && !/^Rule::(required|sometimes)\(/.test(t)).map((t) => t.replace(/\s+/g, ' ')).sort().join('|'); }
        else { if (slot.s.k !== 'obj' && slot.s.k !== 'list') slot.s = obj(); if (ps[i + 1] === '*' && slot.s.k !== 'list') slot.s = { k: 'list', i: ps.length > i + 2 ? obj() : VAL }; cur = slot.s.k === 'list' ? (slot.s.i.k === 'obj' ? slot.s.i : obj()) : slot.s; }
      });
    }
    return out;
  }

  // ---- response ------------------------------------------------------
  response(fn, r, top = true) {
    const rets = find(fn.node, 'return_statement', [], ['anonymous_function_creation_expression', 'arrow_function', 'anonymous_function']);
    const exprs = fn.node.type === 'arrow_function' ? [kids(fn.node).at(-1)] : rets.map((x) => kids(x)[0]).filter(Boolean);
    const shapes = exprs.map((e) => this.shape(e, fn, top, r)).filter((s) => s && s !== 'error');
    if (!shapes.length) return exprs.length ? { k: 'val', empty: true } : ANY;
    if (shapes.some((s) => s.k === 'any')) return ANY;
    return shapes.reduce(merge);
  }
  // A helper such as Respond::success($data): follow it with this call's arguments in place of its parameters.
  helper(c, name, args, fn, top) {
    const m = c && this.method(c, name); if (!m || (this.hd ?? 0) > 4) return ANY; if (/error|fail|abort/i.test(name) || args[0]?.text === 'false') { for (const a of args) for (const e of arrEntries(a)) if (e.key) (this.failKeys ??= new Set()).add(e.key); return 'error'; }
    const bind = dict(); find(m.node, ['simple_parameter', 'property_promotion_parameter'], [], ['compound_statement']).forEach((p, i) => { const v = kids(p).find((x) => x.type === 'variable_name')?.text; if (v && args[i]) bind[v] = { n: args[i], fn }; });
    this.hd = (this.hd ?? 0) + 1; try { return this.response({ ...m, bind }, null, top); } finally { this.hd--; }
  }
  propType(c, name) {
    const b = c?.node && kids(c.node).find((k) => k.type === 'declaration_list'); if (!b) return null; for (const p of find(b, ['property_declaration', 'property_promotion_parameter'])) if (p.text.includes('$' + name)) { const t = kids(p).find((k) => /named_type|optional_type/.test(k.type)); if (t) return t.text; }
    const ctor = this.method(c, '__construct'); const v = ctor?.node.text.match(new RegExp(`\\$this->${name}\\s*=\\s*(?:new\\s+([\\w\\\\]+)|\\$(\\w+))`)); if (v?.[1]) return v[1]; if (v?.[2]) for (const p of find(ctor.node, 'simple_parameter')) if (p.text.includes('$' + v[2])) return kids(p).find((k) => /named_type|optional_type/.test(k.type))?.text; return null;
  }
  resource(name, fn, list, top, r) {
    const c = this.cls(name, fn.cls.file); if (!c) return ANY;
    this.resDepth = (this.resDepth ?? 0) + 1;
    try {
      if (this.resDepth > 6) return ANY;
      if (/Collection$/.test(c.name) && this.isA(c, /ResourceCollection$/)) return ANY;
      if (!this.isA(c, /JsonResource$|Resource$/)) return ANY;
      if (r && !r.resource) { r.resource = c.name; r.resourceFile = c.file; }
      const m = this.method(c, 'toArray'); if (!m) return ANY;
      const rets = find(m.node, 'return_statement', [], ['anonymous_function_creation_expression', 'arrow_function']);
      const ss = rets.map((x) => this.shape(kids(x)[0], m, false, null));
      let s = ss.length && !ss.some((x) => x.k === 'any') ? ss.reduce(merge) : ANY;
      if (s.k === 'obj') { s.src = c.name; s.srcFile = c.file; s.srcLine = line(m.node); }
      if (list) s = { k: 'list', i: s, paged: top };
      const wrapNull = /\$wrap\s*=\s*null/.test(c.node.text);
      if (top && !this.noWrap && !wrapNull) s = { k: 'obj', f: dict({ data: { s } }), open: false, wrap: true, paged: list };
      return s;
    } finally { this.resDepth--; }
  }
  // $this->mergeWhen($cond, [...]) and friends, including closures and local methods.
  merged(n, fn) {
    if (n?.type === 'variadic_unpacking') n = kids(n)[0];
    if (n?.type === 'array_creation_expression') { const s = this.shape(n, fn, false, null); return s.k === 'obj' ? s : null; }
    if (n?.type !== 'member_call_expression' || kids(n)[0].text !== '$this') return null;
    const name = kids(n)[1].text, a = argsOf(n); let v = name === 'merge' ? a[0] : /^merge(When|Unless)$/.test(name) ? a[1] : null;
    if (v) { if (isClosure(v)) { v = v.type === 'arrow_function' ? kids(v).at(-1) : kids(find(v, 'return_statement')[0] ?? { namedChildren: [] })[0]; } return v ? this.merged(v, fn) : null; }
    const m = this.method(fn.cls.node ? fn.cls : null, name); if (!m || (this.mdepth ?? 0) > 3) return null;
    this.mdepth = (this.mdepth ?? 0) + 1; try { const ss = find(m.node, 'return_statement', [], ['anonymous_function_creation_expression', 'arrow_function']).map((x) => this.shape(kids(x)[0], m, false, null)); return ss.length && ss.every((s) => s.k === 'obj') ? ss.reduce(merge) : null; } finally { this.mdepth--; }
  }
  shape(n, fn, top, r) {
    if (!n) return ANY;
    switch (n.type) {
      case 'array_creation_expression': {
        const es = arrEntries(n);
        if (es.length && es.every((e) => !e.key && !e.spread && !e.dyn)) return { k: 'list', i: this.shape(es[0].val, fn, false, null) };
        if (!es.length) return ANY;
        const o = obj(); o.srcFile = fn.cls.file; o.srcLine = line(n);
        for (const e of es) { if (e.key) o.f[e.key] = { s: this.shape(e.val, fn, false, null), line: line(e.node) }; else { const m = this.merged(e.val, fn); if (m) for (const k in m.f) o.f[k] ??= { ...m.f[k], opt: true }; if (!m || m.open) o.open = true; } }
        return o;
      }
      case 'object_creation_expression': { const c = kids(n)[0].text; if (/Resource$/.test(c)) return this.resource(c, fn, false, top, r); if (/JsonResponse$/.test(c)) return this.shape(argsOf(n)[0], fn, top, r); return ANY; }
      case 'parenthesized_expression': return this.shape(kids(n)[0], fn, top, r);
      case 'conditional_expression': { const c = kids(n).slice(1).map((x) => (x.type === 'null' ? null : this.shape(x, fn, top, r))).filter((s) => s && s !== 'error'); return c.length === 1 ? c[0] : ANY; }
      case 'variable_name': {
        if (fn.bind?.[n.text]) { const b = fn.bind[n.text]; const s = this.shape(b.n, b.fn, false, null); return s === 'error' ? ANY : s; }
        const as = find(fn.node, 'assignment_expression').filter((a) => kids(a)[0].text === n.text);
        if (as.length !== 1) return ANY;
        const s = this.shape(kids(as[0])[1], fn, top, r); if (s.k !== 'obj') return s;
        for (const a of find(fn.node, 'assignment_expression')) { const l = kids(a)[0]; let b = l; while (b.type === 'subscript_expression' && kids(b)[0].type === 'subscript_expression') b = kids(b)[0]; if (b.type === 'subscript_expression' && kids(b)[0].text === n.text) { const k = str(kids(b)[1]); if (k) s.f[k] ??= { s: ANY, opt: true }; else s.open = true; } }
        for (const a of find(fn.node, 'augmented_assignment_expression')) { const [l, x] = kids(a); if (l.text !== n.text) continue; const m = this.merged(x, fn); if (m) for (const k in m.f) s.f[k] ??= { ...m.f[k], opt: true }; if (!m || m.open) s.open = true; }
        if (new RegExp('(array_merge|unset|&)\\s*\\(?\\s*\\' + n.text).test(fn.node.text)) s.open = true;
        return s;
      }
      case 'function_call_expression': {
        const f = kids(n)[0].text; const a = argsOf(n);
        if (f === 'array_merge') { const o = obj(); for (const x of a) { const s = this.shape(x, fn, false, null); if (s.k === 'obj') { Object.assign(o.f, s.f); o.open ||= s.open; } else o.open = true; } return o; }
        if (f === 'compact') { const o = obj(); for (const x of a) { const k = str(x); if (!k) { o.open = true; continue; } const as = find(fn.node, 'assignment_expression').filter((q) => kids(q)[0].text === '$' + k); const s = as.length === 1 ? this.shape(kids(as[0])[1], fn, false, null) : ANY; o.f[k] = { s: s === 'error' ? ANY : s, line: line(n) }; } return o; }
        if (f === 'response') return a.length ? this.shape(a[0], fn, top, r) : ANY;
        return ANY;
      }
      case 'member_call_expression': case 'scoped_call_expression': {
        const ch = chain(n); const last = ch.calls.at(-1);
        if (ch.root && /Resource$/.test(ch.root) && ['make', 'collection'].includes(ch.calls[0].name)) {
          const ok = ch.calls.slice(1).every((c) => ['response', 'setStatusCode', 'withHeaders', 'header', 'additional'].includes(c.name) || /return \$this;/.test(this.method(this.cls(kids(rootCall(n))[0].text, fn.cls.file), c.name)?.node.text ?? '')); if (!ok) return ANY;
          const s = this.resource(kids(rootCall(n))[0].text, fn, ch.calls[0].name === 'collection', top, r);
          const add = ch.calls.find((c) => c.name === 'additional'); if (add && s.k === 'obj') s.open = true;
          return s;
        }
        if (ch.root && ch.calls.length === 1 && !/Resource$/.test(ch.root)) { const full = kids(n)[0].text; const c = /^(self|static)$/.test(full) ? fn.cls : full === 'parent' ? this.cls(fn.cls.parent, fn.cls.file) : this.cls(full, fn.cls.file); if (c?.node) return this.helper(c, last.name, last.args, fn, top); return ANY; }
        if (ch.base) {
          const jc = ch.calls.findIndex((c) => c.name === 'json');
          if (jc >= 0 && /^response\(\)$|^\$response$/.test(ch.base.text)) { const c = ch.calls[jc]; const code = Number(c.args[1]?.text) || Number(ch.calls[jc + 1]?.name === 'setStatusCode' && ch.calls[jc + 1].args[0]?.text) || 200; const named = c.args[1]?.text ?? ''; if (code >= 400 || /HTTP_(BAD|UNAUTH|FORB|NOT_F|UNPROC|CONFL|INTERNAL|SERVICE|TOO)/.test(named)) return 'error'; return this.shape(c.args[0], fn, top, r); }
          if (last.name === 'noContent') return 'error';
          if (ch.base.type === 'object_creation_expression' && ch.calls.every((c) => ['response', 'setStatusCode', 'additional'].includes(c.name))) { const s = this.shape(ch.base, fn, top, r); if (s.k === 'obj' && ch.calls.some((c) => c.name === 'additional')) s.open = true; return s; }
          if (ch.base.text === '$this' && ch.calls.length === 1) {
            if (['when', 'unless', 'whenNotNull', 'whenHas', 'whenLoaded'].includes(last.name)) { const v = last.args[1]; return v ? this.shape(isClosure(v) ? kids(v).at(-1) : v, fn, false, null) : ANY; }
            if (fn.cls.node) return this.helper(fn.cls, last.name, last.args, fn, top);
          }
          if (ch.base.type === 'member_access_expression' && ch.calls.length === 1) { const p = ch.base.text.match(/^\$this->(\w+)$/)?.[1]; const t = p && this.propType(fn.cls, p); if (t) return this.helper(this.cls(t.replace(/^\?/, ''), fn.cls.file), last.name, last.args, fn, top); }
        }
        return ANY;
      }
      case 'string': case 'integer': case 'float': case 'boolean': case 'encapsed_string': return VAL;
      default: return ANY;
    }
  }
}
const rootCall = (n) => { while (n.type === 'member_call_expression') n = kids(n)[0]; return n; };
function merge(a, b) {
  if (a.k !== b.k) return ANY;
  if (a.k === 'list') return { k: 'list', i: merge(a.i, b.i) };
  if (a.k !== 'obj') return a;
  const o = { ...a, f: dict(), open: a.open || b.open };
  for (const k of new Set([...Object.keys(a.f), ...Object.keys(b.f)])) o.f[k] = a.f[k] && b.f[k] ? { ...a.f[k], s: merge(a.f[k].s, b.f[k].s) } : { ...(a.f[k] ?? b.f[k]), opt: true };
  return o;
}
