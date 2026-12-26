// Client adapter: TypeScript and JavaScript (fetch, axios, ky, Nuxt $fetch, and wrappers around them).
import fs from 'fs';
import path from './path.js';
import { parse, kids, line, find, walk, ANY, VAL, obj, dict } from './ts.js';
import { ClientBase, normUrl, VERB, HTTP_HINT, mark, unmark, urlParam, BODY, COMMON, says } from './client.js';

const FN = new Set(['arrow_function', 'function_declaration', 'function_expression', 'method_definition', 'generator_function_declaration']);
const EXT = /\.(ts|tsx|js|jsx|mjs|vue|svelte)$/;
const unq = (n) => (n?.type === 'string' ? n.text.slice(1, -1) : null);
const FETCHY = new Set(['fetch', '$fetch', 'useFetch', 'ofetch']);
const ARR = new Set(['map', 'forEach', 'filter', 'find', 'some', 'every', 'flatMap', 'sort']);
const NOTFIELD = new Set(['length', 'then', 'catch', 'finally', 'toString', 'hasOwnProperty', 'reduce', 'slice', 'includes', 'join', 'push', 'concat', 'status', 'headers', 'ok', 'statusText', 'reverse', 'indexOf', 'entries', 'keys', 'values', 'trim', 'split', 'replace', 'at']);

export class JsClient extends ClientBase {
  uiOf(f) { const r = path.relative(this.root, f); this.imports ??= {}; if (/\.(vue|svelte|tsx|jsx)$/.test(f)) (this.ui ??= {})[f] = /(^|\/)(pages|views|screens)\//i.test(r) || /(^|\/)(page|layout)\.[tj]sx$/.test(r) || /(Screen|Page|View)\.\w+$/.test(r) ? 'page' : 'part'; }
  onLoad(fn, f) { return !fn || /^(mounted|created|beforeMount|setup|getServerSideProps|getStaticProps|loader)$/.test(fn) || (/\.[jt]sx$/.test(f) && /^[A-Z]/.test(fn)); }
  resolve(from, spec) {
    let b; if (spec.startsWith('.')) b = [path.resolve(path.dirname(from), spec)]; else if (/^[@~#]\//.test(spec)) b = ['', 'src', 'app', 'resources/js', 'resources/assets/js'].map((x) => path.join(this.root, x, spec.slice(2))); else return null;
    this.fset ??= new Set(this.files); for (const x of b) for (const e of ['', '.vue', '.tsx', '.ts', '.jsx', '.js', '.svelte', '/index.tsx', '/index.ts', '/index.vue', '/index.js']) if (this.fset.has(x + e)) return x + e; return null;
  }
  static detect(dir) { try { const j = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); return !!j; } catch { return false; } }
  scan() {
    this.files = walk(this.root).filter((f) => EXT.test(f) && !/\.(spec|test|stories|min|config)\.\w+$|service-worker/.test(f) && !/[\\/]public[\\/]/.test(f.slice(this.root.length)) && !this.cfg.nested?.some((d) => d !== this.root && d.startsWith(this.root + '/') && f.startsWith(d + '/')));
    this.types = dict(); this.src = dict(); this.dropBackend();
    for (const f of this.files) {
      let src = fs.readFileSync(f, 'utf8'); if (src.length > 1.5e6) continue;
      if (/\.(vue|svelte)$/.test(f)) { let out = ''; let last = 0; for (const m of src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) { const s = m.index + m[0].indexOf('>') + 1; out += src.slice(last, s).replace(/[^\n]/g, ' ') + m[1] + ';'; last = s + m[1].length + 1; } src = out; }
      this.uiOf(f, src); for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g)) (this.imports[f] ??= []).push(m[1]);
      const root = parse(/x$/.test(f) || f.endsWith('.js') ? 'tsx' : 'typescript', src); this.trees[f] = root;
      const imp = {}; for (const i of find(root, 'import_statement')) { const from = unq(kids(i).at(-1)); for (const id of find(i, 'identifier')) imp[id.text] = from; }
      this.src[f] = { imp, axios: new Set(Object.keys(imp).filter((k) => imp[k] === 'axios')) };
      this.collect(root, f);
    }
    this.nextRoutes();
    this.axiosNames = new Set(); for (const k in this.consts) if (/^axios\.create\(/.test(this.consts[k]?.node.text ?? '')) this.axiosNames.add(k);
    for (this.pass = 0; this.pass < 7; this.pass++) { const count = () => [...(this.infos?.values() ?? [])].map((x) => (x.ret ? 'r' + x.ret.path.join('.') + (x.ret.cls ?? '') + x.ret.stage : '') + (x.wrapper ? 'w' : '')).join(); const n = count(); this.fresh(); for (const f in this.trees) this.evalFile(f); if (this.pass && n === count()) break; }
    this.finish(); return this.calls;
  }
  // Server code in the same package calls other services, not this API.
  dropBackend() {
    const FRAME = /(?:from\s+|require\(\s*|import\s+)['"](?:express|fastify|koa|hono|@hapi\/hapi|@nestjs\/(?:core|common)|restify|@adonisjs\/core)['"]/; const top = (f) => { const s = path.relative(this.root, f).split('/'); return s[0] === 'src' && s.length > 2 ? 'src/' + s[1] : s.length > 1 ? s[0] : ''; };
    const hit = new Set(); let any = false; for (const f of this.files) if (/\.[cm]?[jt]s$/.test(f) && fs.statSync(f).size < 1.5e6 && FRAME.test(fs.readFileSync(f, 'utf8'))) { any = true; hit.add(top(f)); }
    if (!any) return; if (!this.files.some((f) => /\.(tsx|jsx|vue|svelte)$/.test(f))) { this.files = []; return; }
    this.files = this.files.filter((f) => { const t = top(f); return !(hit.has(t) && /(^|\/)(server|backend|api)$/i.test(t)) || /\.(tsx|jsx|vue|svelte)$/.test(f); });
  }
  // Next.js API routes belong to this app. A catch-all one such as api/proxy/[...path] passes calls on to the backend.
  nextRoutes() {
    this.own = []; this.proxies = [...(this.cfg.proxies ?? [])];
    for (const f of this.files) { const r = path.relative(this.root, f); const m = r.match(/^(?:src\/)?app\/(.*)\/route\.[jt]s$/) ?? r.match(/^(?:src\/)?pages\/(api\/.*?)(?:\/index)?\.[jt]s$/); if (!m) continue; const p = '/' + m[1].replace(/\([^)]*\)\//g, ''); if (/\[\[?\.\.\./.test(p)) this.proxies.push(p.replace(/\[\[?\.\.\..*$/, '')); else this.own.push(p.split('/').filter(Boolean).map((s) => (s[0] === '[' ? '{}' : s))); }
  }
  isOwn(c) { return this.own.some((o) => o.length === c.segs.length && o.every((s, i) => s === '{}' || s === c.segs[i])); }
  collect(root, f) {
    for (const c of find(root, ['class_declaration', 'abstract_class_declaration'])) {
      const cn = c.childForFieldName('name')?.text; const g = dict(); for (const m of kids(c.childForFieldName('body') ?? { namedChildren: [] })) {
        const k = m.childForFieldName('name')?.text; if (!k) continue; const v = m.childForFieldName('value');
        if (m.type === 'public_field_definition' && v && /\bstatic\b/.test(m.text.slice(0, 60))) this.consts[`${cn}.${k}`] = { node: v, file: f };
        if (m.type === 'method_definition' && (/^(public |private |protected )?get /.test(m.text) || /^(get)?data\w*$/i.test(k))) g[k] = m.childForFieldName('body').text.replace(/\/\/.*$/gm, '');
      }
      if (cn && Object.keys(g).length) this.klass[cn] = { get: g };
    }
    for (const d of find(root, ['interface_declaration', 'type_alias_declaration', 'function_declaration', 'method_definition', 'variable_declarator', 'pair', 'public_field_definition'])) {
      const nm = d.childForFieldName('name') ?? d.childForFieldName('key'); if (!nm) continue; const name = nm.text;
      if (/interface|type_alias/.test(d.type)) { (this.types[name] ??= []).push({ node: d, file: f }); continue; }
      if (/function_decl|method_def/.test(d.type)) { this.addInfo(name, d, f); continue; }
      const v = d.childForFieldName('value'); if (!v) continue;
      if (FN.has(v.type)) this.addInfo(name, v, f);
      else if (d.type === 'variable_declarator' && nm.type === 'identifier') { const top = d.parent?.parent; if (top && /program|export_statement/.test(top.type)) { this.consts[name] = name in this.consts ? null : { node: v, file: f }; this.consts[`${f}::${name}`] = { node: v, file: f }; } }
    }
  }
  // What makes this line run: opening the page, a user action, a change, a timer, a loop.
  site(n) {
    const s = {}; let inArgs = false;
    for (let p = n.parent; p; p = p.parent) {
      if (/^(for_statement|for_in_statement|while_statement|do_statement)$/.test(p.type)) s.loop = true;
      if (p.type === 'jsx_attribute' && /^on[A-Z]/.test(p.text)) { s.t ??= 'action'; s.label ??= p.text.match(/^\w+/)[0]; }
      if (p.type === 'pair') { const k = p.childForFieldName('key').text; if (k === 'queryFn') s.t ??= 'load'; if (k === 'mutationFn') s.t ??= 'action'; }
      if (p.type === 'arguments') { inArgs = true; continue; }
      if (p.type === 'call_expression' && inArgs) {
        const f = p.childForFieldName('function').text.replace(/\s/g, ''); const k = f.split('.').pop();
        if (/^(onMounted|onBeforeMount|onActivated|onServerPrefetch|useEffect|useLayoutEffect|useAsyncData|onMount|useQuery|useInfiniteQuery|useSWR|useSWRImmutable)$/.test(k)) s.t ??= 'load'; else if (/^(watch|watchEffect|watchDebounced)$/.test(k)) s.t ??= 'change'; else if (/^(setInterval|useIntervalFn)$/.test(k)) s.timer = true; else if (/^(forEach|map|flatMap)$/.test(k)) s.loop = true; else if (/^Promise\.(all|allSettled)$/.test(f)) s.par = true; else if (/^(addEventListener|\$?on)$/.test(k)) s.t ??= 'change'; else if (k === 'useMutation') s.t ??= 'action';
      }
      inArgs = false; if (FN.has(p.type) && this.infos?.has(`${this.cur}:${p.startIndex}`)) break;
    }
    return s;
  }
  addInfo(name, node, file) {
    let owner = null; for (let p = node.parent; p; p = p.parent) { if (p.type === 'class_declaration' || (p.type === 'variable_declarator' && !(p.childForFieldName('value')?.id === node.id))) { owner = p.childForFieldName('name')?.text; break; } if (FN.has(p.type) || p.type === 'statement_block') break; }
    const info = { node, file, owner, name }; this.addFn(name, info); (this.infos ??= new Map()).set(`${file}:${node.startIndex}`, info);
  }
  target(f, ctx) {
    const name = f?.type === 'identifier' ? f.text : f?.type === 'member_expression' ? f.childForFieldName('property').text : null; if (!name || !this.fns[name]) return null;
    if (f.type === 'member_expression') {
      if (/^(this\.)?\$?props$/.test(f.childForFieldName('object').text)) return null; /* a callback from the parent */ let o = f.childForFieldName('object').text.split(/[.(]/)[0]; const own = o === 'this' ? ctx.info?.owner : o; const cls = this.consts[o]?.node.text.match(/^new (\w+)/)?.[1];
      const hit = this.fns[name].filter((x) => x.owner && (x.owner === own || x.owner === cls)); if (hit.length === 1) return hit[0]; if (COMMON.has(name) && !this.src[ctx.file]?.imp[o]) return null;
    } else { const same = this.fns[name].filter((x) => x.file === ctx.file && !x.owner); if (same.length === 1) return same[0]; }
    return this.uniq(name);
  }
  // ---- strings -------------------------------------------------------
  text(n, ctx, d = 0) {
    if (!n || d > 6) return null;
    if (n.type === 'string') return unq(n);
    if (n.type === 'template_string') { let out = ''; let pos = n.startIndex + 1; const t = n.text, b = n.startIndex; for (const s of kids(n).filter((c) => c.type === 'template_substitution')) { out += t.slice(pos - b, s.startIndex - b) + (this.text(kids(s)[0], ctx, d + 1) ?? '{}'); pos = s.endIndex; } return out + t.slice(pos - b, -1); }
    if (n.type === 'binary_expression' && n.child(1)?.text === '+') { const [a, b] = kids(n).map((x) => this.text(x, ctx, d + 1)); return a ?? b ? (a ?? '{}') + (b ?? '{}') : null; }
    if (/^(parenthesized|as|non_null|satisfies)_expression$/.test(n.type)) return this.text(kids(n)[0], ctx, d + 1);
    if (n.type === 'ternary_expression') { const [a, b] = ctx.pick ? ['alternative', 'consequence'] : ['consequence', 'alternative']; const x = n.childForFieldName(a); return this.text(/^(null|undefined|false|''|"")$/.test(x?.text) && n.childForFieldName(b).type !== 'string' ? n.childForFieldName(b) : x, ctx, d + 1); }
    if (n.type === 'binary_expression' && /^(\?\?|\|\|)$/.test(n.childForFieldName('operator')?.text)) return kids(n).map((x) => this.text(x, ctx, d + 1)).find((t) => t && !/^\u0001/.test(t)) ?? null;
    if (n.type === 'identifier') { const l = ctx.locals?.[n.text]; if (l) return this.text(l, { ...ctx, locals: { ...ctx.locals, [n.text]: null } }, d + 1); if (ctx.pnames?.includes(n.text)) return mark(n.text); const c = this.consts[`${ctx.file}::${n.text}`] ?? this.consts[n.text]; return c ? this.text(c.node, { file: c.file }, d + 1) : null; }
    if (n.type === 'member_expression' && this.consts[n.text]) return this.text(this.consts[n.text].node, {}, d + 1);
    if (n.type === 'member_expression') { const o = this.constObj(n.childForFieldName('object'), d); const v = o && this.prop(o, n.childForFieldName('property').text); return v ? this.text(v, {}, d + 1) : null; }
    if (n.type === 'call_expression') { const f = n.childForFieldName('function'); let fn = null; if (f.type === 'identifier') fn = this.uniq(f.text)?.node; else if (f.type === 'member_expression') { const o = this.constObj(f.childForFieldName('object'), d); fn = o && this.prop(o, f.childForFieldName('property').text); } const b = fn?.childForFieldName?.('body'); if (fn?.type === 'arrow_function' && b && b.type !== 'statement_block') return this.fnUrl([b], fn, n, ctx, d, fn.fileOf ?? (f.type === 'identifier' ? this.uniq(f.text)?.file : null));
      const t = ctx.file && this.target(f, ctx); const tb = t?.node.childForFieldName('body'); if (tb && tb.type === 'statement_block' && tb.text.length < 700) return this.fnUrl(find(tb, 'return_statement', [], [...FN]).map((r) => kids(r)[0]).filter(Boolean), t.node, n, ctx, d, t.file); }
    return null;
  }
  // The URL a small helper builds, with this call's arguments put in. Of several returns, the most specific one counts.
  fnUrl(exprs, fn, call, ctx, d, file) {
    const ps = kids(fn.childForFieldName('parameters') ?? { namedChildren: [] }).map((p) => (p.childForFieldName('pattern') ?? p).text); const one = fn.childForFieldName('parameter'); if (one) ps.push(one.text); const as = kids(call.childForFieldName('arguments') ?? { namedChildren: [] });
    const ts = exprs.map((e) => this.text(e, { pnames: ps, file }, d + 1)).filter(Boolean); const size = (t) => t.replace(/\u0001\w+\u0001|\{\}/g, '').length; const t = ts.sort((a, b) => size(b) - size(a))[0]; if (!t || !size(t)) return null;
    return t.replace(/\u0001(\w+)\u0001/g, (m, k) => (as[ps.indexOf(k)] && this.text(as[ps.indexOf(k)], ctx, d + 1)) || '{}');
  }
  // The object argument of request({ url, method, data }) and of clients generated from an API file.
  options(args, f) {
    for (const a of args.slice(0, 2)) { if (a.type !== 'object') continue; const u = this.prop(a, 'url'); if (!u) continue; const m = unq(this.prop(a, 'method') ?? this.prop(a, 'type')); const p = f.type === 'member_expression' ? f.childForFieldName('property').text : ''; const t = unq(u) ?? u.text; if (VERB.has(m?.toLowerCase()) || (VERB.has(p) && /^[`'"]?\//.test(t)) || (/^(ajax|request)$/.test(p || f.text) && /^[`'"]?\/?[\w$]/.test(t))) return a; }
    return null;
  }
  // The URL of a wrapper with this call's arguments put in. Null when no argument says anything about it.
  fill(w, args, ctx) { let known = says(w.raw); const out = w.raw.replace(/\u0001(\w+)\u0001/g, (m, k) => { const i = k === w.param ? w.idx : w.names?.indexOf(k) ?? -1; if (i < 0) return '{}'; if (!args[i]) return ''; const t = this.text(args[i], ctx); if (t) known = true; return t ?? '{}'; }); return known ? out : null; }
  constObj(n, d) { if (n?.type === 'identifier') { let c = this.consts[n.text]?.node; while (c && /^(as|satisfies)_expression$/.test(c.type)) c = kids(c)[0]; return c?.type === 'object' ? c : null; } if (n?.type === 'member_expression') { const o = this.constObj(n.childForFieldName('object'), d); const v = o && this.prop(o, n.childForFieldName('property').text); return v?.type === 'object' ? v : null; } return null; }
  prop(o, k) { const p = kids(o).find((x) => x.type === 'pair' && x.childForFieldName('key').text.replace(/['"]/g, '') === k); return p?.childForFieldName('value'); }

  // ---- types ---------------------------------------------------------
  type(n, d = 0) {
    if (!n || d > 6) return ANY;
    if (n.type === 'type_annotation' || n.type === 'parenthesized_type' || n.type === 'readonly_type') return this.type(kids(n)[0], d);
    if (n.type === 'array_type') return { k: 'list', i: this.type(kids(n)[0], d + 1) };
    if (n.type === 'predefined_type') return /any|unknown|object/.test(n.text) ? ANY : VAL;
    if (n.type === 'literal_type') return VAL;
    if (n.type === 'object_type' || n.type === 'interface_body') { const o = obj(); for (const p of kids(n)) { if (p.type !== 'property_signature') { o.open = true; continue; } o.f[p.childForFieldName('name').text.replace(/['"]/g, '')] = { s: this.type(p.childForFieldName('type'), d + 1), opt: /^[^:]*\?/.test(p.text), line: line(p) }; } return o; }
    if (n.type === 'union_type') { const c = []; const w = (x) => { if (x.type === 'union_type') kids(x).forEach(w); else if (!/^(null|undefined)$/.test(x.text)) c.push(x); }; w(n); return c.length === 1 ? this.type(c[0], d + 1) : ANY; }
    if (n.type === 'intersection_type') { const o = obj(); for (const c of kids(n)) { const s = this.type(c, d + 1); if (s.k === 'obj') { Object.assign(o.f, s.f); o.open ||= s.open; o.src ??= s.src; o.srcFile ??= s.srcFile; } else o.open = true; } return o; }
    if (n.type === 'generic_type') { const [nm, a] = kids(n); const args = kids(a); if (/^(Array|ReadonlyArray)$/.test(nm.text)) return { k: 'list', i: this.type(args[0], d + 1) }; if (/^(Promise|Readonly|Reactive|Ref|ComputedRef|MaybeRef|UnwrapRef|DeepReadonly)$/.test(nm.text)) return this.type(args[0], d + 1); return ANY; }
    if (n.type === 'type_identifier') {
      const t = this.types[n.text]; if (t?.length !== 1) return ANY; const { node, file } = t[0]; if (kids(node).some((k) => k.type === 'type_parameters')) return ANY;
      let s = this.type(node.childForFieldName('body') ?? node.childForFieldName('value'), d + 1);
      if (s.k === 'obj') { s = { ...s, f: dict(s.f), src: n.text, srcFile: file }; for (const e of kids(node).filter((k) => /extends/.test(k.type))) for (const b of kids(e)) { const p = this.type(b, d + 1); if (p.k === 'obj') { for (const k in p.f) s.f[k] ??= { ...p.f[k], from: p.src, file: p.srcFile }; s.open ||= p.open; } else s.open = true; } for (const k in s.f) s.f[k].file ??= file; }
      return s;
    }
    return ANY;
  }

  // ---- payloads ------------------------------------------------------
  payload(n, ctx, d = 0) {
    if (!n || d > 5) return null;
    if (/^(parenthesized|as|satisfies|non_null)_expression$/.test(n.type)) return this.payload(kids(n)[0], ctx, d + 1);
    if (n.type === 'object') { const o = obj(); for (const p of kids(n)) { if (p.type === 'pair') { const k = p.childForFieldName('key'); if (k.type === 'computed_property_name') { o.open = true; continue; } const v = p.childForFieldName('value'); o.f[k.text.replace(/['"]/g, '')] = { lit: unq(v), s: v.type === 'object' ? this.payload(v, ctx, d + 1) : ANY, line: line(p) }; } else if (p.type === 'shorthand_property_identifier') o.f[p.text] = { s: ANY, line: line(p) }; else if (p.type === 'spread_element') { const s = this.payload(kids(p)[0], ctx, d + 1); if (s?.k === 'obj') { Object.assign(o.f, s.f); o.open ||= s.open; } else o.open = true; } else o.open = true; } return o; }
    if (n.type === 'call_expression' && /^JSON\.stringify$/.test(n.childForFieldName('function').text)) return this.payload(kids(n.childForFieldName('arguments'))[0], ctx, d + 1);
    if (n.type === 'identifier') { const l = ctx.locals?.[n.text]; if (l) { const s = this.payload(l, { ...ctx, locals: { ...ctx.locals, [n.text]: null } }, d + 1); if (s && ctx.body) { for (const m of ctx.body.matchAll(new RegExp(`\\b${n.text}(?:\\.(\\w+)|\\[\\s*(?:['"](\\w+)['"]|[^\\]]+)\\s*\\])\\s*=[^=>]`, 'g'))) { const k = m[1] ?? m[2]; if (k) s.f[k] ??= { s: ANY, opt: true }; else s.open = true; } } return s; } const t = ctx.ptypes?.[n.text]; if (t) { const s = this.type(t); return s.k === 'obj' ? { ...s, typed: true } : null; } }
    return null;
  }

  // ---- calls ---------------------------------------------------------
  tryCall(n, ctx) {
    let f = n.childForFieldName('function'); if (f?.type === 'await_expression') f = kids(f)[0]; const args = kids(n.childForFieldName('arguments') ?? { namedChildren: [] }); if (!f || !args.length || !args[0]) return null;
    const S = this.src[ctx.file]; let method, url = args[0], data = null, mode, optNode, verb, more = null, body$ = false;
    const isAx = (x) => S.axios.has(x) || this.axiosNames.has(x) || x === 'axios';
    if (f.type === 'identifier' && FETCHY.has(f.text)) { mode = f.text === 'fetch' ? 'fetch' : 'direct'; optNode = args[1]; if (optNode?.type === 'identifier' && ctx.locals?.[optNode.text]?.type === 'object') { const nm = optNode.text; optNode = ctx.locals[nm]; const b = ctx.body?.match(new RegExp(`\\b${nm}\\.body\\s*=\\s*(?:JSON\\.stringify\\()?(\\w+)`)); if (b) data = { type: 'identifier', text: b[1] }; } const m = optNode?.type === 'object' && this.prop(optNode, 'method'); method = m ? (unq(m) ?? '?').toUpperCase() : optNode && optNode.type !== 'object' ? '?' : 'GET'; if (optNode?.type === 'object' && kids(optNode).some((x) => x.type === 'shorthand_property_identifier' && x.text === 'method')) method = '?'; if (optNode?.type === 'object') data = this.prop(optNode, 'body') ?? data; }
    else if (f.type === 'identifier' && isAx(f.text) && args[0].type === 'object') { mode = 'axios'; url = this.prop(args[0], 'url'); method = (unq(this.prop(args[0], 'method')) ?? 'GET').toUpperCase(); data = this.prop(args[0], 'data'); if (!url) return null; }
    else if (f.type === 'identifier' && /^useSWR(Immutable)?$/.test(f.text)) { mode = 'axios'; method = 'GET'; const t = this.text(url, ctx); if (!t || !/^(\/|https?:|\{\})/.test(unmark(t))) return null; }
    else if ((optNode = this.options(args, f))) { mode = 'wrap'; url = this.prop(optNode, 'url'); const m = this.prop(optNode, 'method') ?? this.prop(optNode, 'type'); method = (unq(m) ?? f.childForFieldName('property')?.text ?? 'GET').replace('$', '').toUpperCase(); if (!VERB.has(method.toLowerCase())) method = unq(m) || m ? '?' : 'GET'; data = this.prop(optNode, 'data') ?? this.prop(optNode, 'body') ?? this.prop(optNode, 'json'); const q = this.prop(optNode, 'params') ?? this.prop(optNode, 'query'); if (!data && q) data = q; else if (q) more = q; if (!data && kids(optNode).some((x) => x.type === 'spread_element' || (x.type === 'shorthand_property_identifier' && /^(data|body|params|query)$/.test(x.text)))) { const sh = kids(optNode).find((x) => x.type === 'shorthand_property_identifier' && /^(data|body|params|query)$/.test(x.text)); if (sh) data = { type: 'identifier', text: sh.text }; } }
    else if (f.type === 'member_expression' && /^(GET|POST|PUT|PATCH|DELETE)$/.test(f.childForFieldName('property').text) && /^['"]\//.test(url.text)) { mode = 'axios'; method = f.childForFieldName('property').text; if (args[1]?.type === 'object') { data = this.prop(args[1], 'body'); const p = this.prop(args[1], 'params'); const q = p?.type === 'object' ? this.prop(p, 'query') : null; if (!data) data = q; else more = q; } }
    else if (f.type === 'member_expression' && VERB.has(verb = f.childForFieldName('property').text.replace(/^\$(?=\w)/, ''))) {
      if (/^\$/.test(f.childForFieldName('property').text)) body$ = true;
      const o = f.childForFieldName('object'); const rt = o.text; const last = rt.replace(/\(.*$/s, '').split('.').pop(); const first = rt.split(/[.(]/)[0];
      const ax = isAx(first) || isAx(last); if (!ax && !HTTP_HINT.test(last) && !HTTP_HINT.test(first)) return null; if (/^(app|router|server|request|req|searchParams|headers|cookies)$/i.test(last) && !ax) return null; if (args[1] && FN.has(args[1].type)) return null;
      mode = body$ ? 'direct' : ax ? 'axios' : 'wrap'; method = verb.toUpperCase(); if (['post', 'put', 'patch'].includes(verb)) data = args[1]; else if (verb === 'delete' && args[1]?.type === 'object') data = this.prop(args[1], 'data') ?? (ax ? null : args[1]);
    } else return null;
    const at = { file: ctx.file, line: line(n) }; const raw = this.text(url, ctx); const up = urlParam(raw, this.proxies); const mv = optNode?.type === 'object' && method === '?' ? this.prop(optNode, 'method')?.text.match(/^\w+/)?.[0] ?? 'method' : null; if (up && ctx.info && ctx.pnames.includes(up)) return this.wrap(ctx.info, { param: up, idx: ctx.pnames.indexOf(up), raw, method, names: ctx.pnames, mIdx: mv ? ctx.pnames.indexOf(mv) : -1, mode, bodyIdx: ctx.pnames.findIndex((p) => BODY.test(p)), ...at }); const u = normUrl(raw, this.cfg.hosts, this.proxies);
    if (!u) { if (!/^(url|input|path|endpoint|uri)$/.test(url.text) || mode !== 'fetch') this.unresolved.push({ ...at, method, why: 'URL is built at runtime', text: url.text.slice(0, 80) }); return null; }
    const T = kids(kids(n).find((k) => k.type === 'type_arguments') ?? { namedChildren: [] })[0];
    let send = data ? this.payload(data, ctx) : null, hasBody = !!data; if (more) { const q = this.payload(more, ctx); send = q && send ? { ...send, f: dict({ ...q.f, ...send.f }), open: q.open || send.open } : null; }
    // Query parameters count as input too: axios-style { params: {...} }.
    const opt = f.type === 'member_expression' && verb ? args[['post', 'put', 'patch'].includes(verb) ? 2 : 1] : null;
    if (opt?.type === 'object') { const sh = kids(opt).find((x) => x.type === 'shorthand_property_identifier' && x.text === 'params'); const pv = this.prop(opt, 'params'); if (pv || sh) { const q = this.payload(pv ?? { type: 'identifier', text: 'params' }, ctx); hasBody = true; send = q && (send || !data) ? { ...q, f: dict({ ...send?.f, ...q.f }), open: q.open || !!send?.open, typed: undefined } : null; } } else if (opt && opt.type !== 'undefined' && !FN.has(opt.type)) { hasBody = true; if (send) send = { ...send, open: true }; }
    return { app: this.app, method, ...u, ...at, fn: ctx.name, info: ctx.info, site: this.site(n), send, hasBody, mode, type: T ? this.type(T) : null };
  }

  // ---- evaluation ----------------------------------------------------
  evalFile(f) { this.cur = f; const ctx = { file: f, name: null, env: dict(), locals: this.locals(this.trees[f], true), ptypes: dict(), ret: null }; this.ev(this.trees[f], ctx); }
  locals(n, top) { const m = dict(); for (const d of find(n, 'variable_declarator', [], top ? [...FN] : [])) { const k = d.childForFieldName('name'), v = d.childForFieldName('value'); if (k?.type === 'identifier' && v) m[k.text] = k.text in m ? null : v; } return m; }
  enterFn(n, ctx, name) {
    const ptypes = dict(ctx.ptypes); for (const p of find(n.childForFieldName('parameters') ?? { namedChildren: [] }, ['required_parameter', 'optional_parameter'])) { const k = p.childForFieldName('pattern'), t = p.childForFieldName('type'); if (k) ptypes[k.text] = t ?? null; }
    const b = n.childForFieldName('body'); const pn = kids(n.childForFieldName('parameters') ?? { namedChildren: [] }).map((p) => p.childForFieldName('pattern')?.text); const c = { ...ctx, name: name ?? ctx.name, info: this.infos?.get(`${ctx.file}:${n.startIndex}`) ?? ctx.info, pnames: name ? pn : ctx.pnames, env: dict(ctx.env), locals: dict({ ...ctx.locals, ...this.locals(b ?? n) }), ptypes, ret: null, body: b && ctx.body?.includes(b.text) ? ctx.body : b?.text ?? '' }; return [c, b];
  }
  runFn(n, ctx, name, bind) { const [c, b] = this.enterFn(n, ctx, name); if (bind !== undefined) { const p = n.childForFieldName('parameter') ?? kids(n.childForFieldName('parameters') ?? { namedChildren: [] })[0]; if (p) this.bind(/_parameter$/.test(p.type) ? p.childForFieldName('pattern') : p, bind, c); } const v = this.ev(b, c); return b?.type === 'statement_block' ? c.ret : v; }
  bind(p, v, ctx) {
    if (!p) return; if (p.type === 'identifier') { ctx.env[p.text] = v; return; }
    if (p.type === 'array_pattern') { if (v) kids(p).forEach((c) => this.bind(c, null, ctx)); return; }
    if (p.type !== 'object_pattern') return;
    for (const c of kids(p)) {
      if (c.type === 'shorthand_property_identifier_pattern') ctx.env[c.text] = this.get(v, c.text, c, ctx);
      else if (c.type === 'pair_pattern') this.bind(c.childForFieldName('value'), this.get(v, c.childForFieldName('key').text, c, ctx), ctx);
      else if (c.type === 'object_assignment_pattern') { const k = kids(c)[0]; ctx.env[k.text] = this.get(v, k.text, c, ctx); }
    }
  }
  item(v) { return v && { ...v, stage: 'body', path: [...v.path, '[]'] }; }
  get(v, k, n, ctx) {
    if (!v) return null; const m = v.call.mode;
    if (v.cls) { const e = this.envKey(v.cls, k); return e ? { ...v, cls: null, stage: 'body', path: [...v.path, e] } : null; }
    if (v.stage === 'resp') { if (m === 'axios') return k === 'data' ? { ...v, stage: 'body' } : null; if (m === 'fetch') return null; }
    if (NOTFIELD.has(k)) return null;
    const r = { ...v, stage: 'body', path: [...v.path, k] }; if (v.stage === 'resp' && k === 'data' && m === 'wrap') r.path = r.path.map((x) => x), r.maybe = true;
    this.read(r, { file: ctx.file, line: line(n), maybe: r.maybe, soft: ctx.soft || /^\s*\?\?/.test(n.parent?.nextSibling?.text ?? '') }); return r;
  }
  ev(n, ctx) {
    if (!n) return null;
    switch (n.type) {
      case 'await_expression': case 'parenthesized_expression': case 'as_expression': case 'non_null_expression': case 'satisfies_expression': return this.ev(kids(n)[0], ctx);
      case 'identifier': { if (n.text in ctx.env) return ctx.env[n.text]; if (this.fns[n.text] && /^(pair|arguments|jsx_expression)$/.test(n.parent?.type)) { const to = this.target(n, ctx); if (to && to !== ctx.info) this.calledBy(to, { file: ctx.file, fn: ctx.name, line: line(n), info: ctx.info, site: this.site(n) }); } return null; }
      case 'function_declaration': case 'method_definition': { const nm = n.childForFieldName('name').text; const r = this.runFn(n, ctx, nm); const inf = this.infos.get(`${ctx.file}:${n.startIndex}`); if (r && inf) inf.ret = r; if (r && this.uniq(nm)) this.returns[nm] = r; return null; }
      case 'arrow_function': case 'function_expression': { const p = n.parent; const nm = p && /variable_declarator|pair|public_field/.test(p.type) ? (p.childForFieldName('name') ?? p.childForFieldName('key'))?.text : null; const r = this.runFn(n, ctx, nm); const inf = this.infos?.get(`${ctx.file}:${n.startIndex}`); if (r && inf) inf.ret = r; if (r && nm && this.uniq(nm)) this.returns[nm] = r; return null; }
      case 'variable_declarator': { const v = this.ev(n.childForFieldName('value'), ctx); this.bind(n.childForFieldName('name'), v, ctx); const t = n.childForFieldName('type'); if (v && t && v.stage && !v.path.length && !v.call.type) v.call.type = this.type(t); return null; }
      case 'assignment_expression': { const v = this.ev(n.childForFieldName('right'), ctx); const l = n.childForFieldName('left'); if (l.type === 'identifier') ctx.env[l.text] = v; else this.ev(l, ctx); return v; }
      case 'return_statement': { const v = this.ev(kids(n)[0], ctx); ctx.ret ??= v; return null; }
      case 'for_in_statement': { const v = this.ev(n.childForFieldName('right'), ctx); const l = n.childForFieldName('left'); if (/\bof\b/.test(n.childForFieldName('operator')?.text ?? 'of')) this.bind(l, this.item(v), ctx); this.ev(n.childForFieldName('body'), ctx); return null; }
      case 'member_expression': { const v = this.ev(n.childForFieldName('object'), ctx); return this.get(v, n.childForFieldName('property').text, n.childForFieldName('property'), ctx); }
      case 'subscript_expression': { const v = this.ev(n.childForFieldName('object'), ctx); const i = n.childForFieldName('index'); if (!v) { this.ev(i, ctx); return null; } if (unq(i) !== null) return this.get(v, unq(i), i, ctx); return i.type === 'number' ? this.item(v) : null; }
      case 'binary_expression': { const [a, b] = kids(n); const alt = /^(\?\?|\|\|)$/.test(n.childForFieldName('operator')?.text); const o = ctx.soft; if (alt) ctx.soft = true; const x = this.ev(a, ctx); ctx.soft = o; this.ev(b, ctx); return /^(\?\?|\|\|)$/.test(n.childForFieldName('operator')?.text) ? x : null; }
      case 'call_expression': return this.evCall(n, ctx);
      case 'new_expression': { const as = kids(n.childForFieldName('arguments') ?? { namedChildren: [] }); const cn = n.childForFieldName('constructor')?.text; let v = null; as.forEach((a, i) => { const x = this.ev(a, ctx); if (!i) v = x; }); return v && this.klass[cn] ? { ...v, stage: 'body', cls: cn } : null; }
      default: for (const c of kids(n)) this.ev(c, ctx); return null;
    }
  }
  evCall(n, ctx) {
    let f = n.childForFieldName('function'); if (f?.type === 'await_expression') f = kids(f)[0]; const args = kids(n.childForFieldName('arguments') ?? { namedChildren: [] });
    const c = this.call(`${ctx.file}:${n.startIndex}:${n.endIndex}`, () => this.tryCall(n, ctx));
    if (c) {
      if (c.mode === 'wrap' && !c.template && !c.joined) { const w = this.target(f, ctx)?.wrapper; if (w && (w.raw.match(/\u0001\w+\u0001/g)?.length ?? 0) > 1) { const raw = this.fill(w, args, ctx); const u = raw && normUrl(raw, this.cfg.hosts, this.proxies); if (u && u.segs.length > c.segs.length) { Object.assign(c, u); c.joined = true; } } }
      args.forEach((a) => this.ev(a, ctx)); if ((args[0]?.type === 'identifier' ? ctx.locals?.[args[0].text] : args[0])?.type === 'ternary_expression' || kids(args[0] ?? { namedChildren: [] }).some((x) => x.type === 'template_substitution' && (kids(x)[0]?.type === 'ternary_expression' || ctx.locals?.[kids(x)[0]?.text]?.type === 'ternary_expression'))) { const b = this.call(`${ctx.file}:${n.startIndex}:b`, () => this.tryCall(n, { ...ctx, pick: 1 })); if (b && b.url !== c.url && !b.template && !c.template) { b.twin = c; c.twin = b; } }
      const own = c.mode === 'wrap' ? this.target(f, ctx) : null; if (own && own !== ctx.info && own.ret?.call.template && own.ret.call !== c) { if (c.type && own.ret.cls) c.typeAt = [this.dataKey(own.ret.cls)].filter(Boolean); return { ...own.ret, call: c }; }
      return { call: c, path: [], stage: c.mode === 'direct' ? 'body' : 'resp' };
    }
    if (f?.type === 'member_expression') {
      const o = f.childForFieldName('object'), p = f.childForFieldName('property').text; const v = this.ev(o, ctx);
      if (v?.cls) { args.forEach((a) => this.ev(a, ctx)); const k = this.envKey(v.cls, p); return k ? { ...v, cls: null, stage: 'body', path: [...v.path, k] } : null; }
      if (v) {
        const cb = args[0] && FN.has(args[0].type) ? args[0] : null;
        if ((p === 'json' || (p === 'text' && v.call.mode === 'fetch')) && !args.length) return { ...v, stage: 'body' };
        if (p === 'then') { const r = cb ? this.runFn(cb, ctx, null, v) : null; if (args[1]) this.ev(args[1], ctx); return r; }
        if (p === 'catch' || p === 'finally') { args.forEach((a) => this.ev(a, ctx)); return v; }
        if (ARR.has(p) && cb) { const r = this.runFn(cb, ctx, null, this.item(v)); return p === 'filter' || p === 'sort' ? v : p === 'find' ? this.item(v) : null; }
        args.forEach((a) => this.ev(a, ctx)); return null;
      }
    }
    args.forEach((a) => this.ev(a, ctx));
    const name = f?.type === 'identifier' ? f.text : f?.type === 'member_expression' ? f.childForFieldName('property').text : null;
    const wt = this.target(f, ctx); if (wt?.wrapper) { const w = this.viaWrapper(wt, `${ctx.file}:${n.startIndex}:${n.endIndex}`, (w) => { let t = args[w.idx] && this.text(args[w.idx], ctx); const at = { file: ctx.file, line: line(n) }; const wm = w.mIdx >= 0 && args[w.mIdx] ? unq(args[w.mIdx])?.toUpperCase() ?? '?' : w.method; const mUp = w.mIdx >= 0 && args[w.mIdx]?.type === 'identifier' ? ctx.pnames?.indexOf(args[w.mIdx].text) ?? -1 : -1; const raw = this.fill(w, args, ctx); if (raw && !t) t = '{}'; if (!t) { if (args[w.idx]) this.unresolved.push({ ...at, method: w.method, why: 'URL is built at runtime', text: args[w.idx].text.slice(0, 80) }); return null; } const up = urlParam(raw, this.proxies); if (up && ctx.info && ctx.pnames?.includes(up)) return this.wrap(ctx.info, { param: up, idx: ctx.pnames.indexOf(up), raw, method: wm, names: ctx.pnames, mIdx: mUp, mode: w.mode, bodyIdx: ctx.pnames.findIndex((p) => BODY.test(p)), ...at }); const u = normUrl(raw, this.cfg.hosts, this.proxies); const bd = args[w.bodyIdx]; const T = kids(kids(n).find((k) => k.type === 'type_arguments') ?? { namedChildren: [] })[0]; return u ? { app: this.app, ...u, method: wm, file: ctx.file, line: line(n), fn: ctx.name, info: ctx.info, site: this.site(n), send: bd ? this.payload(bd, ctx) : null, hasBody: !!bd, type: T ? this.type(T) : null } : null; }); if (w) return w.stage === 'gone' ? null : w; }
    const to = this.target(f, ctx); if (to) { if (to !== ctx.info) this.calledBy(to, { file: ctx.file, fn: ctx.name, line: line(n), info: ctx.info, site: this.site(n) }); return to.ret ? { ...to.ret } : null; }
    return null;
  }
}
