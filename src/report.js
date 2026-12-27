// Text and JSON for "old-app" and "diff".
import fs from 'fs';
import path from './path.js';
import { oldApp, oldApps, diff } from './compat.js';

const V = { 'new-endpoint': 'NEW ENDPOINT', 'new-name': 'SAME ENDPOINT, NEW FIELD NAME', 'keep-route': 'KEEP THE OLD ROUTE', 'same-endpoint': 'SAME ENDPOINT, SMALL FIX', check: 'CHECK' };
const names = (l, n = 3) => l.slice(0, n).join(', ') + (l.length > n ? ` and ${l.length - n} more` : '');
export async function oldAppReport(cfg, version, o) {
  const r = version ? await oldApp(cfg, version, { app: o.app, apiVersion: o.apiVersion }) : await oldApps(cfg, { app: o.app, last: o.last }); const many = r.versions; version ??= r.version; const of = (b) => (many?.length > 1 && b.versions.length < many.length ? ` [${b.versions.join(', ')}]` : ''); const at = (x) => o.rel(r.home(x.file), x.line); const bad = r.endpoints.filter((e) => e.breaks.length), look = r.endpoints.filter((e) => e.verdict === 'check'), code = r.endpoints.filter((e) => e.verdict === 'code-only');
  if (o.html) { const { oldAppHtml } = await import('./report-html.js'); const f = path.resolve(o.out ?? 'api-old-app.html'); fs.writeFileSync(f, oldAppHtml(r, at, o.title ?? 'App version')); console.log(`Wrote ${o.rel(f)}: ${bad.length} endpoint${bad.length === 1 ? '' : 's'} would break ${many ? 'an older version' : `version ${version}`}. Open it in a browser.`); }
  else if (o.json) console.log(JSON.stringify({ version, versions: many, found: r.how, released: r.when, comparedWithApiAtRelease: r.baseline, notes: r.notes, calls: r.calls, linked: r.linked, endpoints: r.endpoints.map((e) => ({ endpoint: e.endpoint, verdict: e.verdict, at: e.at && at(e.at), usedBy: e.used.map((f) => o.rel(r.home(f))), breaks: e.breaks.map((b) => ({ problem: b.msg, versions: b.versions, fix: b.fix, at: at(b) })), check: e.look.map((b) => ({ note: b.msg, at: at(b) })), newRefusals: e.refuses, codeChanged: !!e.code })) }, null, 1));
  else {
    if (many) { console.log('The latest released app versions with the API as it is now\n'); for (const v of many) console.log(`  ${v.name.padEnd(12)} ${v.when?.slice(0, 10)}  ${v.breaks ? `${v.breaks} endpoint${v.breaks > 1 ? 's' : ''} would break` : 'nothing found that breaks'}`); console.log(''); } else console.log(`App version ${version} (${r.how}, ${r.when?.slice(0, 10)}) with the API as it is now\n`); for (const n of r.notes) console.log(`Note: ${n}.`); if (r.notes.length) console.log('');
    for (const e of [...bad, ...look]) {
      console.log(`${V[e.verdict]}  ${e.endpoint}${e.at ? '  ' + at(e.at) : ''}`); if (e.used.length) console.log(`  used by   ${names(e.used.map((f) => o.rel(r.home(f))))}`);
      const g = new Map(); for (const b of e.breaks) (g.get(b.msg) ?? g.set(b.msg, []).get(b.msg)).push(b); for (const [m, l] of g) { console.log(`  breaks    ${m}${of(l[0])}  (${at(l[0])}${l.length > 1 ? ` and ${l.length - 1} more` : ''})`); console.log(`  fix       ${l[0].fix}`); } for (const b of e.look) console.log(`  check     ${b.msg}${of(b)}`); if (e.refuses) { console.log('  check     New reasons to turn a request away. Can the old app run into them?'); for (const x of e.refuses.slice(0, 6)) console.log(`              "${x.msg}"${x.code ? ` (${x.code})` : ''}`); if (e.refuses.length > 6) console.log(`              and ${e.refuses.length - 6} more`); } if (e.verdict === 'new-endpoint' && new Set(e.breaks.map((b) => b.key)).size > 4) console.log('  why       So much changed that one endpoint for both versions gets hard to follow'); console.log('');
    }
    if (code.length) console.log(`Code changed, but the fields look the same. Test these with the old app: ${names(code.map((e) => e.endpoint), 12)}\n`);
    console.log(bad.length ? `${bad.length} endpoint${bad.length > 1 ? 's' : ''} would break ${many ? 'an older version' : `version ${version}`}.` : `Nothing was found that breaks ${many ? 'these versions' : `version ${version}`}.`); console.log(`${r.linked} of ${r.calls} calls in ${many ? 'the newest of them' : 'that version'} were matched to the API.${r.unread ? ` ${r.unread} places could not be read.` : ''} Meaning is not checked, such as a total that is now calculated in another way.`);
  }
  process.exitCode = bad.length || (o.strict && look.length) ? 1 : 0;
}
export async function diffReport(cfg, ref, o) {
  const r = await diff(cfg, ref); const at = (f) => o.rel(r.home(f.file), f.line); const errs = r.fresh.filter((f) => f.level === 'error').length; const api = [...r.removed.map((e) => ({ endpoint: e, what: ['removed'], callers: [] })), ...r.changed];
  if (o.json) console.log(JSON.stringify({ comparedWith: ref, notes: r.notes, newProblems: r.fresh.map((f) => ({ level: f.level, problem: f.msg, endpoints: f.endpoints, at: at(f) })), fixed: r.fixed.map((f) => ({ problem: f.msg, at: at(f) })), added: r.added, changed: api.map((x) => ({ ...x, callers: x.callers.map((f) => o.rel(f)) })) }, null, 1));
  else {
    for (const n of r.notes) console.log(`Note: ${n}.`); if (r.notes.length) console.log('');
    if (api.length || r.added.length) { console.log('API changes'); for (const x of api) { console.log(`  ${x.endpoint}`); for (const w of x.what.slice(0, 12)) console.log(`    ${w}`); if (x.what.length > 12) console.log(`    and ${x.what.length - 12} more`); if (x.callers.length) console.log(`    used by ${names(x.callers.map((f) => o.rel(f)))}`); } if (r.added.length) console.log(`  new: ${names(r.added, 12)}`); console.log(''); }
    for (const f of r.fresh) console.log(`${f.level.padEnd(7)} ${at(f)}\n        ${f.msg}\n        ${names(f.endpoints)}\n`);
    console.log(`Compared with ${ref}: ${errs} new errors, ${r.fresh.length - errs} new warnings, ${r.fixed.length} fixed.`);
  }
  process.exitCode = errs || (o.strict && r.fresh.length) ? 1 : 0;
}
// The page alone, for the full map.
export async function oldAppPage(cfg, version, o) { const r = version ? await oldApp(cfg, version, o) : await oldApps(cfg, o); const { oldAppHtml } = await import('./report-html.js'); return { html: oldAppHtml(r, (x) => o.rel(r.home(x.file), x.line)), breaks: r.endpoints.filter((e) => e.breaks.length).length, version: r.version }; }
