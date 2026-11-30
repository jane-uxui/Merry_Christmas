import { test } from 'node:test';
import assert from 'node:assert/strict';
import share from './api/share.js';

async function render(url) {
  const headers = {};
  let body;
  await share({ url }, { setHeader: (key, value) => { headers[key] = value; }, end: value => { body = value; } });
  return { headers, body };
}

test('share metadata is rendered in initial HTML with the saved tree name', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url, /\/trees\/owner123$/);
    return { ok: true, json: async () => ({ fields: { name: { stringValue: '제인' } } }) };
  });
  const { body, headers } = await render('/?tree=owner123');
  assert.ok(body.includes('<meta property="og:title" content="제인의 크리스마스 트리를 꾸며주세요!">'));
  assert.ok(body.includes('<meta name="twitter:title" content="제인의 크리스마스 트리를 꾸며주세요!">'));
  assert.ok(body.includes('<script type="module" src="/app.js">'));
  assert.equal(headers['Cache-Control'], 'public, max-age=0, s-maxage=60');
});

test('tree names cannot inject HTML attributes', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ fields: { name: { stringValue: '\"><script>&' } } }) }));
  const { body } = await render('/?tree=owner123');
  assert.ok(body.includes('&quot;&gt;&lt;script&gt;&amp;의 크리스마스'));
  assert.ok(!body.includes('<script>&'));
});

test('missing, deleting and unreachable trees retain usable uncached HTML', async t => {
  for (const fetchResult of [
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => ({ fields: { name: { stringValue: '제인' }, deleting: { stringValue: 'token' } } }) }),
    async () => { throw new Error('offline'); },
  ]) {
    const mock = t.mock.method(globalThis, 'fetch', fetchResult);
    const { body, headers } = await render('/?tree=owner123');
    assert.ok(body.includes('<meta property="og:title" content="크리스마스 트리를 꾸며주세요!">'));
    assert.equal(headers['Cache-Control'], 'no-store');
    mock.mock.restore();
  }
});

test('invalid IDs and demo pages do not read Firestore', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not fetch'); });
  for (const url of ['/', '/?tree=..%2Fother', '/?tree=demo&demo=1']) await render(url);
  assert.equal(mock.mock.callCount(), 0);
});
