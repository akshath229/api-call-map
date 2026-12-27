// Reads an earlier state of a project from Git into a temporary folder. The project and its Git index stay untouched.
import fs from 'fs';
import os from 'os';
import path from './path.js';
import { execFileSync } from 'child_process';

const git = (dir, args, env) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, env: { ...process.env, ...env } }).trim();
const ask = (dir, args) => { try { return git(dir, args); } catch { return ''; } };
const commit = (dir, ref) => (ref.startsWith('-') ? '' : ask(dir, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]));
const temps = [];
process.on('exit', () => { for (const t of temps) fs.rmSync(t, { recursive: true, force: true }); });

export const inGit = (dir) => ask(dir, ['rev-parse', '--is-inside-work-tree']) === 'true';
export const topOf = (dir) => ask(dir, ['rev-parse', '--show-toplevel']);
export const dateOf = (dir, c) => ask(dir, ['show', '-s', '--format=%cI', c]);
export const atDate = (dir, date) => ask(dir, ['rev-list', '-1', `--before=${date}`, 'HEAD']);
export const mergeBase = (dir, ref) => { const c = commit(dir, ref) || commit(dir, `origin/${ref}`); return c && (ask(dir, ['merge-base', c, 'HEAD']) || c); };
export const tags = (dir) => ask(dir, ['tag', '--sort=-creatordate']).split('\n').filter(Boolean);
// A version can be a tag, a version number in pubspec.yaml or package.json, a branch or commit, or a date.
export function findVersion(dir, v) {
  for (const t of [v, `v${v}`, v.replace(/^v/, '')]) { const c = commit(dir, `refs/tags/${t}`); if (c) return { commit: c, how: `tag ${t}` }; }
  const num = v.replace(/^v/, ''); if (/^\d+(\.\d+)+$/.test(num)) { // production-v1.2.0-7: a live tag before a test one, the newest first
    const l = tags(dir).filter((t) => new RegExp(`(^|[^\\d.])${num.replace(/\./g, '\\.')}([^\\d.]|$)`).test(t)); const t = l.find((x) => /prod|live|release|store/i.test(x)) ?? l.find((x) => !/stag|test|dev|beta|alpha|rc/i.test(x)) ?? l[0]; if (t) return { commit: commit(dir, `refs/tags/${t}`), how: `tag ${t}` };
  }
  if (/^\d{4}-\d\d-\d\d$/.test(v)) { const c = atDate(dir, `${v}T23:59:59`); if (c) return { commit: c, how: `last commit up to ${v}` }; }
  const n = v.replace(/^v/, ''); if (/^\d+(\.\d+)+/.test(n)) for (const [f, re] of [['pubspec.yaml', /^version:\s*['"]?([^\s'"#]+)/m], ['package.json', /"version"\s*:\s*"([^"]+)"/]]) {
    if (!fs.existsSync(path.join(dir, f))) continue; // newest commit in which the file still had this number
    let after = 'HEAD'; for (const c of ask(dir, ['log', '--format=%H', '-n', '2000', '--', f]).split('\n').filter(Boolean)) { const has = ask(dir, ['show', `${c}:./${f}`]).match(re)?.[1]; if (has === n || has?.split('+')[0] === n) return { commit: after === 'HEAD' ? commit(dir, 'HEAD') : ask(dir, ['rev-parse', `${after}^`]) || c, how: `last commit with version ${has} in ${f}` }; after = c; }
  }
  const c = commit(dir, v); return c ? { commit: c, how: 'commit or branch' } : null;
}
// Released versions, the newest first: live tags, else other version tags, else version numbers in pubspec.yaml or package.json.
export function releases(dir, n) {
  const num = (t) => t.match(/(?:^|[^\d.])(\d+(?:\.\d+)+)/)?.[1]; const all = tags(dir).filter(num); const live = all.filter((t) => /prod|live|release|store/i.test(t)); const pick = live.length ? live : all.filter((t) => !/stag|test|dev|beta|alpha|rc/i.test(t)); const out = new Map();
  for (const t of pick) { if (out.size >= n) break; const v = num(t); if (!out.has(v)) out.set(v, { name: v, commit: commit(dir, `refs/tags/${t}`), how: `tag ${t}` }); }
  if (!out.size) for (const [f, re] of [['pubspec.yaml', /^version:\s*['"]?([^\s'"#+]+)/m], ['package.json', /"version"\s*:\s*"([^"]+)"/]]) {
    if (out.size || !fs.existsSync(path.join(dir, f))) continue; let after = null; for (const c of ask(dir, ['log', '--format=%H', '-n', '300', '--', f]).split('\n').filter(Boolean)) { const v = ask(dir, ['show', `${c}:./${f}`]).match(re)?.[1]; if (v && !out.has(v)) { if (out.size >= n) break; out.set(v, { name: v, commit: (after ? ask(dir, ['rev-parse', `${after}^`]) : commit(dir, 'HEAD')) || c, how: `last commit with version ${v} in ${f}` }); } after = c; }
  }
  return [...out.values()];
}
export function snapshot(dir, c) {
  const to = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'api-call-map-'))).replace(/\\/g, '/'); temps.push(to); const sub = git(dir, ['rev-parse', '--show-prefix']).replace(/\/$/, ''); const env = { GIT_INDEX_FILE: path.join(to, '.index') };
  if (sub && !ask(dir, ['rev-parse', '--verify', '--quiet', `${c}:${sub}`])) return null; // the folder did not exist yet
  const top = git(dir, ['rev-parse', '--show-toplevel']); git(top, ['read-tree', sub ? `${c}:${sub}` : c], env);
  const code = git(top, ['ls-files', '-z'], env).split('\0').filter((f) => /\.(php|dart|[cm]?[jt]sx?|vue|svelte|json|ya?ml)$/i.test(f)); const files = path.join(to, 'code'); fs.mkdirSync(files);
  for (let i = 0; i < code.length; i += 400) git(top, ['-c', 'core.symlinks=false', '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false', 'checkout-index', '-q', '-f', `--prefix=${files}/`, '--', ...code.slice(i, i + 400)], env);
  return files;
}
