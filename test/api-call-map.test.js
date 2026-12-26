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
