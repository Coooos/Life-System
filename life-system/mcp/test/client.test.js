import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, LifeSystemError } from '../src/client.js';

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' }
});

test('base URL must be loopback http without credentials / path / query', () => {
  const bad = [
    'http://example.com:8848', 'https://127.0.0.1:8848', 'http://127.0.0.1:8848/sub',
    'http://user:pass@127.0.0.1:8848', 'http://127.0.0.1:8848/?a=1', 'not a url'
  ];
  for (const baseUrl of bad) {
    assert.throws(() => createClient({ baseUrl }), (error) => error instanceof LifeSystemError && error.code === 'configuration_error', baseUrl);
  }
  for (const baseUrl of ['http://127.0.0.1:8848', 'http://localhost:8848/', 'http://[::1]:8848']) {
    assert.equal(createClient({ baseUrl, fetchImpl: async () => jsonResponse({ ok: true }) }).baseUrl,
      new URL(baseUrl).origin);
  }
});

test('timeout must be an integer within 100..120000 ms', () => {
  for (const timeoutMs of [99, 120001, 1.5, NaN]) {
    assert.throws(() => createClient({ timeoutMs }), (error) => error.code === 'configuration_error', String(timeoutMs));
  }
  assert.equal(createClient({ timeoutMs: 100, fetchImpl: async () => jsonResponse({ ok: true }) }).baseUrl, 'http://127.0.0.1:8848');
});

test('request path whitelist blocks anything outside /api/health and /api/db/*', async () => {
  let called = false;
  const client = createClient({ fetchImpl: async () => { called = true; return jsonResponse({ ok: true }); } });
  for (const path of ['/api/db/habits?x=1', '/api/../etc/passwd', '/api/db/habits/1', '/api/other', 'http://evil.example/']) {
    await assert.rejects(client.request('GET', path), (error) => error.code === 'invalid_path', path);
  }
  assert.equal(called, false);
});

test('getCollection / saveCollection use the local API correctly', async () => {
  const seen = [];
  const client = createClient({
    baseUrl: 'http://localhost:8848',
    fetchImpl: async (url, options) => {
      seen.push({ url: String(url), options });
      if (options.method === 'GET') return jsonResponse({ ok: true, value: [{ id: 't1' }] });
      return jsonResponse({ ok: true, written: 1, softDeleted: 0 });
    }
  });
  assert.deepEqual(await client.getCollection('tasks'), [{ id: 't1' }]);
  assert.equal(seen[0].url, 'http://localhost:8848/api/db/tasks');
  assert.equal(seen[0].options.redirect, 'error');

  await client.saveCollection('tasks', [{ id: 't1' }, { id: 't2' }], { reason: 'test' });
  assert.equal(seen[1].url, 'http://localhost:8848/api/db/tasks');
  assert.equal(seen[1].options.method, 'POST');
  assert.equal(seen[1].options.redirect, 'error');
  assert.equal(seen[1].options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(seen[1].options.body), { value: [{ id: 't1' }, { id: 't2' }], source: 'mcp', reason: 'test' });

  await assert.rejects(client.getCollection('bad-key'), (error) => error.code === 'invalid_key');
});

test('getCollection remembers rev and saveCollection sends it as baseRev', async () => {
  const seen = [];
  let rev = 7;
  const client = createClient({
    baseUrl: 'http://localhost:8848',
    fetchImpl: async (url, options) => {
      seen.push({ url: String(url), options });
      if (options.method === 'GET') return jsonResponse({ ok: true, value: [{ id: 't1' }], rev });
      rev += 1;
      return jsonResponse({ ok: true, written: 1, softDeleted: 0, rev });
    }
  });
  await client.getCollection('tasks');
  assert.equal(client.cachedRevision('tasks'), 7);

  await client.saveCollection('tasks', [{ id: 't2' }], { reason: 'rev-test' });
  assert.deepEqual(JSON.parse(seen[1].options.body), { value: [{ id: 't2' }], source: 'mcp', reason: 'rev-test', baseRev: 7 });
  assert.equal(client.cachedRevision('tasks'), 8, '写成功后用响应里的新 rev 刷新缓存');

  /* 显式 baseRev 优先于缓存；不先 GET 的集合不带 baseRev（服务端保持兼容） */
  await client.saveCollection('tasks', [{ id: 't3' }], { baseRev: 8 });
  assert.equal(JSON.parse(seen[2].options.body).baseRev, 8);
  await client.saveCollection('habits', []);
  assert.equal('baseRev' in JSON.parse(seen[3].options.body), false);
});

test('HTTP 409 maps to conflict, clears the cached rev, and the next save after a fresh GET works', async () => {
  let rev = 7;
  let rejectOnce = true;
  const seen = [];
  const client = createClient({
    baseUrl: 'http://localhost:8848',
    fetchImpl: async (url, options) => {
      seen.push({ url: String(url), options });
      if (options.method === 'GET') return jsonResponse({ ok: true, value: [{ id: 't1' }], rev });
      const body = JSON.parse(options.body);
      if (rejectOnce) {
        rejectOnce = false;
        rev = 9;
        return jsonResponse({ ok: false, code: 'stale', msg: '这个集合已被其他页面修改，已刷新为最新内容，请重试刚才的操作。', rev, value: [] }, 409);
      }
      if ('baseRev' in body) assert.equal(body.baseRev, rev);
      rev += 1;
      return jsonResponse({ ok: true, written: 1, rev });
    }
  });
  await client.getCollection('tasks');
  await assert.rejects(
    client.saveCollection('tasks', [{ id: 't2' }]),
    (error) => error.code === 'conflict' && error.status === 409
      && /已被其他页面修改/.test(error.message) && /本次写入未落库/.test(error.message)
  );
  assert.equal(client.cachedRevision('tasks'), null, '冲突后清掉旧 rev，避免下意识重发脏写入');

  /* 没有缓存 rev 时保存不带 baseRev（兼容旧行为），成功后拿到新 rev */
  await client.saveCollection('tasks', [{ id: 't2' }]);
  assert.equal('baseRev' in JSON.parse(seen[2].options.body), false);
  assert.equal(client.cachedRevision('tasks'), 10);

  /* 重新 GET → 带最新 rev → 成功 */
  rev = 11;
  await client.getCollection('tasks');
  await client.saveCollection('tasks', [{ id: 't3' }]);
  assert.equal(JSON.parse(seen[4].options.body).baseRev, 11);
  assert.equal(client.cachedRevision('tasks'), 12);
});

test('getAll rejects a response without a data object', async () => {
  const client = createClient({ fetchImpl: async () => jsonResponse({ ok: true }) });
  await assert.rejects(client.getAll(), (error) => error.code === 'malformed_response');
});

test('HTTP errors, malformed JSON and non-JSON responses map to safe error codes', async () => {
  const apiError = createClient({ fetchImpl: async () => jsonResponse({ ok: false, msg: '未知集合' }, 404) });
  await assert.rejects(apiError.getCollection('nope'), (error) => error.code === 'http_error' && error.status === 404 && /未知集合/.test(error.message));

  const noOk = createClient({ fetchImpl: async () => jsonResponse({ value: [] }) });
  await assert.rejects(noOk.getCollection('tasks'), (error) => error.code === 'malformed_response');

  const html = createClient({ fetchImpl: async () => new Response('<html>login</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }) });
  await assert.rejects(html.getCollection('tasks'), (error) => error.code === 'malformed_response');

  const broken = createClient({ fetchImpl: async () => new Response('{oops', { status: 200, headers: { 'Content-Type': 'application/json' } }) });
  await assert.rejects(broken.getCollection('tasks'), (error) => error.code === 'malformed_response');
});

test('network failure becomes connection_error with a startup hint', async () => {
  const client = createClient({ fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(client.health(), (error) => error.code === 'connection_error' && /node server\.js/.test(error.message));
});

test('timeout fires even when the mock fetch ignores the abort signal', async () => {
  const client = createClient({ timeoutMs: 100, fetchImpl: () => new Promise(() => {}) });
  await assert.rejects(client.health(), (error) => error.code === 'timeout');
});