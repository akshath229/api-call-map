import test from 'node:test';
import assert from 'node:assert/strict';
import path from '../src/path.js';
import { fileURLToPath } from 'url';
import { scan, check } from '../src/core.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixture');
const g = await scan({ base: root, roots: [root] });
const found = check(g);
const has = (rule, key, file) => found.find((f) => f.rule === rule && f.key === key && f.file.includes(file));
const call = (fn) => g.calls.find((c) => c.fn === fn);

test('reads Laravel routes with the api prefix', () => assert.deepEqual(g.routes.map((r) => `${r.method} ${r.path}`).filter((x) => !x.includes('books')), ['GET /api/orders', 'POST /api/orders', 'GET /api/orders/{id}']));
test('finds a required field that is sent under another name', () => assert.match(has('missing-required', 'item_count', 'purchase_repository').msg, /sends "count"/));
test('follows a response through a helper into a page', () => assert.ok(has('missing-response-field', 'amount', 'page.tsx')));
test('links every common Flutter call style', () => { for (const fn of ['globalDio', 'localDio', 'viaHttp', 'one', 'viaWrapper']) assert.equal(call(fn)?.status, 'linked', fn); });
test('a field with a fallback is a warning', () => assert.equal(has('missing-response-field', 'price', 'styles.dart').level, 'warning'));
test('understands _method', () => assert.equal(call('spoofed').status, 'wrong-method'));
test('correct calls produce no findings', () => assert.equal(found.filter((f) => f.file.includes('styles.dart') && f.key !== 'price' && f.rule !== 'wrong-method').length, 0));
test('records who uses a call', () => assert.equal(call('placePurchase').usedBy[0].fn, 'submit'));
test('the map links page, function, endpoint and fields', async () => {
  const { mapData, mapHtml } = await import('../src/map.js'); const d = mapData(g); const e = d.eps.find((x) => x.m === 'GET' && x.u === '/api/orders');
  const c = e.calls.find((x) => x.fn === 'listPurchases'); assert.deepEqual(c.pages.map((p) => [p.f, p.page]), [['admin/app/orders/page.tsx', true]]);
  assert.ok(e.issues.some((i) => i.key === 'amount')); assert.ok(d.eps.every((x) => x.calls.length)); assert.equal(mapData(g, { app: 'mobile' }).apps.length, 1);
  assert.ok(!mapHtml({ ...d, title: '</script><b>' }).includes('</script><b>'));
});
test('lists the calls of a screen in order, through bloc events', async () => {
  const { mapData } = await import('../src/map.js'); const d = mapData(g); const p = d.pages.find((x) => x.f.endsWith('orders_page.dart'));
  const show = p.g.map((x) => [x.t, x.label, x.items.map((y) => [`${d.eps[y.e].m} ${d.eps[y.e].u}`, y.n, !!y.timer])]);
  assert.deepEqual(show, [['load', undefined, [['GET /api/orders', 2, true]]], ['action', 'onPressed', [['GET /api/orders/{id}', 1, false]]]]);
});
test('follows Flutter wrappers with named parameters, constants, callbacks and a response class', () => {
  const b = call('buy'); assert.equal(b.status, 'linked'); assert.equal(b.route.path, '/api/v1/books/buy');
  assert.ok(has('missing-required', 'count', 'server_api')); assert.ok(has('missing-response-field', 'price', 'server_api')); assert.equal(call('quote').status, 'linked'); assert.ok(has('missing-response-field', 'cost', 'server_api'));
  assert.ok(!found.some((f) => f.key === 'session_key' || f.key === 'status'));
});
test('follows a TypeScript client class, static endpoints, a proxy route and both sides of a choice', () => {
  const cs = g.calls.filter((c) => c.file.endsWith('books/page.tsx')); assert.deepEqual(cs.map((c) => c.status).sort(), ['linked', 'linked', 'own']);
  assert.ok(has('missing-response-field', 'sum', 'books/page.tsx')); assert.ok(!g.unresolved.some((u) => u.file.includes('core/client')));
});
test('does not mistake a response class for response fields', () => assert.ok(!found.some((f) => /^(isSuccess|dataMap)$/.test(f.key))));
test('resolves static getters, callbacks passed on and nested wrappers', () => {
  assert.equal(call('load').status, 'linked'); assert.ok(has('missing-response-field', 'page_total', 'server_api'));
  assert.equal(call('sellNow').status, 'linked'); assert.match(found.find((f) => f.key === 'count' && f.msg.includes('"counts"')).msg, /requires "count"/);
});
test('counts query params as input and places type arguments inside the envelope', () => {
  const m = found.filter((f) => f.file.endsWith('params.tsx')); assert.deepEqual(m.map((f) => [f.rule, f.key]), [['unknown-sent', 'note'], ['type-mismatch', 'nope']]);
});
test('follows a typed helper function around the client', () => {
  const m = found.filter((f) => f.file.endsWith('typed.tsx')); assert.deepEqual(m.map((f) => [f.rule, f.key]).sort(), [['missing-response-field', 'shade'], ['type-mismatch', 'colour']]);
});
test('sees fields added before a nested call and fields of error answers', () => assert.deepEqual(found.filter((f) => f.file.endsWith('nested.tsx')).map((f) => f.key), []));
test('does not confuse a stream cancel with a cancel function of the app', () => { const c = g.calls.find((x) => x.fn === 'cancel'); assert.deepEqual(c.usedBy.map((u) => u.fn), ['build']); });
test('lists ignored params, unread response fields and uncalled endpoints', async () => {
  const { unused } = await import('../src/unused.js'); const u = unused(g, g.envelope);
  assert.ok(u.ignored.some((x) => x.field === 'note')); assert.ok(u.uncalled.every((x) => x.endpoint.includes('/api/'))); assert.ok(u.uncalled.some((x) => x.endpoint === 'POST /api/v1/books/list'));
  assert.ok(!u.unread.some((x) => x.fields.includes('payload') || x.fields.includes('status')));
});
test('calls a response field unread only when its neighbours are read', async () => {
  const { unused } = await import('../src/unused.js');
  const shape = { k: 'obj', f: { id: { s: { k: 'val' } }, title: { s: { k: 'val' } }, author: { s: { k: 'obj', f: { name: { s: { k: 'val' } } } } } } };
  const run = (...reads) => unused({ calls: [], routes: [{ method: 'GET', path: '/api/book', response: shape, calls: reads.map((l) => ({ reads: l.map((p) => ({ path: p.split('.') })) })) }] }).unread.flatMap((x) => x.fields);
  assert.deepEqual(run(['id']), ['title']); // the author object was never opened, so it is not mentioned
  assert.deepEqual(run(['id', 'author']), ['title']); assert.deepEqual(run(['id'], []), []); // one caller passes everything on
  assert.deepEqual(run(['id', 'title']), []);
});
const oaRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'openapi'); const oa = await scan({ base: oaRoot, roots: [oaRoot] }); const oaFound = check(oa); const oaCall = (fn) => oa.calls.find((c) => c.fn === fn);
test('reads OpenAPI 3 in YAML and Swagger 2 in JSON, with the server path', () => { const r = oa.routes.map((x) => `${x.method} ${x.path}`); assert.ok(r.includes('GET /api/v2/books/{bookId}')); assert.ok(r.includes('PUT /v1/pens/{id}')); assert.deepEqual(Object.keys(oa.routes.find((x) => x.path.includes('pens')).request.f), ['color', 'size']); });
test('follows references into other files, also when a type contains itself', () => { assert.ok(oaFound.some((f) => /"sequel\.sequel\.isbn"/.test(f.msg))); assert.ok(!oaFound.some((f) => /author/.test(f.msg))); });
test('compares what is sent with the API file, and leaves read-only fields out', () => { assert.ok(oaFound.some((f) => f.rule === 'missing-required' && f.key === 'price')); assert.ok(oaFound.some((f) => f.rule === 'unknown-sent' && f.key === 'cost')); assert.ok(!oaFound.some((f) => f.key === 'id')); });
test('reports a field that the API file does not list once, with its other places', () => { const f = oaFound.filter((x) => x.key === 'count'); assert.equal(f.length, 1); assert.equal(f[0].level, 'warning'); assert.equal(f[0].also.length, 1); });
test('an answer without a description, or an error field, gives no finding', () => { for (const k of ['anything', 'detail']) assert.ok(!oaFound.some((f) => f.key === k), k); });
test('links useSWR, method parameters, URL parts and generated clients', () => { for (const fn of ['BooksPage', 'add', 'shelf', 'notes', 'getBook', 'removeBook']) assert.equal(oaCall(fn)?.status, 'linked', fn); assert.equal(oaCall('add').method, 'POST'); assert.equal(oaCall('shelf').route.path, '/api/v2/shelves/{shelfId}/books'); });
test('server code and callbacks from a parent are not calls of the app', () => { assert.ok(!oa.calls.some((c) => c.file.includes('/server/'))); assert.ok(!oaCall('removeBook').usedBy.some((u) => u.fn === 'other')); });
test('Laravel code wins over an API file that is only lying around', async () => { const both = await scan({ base: root, roots: [root, oaRoot] }); assert.ok(!both.apps.some((a) => a.kind === 'OpenAPI')); const given = await scan({ base: root, roots: [root, path.join(oaRoot, 'swagger2.json')] }); assert.ok(given.apps.some((a) => a.kind === 'OpenAPI' && a.routes === 1)); });
// ---- old app versions, with a shop whose API changed after version 1.2.0 of the app was released
import fs from 'node:fs'; import os from 'node:os'; import { execFileSync } from 'node:child_process';
const shop = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-test-'))); process.on('exit', () => fs.rmSync(shop, { recursive: true, force: true }));
const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(shop, f)), { recursive: true }); fs.writeFileSync(path.join(shop, f), t); };
const commit = (repo, date) => { const g = (...a) => execFileSync('git', ['-C', path.join(shop, repo), '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe', env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } }); if (!fs.existsSync(path.join(shop, repo, '.git'))) g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); };
const controller = (store, summary, address) => `<?php\nnamespace App\\Http\\Controllers;\nclass CheckoutController {\n  public function store(Request $request) { $request->validate([${store}]); return response()->json(['order_id' => 1]); }\n  public function summary() { return response()->json([${summary}]); }\n  public function address() { return response()->json([${address}]); }\n  public function coupon(Request $request) { $request->validate(['code' => 'required']); return response()->json(['off' => 5]); }\n}\n`;
const routes = (coupon) => `<?php\nuse App\\Http\\Controllers\\CheckoutController;\nRoute::post('/checkout', [CheckoutController::class, 'store']);\nRoute::get('/checkout/summary', [CheckoutController::class, 'summary']);\nRoute::get('/checkout/address', [CheckoutController::class, 'address']);\n${coupon ? "Route::post('/coupon', [CheckoutController::class, 'coupon']);\n" : ''}`;
const app = (data, coupon) => `import 'package:dio/dio.dart';\nclass CheckoutPage extends StatelessWidget {\n  final dio = Dio();\n  Future<dynamic> pay(int id) async { final r = await dio.post('/api/checkout', data: {${data}}); return r.data['order_id']; }\n  Future<dynamic> summary() async { final r = await dio.get('/api/checkout/summary'); print(r.data['never']); print(r.data['fee']); return r.data['total']; }\n  Future<dynamic> address() async { final r = await dio.get('/api/checkout/address'); return r.data['city']; }\n${coupon ? "  Future<dynamic> coupon(String c) async { final r = await dio.post('/api/coupon', data: {'code': c}); return r.data['off']; }\n" : ''}}\n`;
put('api/composer.json', '{"require":{"laravel/framework":"^12.0"}}'); put('api/routes/api.php', routes(true)); put('api/app/Http/Controllers/CheckoutController.php', controller("'item_id' => 'required', 'payment' => 'required|in:cash,card'", "'total' => 1, 'fee' => 2", "'city' => 'x'")); commit('api', '2026-06-01T10:00:00Z');
put('app/pubspec.yaml', 'name: shop\nversion: 1.2.0+7\n'); put('app/lib/pages/checkout_page.dart', app("'item_id': id, 'payment': 'cash'", true)); commit('app', '2026-06-02T10:00:00Z');
put('api/routes/api.php', routes(false)); put('api/app/Http/Controllers/CheckoutController.php', controller("'item_id' => 'required', 'payment' => 'required|in:card,wallet', 'slot' => 'required'", "'total' => ['net' => 1, 'tax' => 2]", "'city' => 'x', 'zip' => 'y'").replace("public function address() {", "public function address(Request $request) { if (!$request->area) { return response()->json(['success' => false, 'message' => 'Choose an area first'], 422); } ")); commit('api', '2026-08-01T10:00:00Z');
put('app/pubspec.yaml', 'name: shop\nversion: 1.3.0+8\n'); put('app/lib/pages/checkout_page.dart', app("'item_id': id, 'payment': 'card', 'slot': 1", false).replace("print(r.data['fee']); ", '')); commit('app', '2026-08-02T10:00:00Z');
const { oldApp, diff } = await import('../src/compat.js'); const cfg = { base: shop, roots: [path.join(shop, 'api'), path.join(shop, 'app')] }; const v12 = await oldApp(cfg, '1.2.0'); const by = (e) => v12.endpoints.find((x) => x.endpoint === e);
test('finds an old version by its number in pubspec.yaml', () => assert.match(v12.how, /1\.2\.0\+7/));
test('says what the API must keep for an old app version', () => {
  const pay = by('POST /api/checkout'); assert.equal(pay.verdict, 'same-endpoint'); assert.deepEqual(pay.breaks.map((b) => b.key).sort(), ['payment', 'slot']); assert.match(pay.breaks.find((b) => b.key === 'payment').msg, /"cash"/);
  const sum = by('GET /api/checkout/summary'); assert.equal(sum.verdict, 'new-name'); assert.deepEqual([...new Set(sum.breaks.map((b) => b.key))].sort(), ['fee', 'total']);
  assert.equal(by('POST /api/coupon').verdict, 'keep-route');
});
test('an added field, and a problem that the old app always had, are no break', () => { assert.ok(!by('GET /api/checkout/address')?.breaks.length); assert.ok(!v12.endpoints.some((e) => e.breaks.some((b) => b.key === 'never'))); });
test('the newest app version has no breaks, and an unknown version is an error', async () => { const v = await oldApp(cfg, '1.3.0'); assert.equal(v.endpoints.filter((e) => e.breaks.length).length, 0); await assert.rejects(oldApp(cfg, '9.9'), /was not found/); });
test('diff lists changes of the API and only new problems', async () => {
  put('api/app/Http/Controllers/CheckoutController.php', controller("'item_id' => 'required', 'payment' => 'required|in:card,wallet', 'slot' => 'required', 'note' => 'required'", "'total' => 1", "'town' => 'x'")); const d = await diff(cfg, 'HEAD');
  assert.deepEqual(d.fresh.map((f) => f.key).sort(), ['city', 'note']); assert.ok(d.changed.find((c) => c.endpoint === 'GET /api/checkout/address').what.some((w) => /no longer returns "city"/.test(w)));
});
test('reading old versions leaves the project untouched', () => { for (const r of ['api', 'app']) assert.ok(!/^\?\?|^[AD]/m.test(execFileSync('git', ['-C', path.join(shop, r), 'status', '--porcelain'], { encoding: 'utf8' }))); });
test('names new reasons for which the API turns a request away', () => { const a = by('GET /api/checkout/address'); assert.equal(a.verdict, 'check'); assert.deepEqual(a.refuses, [{ msg: 'Choose an area first', code: '422' }]); });
test('finds a version inside a longer tag, the live one first', async () => { const { findVersion } = await import('../src/git.js'); const d = path.join(shop, 'app'); for (const t of ['staging-v1.2.5-1', 'production-v1.2.5-1', 'production-v11.2.5-1']) execFileSync('git', ['-C', d, 'tag', t]); assert.equal(findVersion(d, '1.2.5').how, 'tag production-v1.2.5-1'); });
test('writes the result as a page, with text from the code made safe', async () => { const { oldAppHtml } = await import('../src/report-html.js'); const h = oldAppHtml({ ...v12, version: '<b>1.2.0' }, (x) => x.file, 'App'); assert.ok(h.includes('delivery') || h.includes('slot')); assert.ok(h.includes('Keep the old endpoint')); assert.ok(h.includes('Checkout page')); assert.ok(h.includes('is not accepted any more')); assert.ok(!h.includes('<b>1.2.0')); });
test('finds the released versions by itself and says which of them a break affects', async () => {
  const { oldApps } = await import('../src/compat.js'); const { releases } = await import('../src/git.js'); const d = path.join(shop, 'app'); execFileSync('git', ['-C', d, 'tag', 'production-v1.2.0-7', 'HEAD~1']); execFileSync('git', ['-C', d, 'tag', 'production-v1.3.0-8']);
  for (const x of ['production-v1.2.5-1', 'production-v11.2.5-1']) execFileSync('git', ['-C', d, 'tag', '-d', x], { stdio: 'pipe' }); assert.deepEqual(releases(d, 5).map((v) => v.name).sort(), ['1.2.0', '1.3.0']);
  const r = await oldApps(cfg, {}); const coupon = r.endpoints.find((e) => e.endpoint === 'POST /api/coupon'); assert.deepEqual(coupon.breaks[0].versions, ['1.2.0']);
  const { oldAppHtml } = await import('../src/report-html.js'); assert.ok(oldAppHtml(r, (x) => x.file ?? '').includes('Only in version'));
});
