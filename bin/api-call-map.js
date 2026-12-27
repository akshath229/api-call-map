#!/usr/bin/env node
import path from '../src/path.js';
import fs from 'fs';
import { scan, check, lookup } from '../src/core.js';
const HELP = `api-call-map: see which screen calls which API, and find where they do not match

  api-call-map check [dirs...]              find mismatches (exit code 1 on errors)
  api-call-map who <METHOD> <path> [dirs]   handler, fields and callers of one endpoint
  api-call-map impact <Resource|"METHOD /path"> <field> [dirs]   what breaks if a response field goes
  api-call-map page <name> [dirs]           API calls of one screen, in order
  api-call-map map [dirs]                   write a visual map to api-call-map.html
  api-call-map unused [dirs]                fields the API ignores, response fields nobody reads, endpoints nobody calls
  api-call-map old-app [version] [dirs]     do app versions that people still have work with today's API?
  api-call-map diff <branch> [dirs]         what your changes break, compared with a branch such as main
  api-call-map stats [dirs]                 what was found and what could not be read

  dirs: the folders of your API and apps. Not Laravel? Name an OpenAPI or Swagger file in place of the API folder.

  --json    machine-readable output
  --strict  warnings also fail the check
  For old-app: without a version, the latest 3 released ones are checked (--last=5 for more). A version is a Git tag, a version from pubspec.yaml or package.json, a commit or a date. --html writes a page. --app=<folder>, --api-version=<ref>
  For map: --old-app adds the result of old-app, --app=<name> one app only, --all include unused endpoints, --out=<file>, --title=<text>
Settings (optional) go in api-call-map.json: {"roots": ["api","mobile"], "hosts": ["api.example.com"], "ignore": ["GET /health"]}`;
const argv = process.argv.slice(2); const flags = new Set(argv.filter((a) => a.startsWith('--'))); const [cmd, ...rest] = argv.filter((a) => !a.startsWith('--'));
if (!cmd || flags.has('--help') || !['check', 'who', 'impact', 'stats', 'map', 'page', 'unused', 'old-app', 'diff'].includes(cmd)) { console.log(HELP); process.exit(cmd ? 2 : 0); }
const take = { check: 0, stats: 0, map: 0, unused: 0, page: 1, 'old-app': 1, diff: 1, who: 2, impact: 2 }[cmd]; if (cmd === 'old-app' && (!rest.length || fs.existsSync(rest[0]))) rest.unshift(''); /* no version named */ if (rest.length < take) { console.log(HELP); process.exit(2); }
const q = rest.slice(0, take); const base = process.cwd(); let file = {}; try { file = JSON.parse(fs.readFileSync('api-call-map.json', 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { console.error(`api-call-map.json: ${e.message}`); process.exit(2); } }
const roots = (rest.slice(take).length ? rest.slice(take) : file.roots ?? ['.']).map((r) => path.resolve(r)); for (const r of roots) if (!fs.existsSync(r)) { console.error(`Not found: ${r}`); process.exit(2); }
const J0 = flags.has('--json'), opt0 = (n) => argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3), rel0 = (f, l) => (f ? path.relative(base, f) + (l ? ':' + l : '') : '');
if (cmd === 'old-app' || cmd === 'diff') { try { await import('../src/report.js').then((m) => m[cmd === 'diff' ? 'diffReport' : 'oldAppReport']({ ...file, base, roots }, q[0] || undefined, { json: J0, last: Number(opt0('last')) || 3, app: opt0('app'), apiVersion: opt0('api-version'), html: flags.has('--html'), out: opt0('out'), title: opt0('title'), rel: rel0, strict: flags.has('--strict') })); } catch (e) { if (process.env.API_CALL_MAP_DEBUG) throw e; console.error(e.message); process.exit(2); } process.exit(); }
let g; try { g = await scan({ ...file, base, roots }); } catch (e) { if (process.env.API_CALL_MAP_DEBUG) throw e; console.error(e.message); process.exit(2); } const rel = (f, l) => (f ? path.relative(base, f) + (l ? ':' + l : '') : ''); const J = flags.has('--json');
if (!g.routes.length && !J && cmd !== 'map' && cmd !== 'page') console.log('No API was found to compare with. Add the folder of your Laravel API, or an OpenAPI/Swagger file: api-call-map check openapi.json .\n');
const fieldList = (s, d = 0) => { if (!s || s.k === 'any') return 'unknown'; if (s.k === 'val') return ''; if (s.k === 'list') return '[' + fieldList(s.i, d) + ']'; return Object.entries(s.f).map(([k, v]) => k + (v.req ? '*' : v.opt ? '?' : '') + (d < 2 && ['obj', 'list'].includes(v.s?.k) ? `{${fieldList(v.s, d + 1).replace(/^\[(.*)\]$/s, '[]$1')}}` : '')).join(', ') + (s.open ? ', ...' : ''); };
const usedBy = (c) => { const u = [...new Map(c.usedBy.map((x) => [x.file + x.fn, x])).values()]; return u.length ? '\n' + u.slice(0, 8).map((x) => `      <- ${x.fn ?? '(top level)'}  ${rel(x.file, x.line)}`).join('\n') + (u.length > 8 ? `\n      ... ${u.length - 8} more` : '') : ''; };
if (cmd === 'map') {
  const { mapData, mapHtml } = await import('../src/map.js'); const opt = (n) => argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3); const app = opt('app'); const withOld = flags.has('--old-app') || opt('old-app'); const old = withOld ? await (await import('../src/report.js')).oldAppPage({ ...file, base, roots }, opt('old-app') || undefined, { rel }).catch((e) => { console.error(`Old app versions: ${e.message}`); return null; }) : null; const d = mapData(g, { app, all: flags.has('--all'), title: opt('title') });
  if (!d.apps.length) { console.error(app ? `No app named "${app}". Found: ${g.apps.filter((a) => a.calls !== undefined).map((a) => a.name).join(', ')}` : 'No app that calls an API was found.'); process.exit(2); }
  const out = path.resolve(opt('out') ?? 'api-call-map.html'); if (old) d.old = old; fs.writeFileSync(out, mapHtml(d)); console.log(`Wrote ${rel(out)}: ${d.eps.length} endpoints in ${d.apps.map((a) => a.name).join(', ')}. Open it in a browser.`);
} else if (cmd === 'unused') {
  const { unused } = await import('../src/unused.js'); const u = unused(g, g.envelope); const at = (x) => ({ ...x, file: rel(x.file) });
  if (J) console.log(JSON.stringify({ ignored: u.ignored.map(at), unread: u.unread.map(at), uncalled: u.uncalled.map(at) }, null, 1));
  else {
    const list = (t, l, f) => { console.log(`${t}: ${l.length}`); for (const x of l) console.log('  ' + f(x)); console.log(''); };
    list('Sent, but the API does not read them', u.ignored, (x) => `${x.field}  ${rel(x.file, x.line)}  (${x.endpoints.slice(0, 2).join(', ')})`);
    list('Endpoints with response fields that no app seems to read', u.unread, (x) => `${x.endpoint}: ${x.fields.join(', ')}`);
    list('Endpoints that no scanned app calls', u.uncalled, (x) => `${x.endpoint}  ${rel(x.file, x.line)}`);
    console.log('Check before removing anything: other apps, webhooks and code that could not be read may still use it.');
  }
} else if (cmd === 'page') {
  const { mapData } = await import('../src/map.js'); const d = mapData(g); const w = q[0].toLowerCase(); const bn = (f) => f.split('/').pop().replace(/\.\w+$/, '').toLowerCase(); let ps = d.pages.filter((p) => bn(p.f) === w || p.f.toLowerCase() === w); if (!ps.length) ps = d.pages.filter((p) => p.f.toLowerCase().includes(w));
  if (!ps.length) { console.log(`No screen matching "${q[0]}" calls the API.`); process.exitCode = 1; } else if (ps.length > 5) console.log(`${ps.length} screens match. Be more specific:\n` + ps.map((p) => '  ' + p.f).join('\n'));
  else if (J) console.log(JSON.stringify(ps.map((p) => ({ file: p.f, groups: p.g.map((x) => ({ when: x.t, fn: x.fn, calls: x.items.map((y) => ({ endpoint: `${d.eps[y.e].m} ${d.eps[y.e].u}`, places: y.n, loop: !!y.loop, timer: !!y.timer, together: !!y.par })) })) }))));
  else for (const p of ps) { console.log(p.f); for (const x of p.g) { console.log(`  ${{ load: 'When the screen opens', change: 'When data changes or an event fires', action: x.label ? `When ${x.label} fires` : x.fn ? `When ${x.fn}() runs` : 'When the user acts', unknown: 'Order not known' }[x.t]}${x.via ? '  in ' + x.via.split('/').pop() : ''}${x.dup ? ` (line ${x.line})` : ''}`); x.items.forEach((y, i) => console.log(`    ${x.t === 'unknown' ? '-' : i + 1 + '.'} ${d.eps[y.e].m} ${d.eps[y.e].u}${y.n > 1 ? `  from ${y.n} places` : ''}${y.loop ? '  in a loop' : ''}${y.timer ? '  on a timer' : ''}${y.par ? '  together with others' : ''}`)); } }
} else if (cmd === 'check') {
  const ig = new Set(file.ignore ?? []); const fs_ = check(g).filter((f) => !f.endpoints.every((e) => ig.has(e))); const errs = fs_.filter((f) => f.level === 'error').length;
  if (J) console.log(JSON.stringify(fs_.map(({ route, group, also, ...f }) => ({ ...f, also: also?.map((x) => rel(x.file, x.line)), file: rel(f.file), refFile: rel(f.refFile) || undefined })), null, 1));
  else {
    for (const f of fs_) { console.log(`${f.level.padEnd(7)} ${rel(f.file, f.line)}${f.also?.length ? ` and ${f.also.length} more place${f.also.length > 1 ? 's' : ''}` : ''}\n        ${f.msg}\n        ${f.endpoints.slice(0, 3).join(', ')}${f.endpoints.length > 3 ? ` and ${f.endpoints.length - 3} more` : ''}${f.ref ? `  [${f.ref}${f.refFile ? ' ' + rel(f.refFile, f.refLine) : ''}]` : ''}\n`); }
    const L = g.calls.filter((c) => c.status === 'linked').length; console.log(`${errs} errors, ${fs_.length - errs} warnings. ${L} of ${g.calls.length} calls linked to ${g.routes.length} routes.${g.unresolved.length ? ` ${g.unresolved.length} places could not be read (api-call-map stats).` : ''}`);
  }
  process.exitCode = errs || (flags.has('--strict') && fs_.length) ? 1 : 0;
} else if (cmd === 'who') {
  const m = q[0].toUpperCase(), want = q[1].replace(/^\/?/, '/').replace(/\{[^}]*\}|:\w+/g, '{}'); const n = (p) => p.replace(/\{[^}]*\}/g, '{}'); const rs = g.routes.filter((r) => (m === 'ANY' || r.method === m) && (n(r.path) === want || n(r.path).replace(/^(\/(api|v\d+))+(?=\/)/, '') === want || (r.alt && n('/' + r.alt.join('/')) === want)));
  if (!rs.length) { console.log(`No route ${m} ${q[1]}.`); const w = want.split('/').filter((x) => x && x !== '{}').at(-1); const near = g.routes.filter((r) => r.path.includes(w)).slice(0, 8); if (near.length) console.log('Similar:\n' + near.map((r) => `  ${r.method} ${r.path}`).join('\n')); process.exitCode = 1; }
  for (const r of rs) { if (J) { console.log(JSON.stringify({ method: r.method, path: r.path, handler: r.handler, at: rel(r.handlerFile, r.handlerLine), request: r.request && fieldList(r.request), response: fieldList(r.response), callers: (r.calls ?? []).map((c) => ({ at: rel(c.file, c.line), fn: c.fn, usedBy: c.usedBy.map((u) => rel(u.file, u.line)) })) })); continue; }
    console.log(`${r.method} ${r.path}\n  ${r.spec ? 'described' : 'handler  '} ${r.spec ? '' : r.handler + '  '}${rel(r.handlerFile ?? r.file, r.handlerLine ?? r.line)}\n  accepts   ${r.request ? fieldList(r.request) + (r.request.src ? `  [${r.request.src}]` : '') : 'unknown'}\n  returns   ${fieldList(r.response)}${r.resource ? `  [${r.resource}]` : ''}`);
    if (!r.calls?.length) console.log('  called by nothing that was found'); for (const c of r.calls ?? []) console.log(`  called by ${c.fn ?? '(top level)'}  ${rel(c.file, c.line)}${usedBy(c)}`); }
} else if (cmd === 'impact') {
  const [t, field] = q; const isR = /^[A-Z]+ \//.test(t); const hits = []; let known = false;
  for (const r of g.routes) { if (isR ? `${r.method} ${r.path}` !== t && `${r.method} ${r.path}`.replace(/ \/api\//, ' /') !== t : r.resource !== t && !r.schemas?.has(t)) continue; known = true; for (const c of r.calls ?? []) { for (const x of c.reads) { if (x.path.includes(field)) hits.push({ at: rel(x.file, x.line), endpoint: `${r.method} ${r.path}`, app: c.app, how: 'reads it' }); } const w = (s, d = 0) => s && d < 6 && (s.k === 'list' ? w(s.i, d + 1) : s.k === 'obj' && Object.entries(s.f).forEach(([k, v]) => { if (k === field) hits.push({ at: rel(v.file ?? s.srcFile ?? c.file, v.line), endpoint: `${r.method} ${r.path}`, app: c.app, how: `in type ${s.src ?? ''}` }); w(v.s, d + 1); })); w(c.type); } }
  const u = [...new Map(hits.map((h) => [h.at, h])).values()]; if (J) console.log(JSON.stringify(u)); else if (!known) { console.log(`Nothing named ${t} was found.`); process.exitCode = 1; } else if (!u.length) console.log(`No client code that was read uses "${field}" from ${t}.`); else { console.log(`Removing or renaming "${field}" in ${t} affects ${u.length} place${u.length > 1 ? 's' : ''}:`); for (const h of u) console.log(`  ${h.at}  ${h.how}  (${h.endpoint})`); }
} else {
  const by = {}; for (const c of g.calls) (by[c.status] ??= []).push(c); if (J) console.log(JSON.stringify({ apps: g.apps, status: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])), unresolved: g.unresolved.length }));
  else { for (const a of g.apps) console.log(`${a.kind.padEnd(22)} ${a.name}  ${a.routes !== undefined ? a.routes + ' routes' : a.calls + ' calls'}`); console.log('Calls: ' + Object.entries(by).map(([k, v]) => `${v.length} ${k}`).join(', ')); const known = g.routes.filter((r) => r.response.k !== 'any').length; console.log(`Response fields known for ${known} of ${g.routes.length} routes`); for (const c of by.ambiguous ?? []) console.log(`  ambiguous  ${rel(c.file, c.line)}  ${c.method} ${c.url}  could be ${c.options.join(' | ')}`); for (const u of g.unresolved) console.log(`  not read   ${rel(u.file, u.line)}  ${u.why}${u.text ? ': ' + u.text.replace(/\s+/g, ' ') : ''}`); }
}
