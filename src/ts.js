import { Parser, Language } from 'web-tree-sitter';
import { createRequire } from 'module';
import path from './path.js';
import fs from 'fs';
const require = createRequire(import.meta.url);
const parsers = {};
export async function initParsers() {
  await Parser.init();
  const dir = path.join(path.dirname(require.resolve('tree-sitter-wasms/package.json')), 'out');
  for (const l of ['php', 'dart', 'typescript', 'tsx']) {
    const p = new Parser();
    p.setLanguage(await Language.load(path.join(dir, `tree-sitter-${l}.wasm`)));
    parsers[l] = p;
  }
}
export const parse = (lang, text) => parsers[lang].parse(text).rootNode;
export const kids = (n) => n.namedChildren.filter((c) => c && c.type !== 'comment');
export const line = (n) => n.startPosition.row + 1;
export function find(n, types, out = [], stop = null) {
  const set = Array.isArray(types) ? types : [types];
  for (const c of n.namedChildren) {
    if (!c) continue;
    if (set.includes(c.type)) out.push(c);
    if (!stop || !stop.includes(c.type)) find(c, set, out, stop);
  }
  return out;
}
const SKIP = new Set(['node_modules', 'vendor', '.git', 'build', 'dist', '.dart_tool', '.next', 'storage', 'coverage', 'ios', 'android', 'macos', 'windows', 'linux', '.idea', '.vscode', 'out', '__tests__', '__mocks__', 'integration_test', 'cypress', 'e2e']);
export function walk(dir, out = []) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p, out); } else if (e.isFile()) out.push(p);
  }
  return out;
}
// Shapes: {k:'obj',f:{name:{s:shape,opt?,req?}},open} | {k:'list',i:shape} | {k:'any'} | {k:'val'}
export const ANY = { k: 'any' };
export const VAL = { k: 'val' };
export const dict = (o) => Object.assign(Object.create(null), o);
export const obj = (f, open = false) => ({ k: 'obj', f: dict(f), open });
export const segs = (p) => p.split('/').filter(Boolean);
