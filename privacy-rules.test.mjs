import { test } from 'node:test';
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const base = `http://${host}/v1/projects/demo-sobok/databases/(default)/documents`;
const name = path => `projects/demo-sobok/databases/(default)/documents/${path}`;
const token = uid => {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return encode({ alg: 'none', typ: 'JWT' }) + '.' + encode({ sub: uid, user_id: uid,
    aud: 'demo-sobok', iss: 'https://securetoken.google.com/demo-sobok',
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { sign_in_provider: uid === 'tree-owner' ? 'google.com' : 'anonymous' },
  }) + '.';
};
const fields = obj => Object.fromEntries(Object.entries(obj).map(([key, value]) => [key,
  typeof value === 'string' ? { stringValue: value } : typeof value === 'boolean' ? { booleanValue: value }
    : Array.isArray(value) ? { arrayValue: { values: value.map(n => ({ integerValue: String(n) })) } }
      : { integerValue: String(value) },
]));
async function request(path, uid, method = 'GET', body) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json',
    ...(uid ? { Authorization: 'Bearer ' + (uid === 'admin' ? 'owner' : token(uid)) } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) });
}

test('Firestore keeps letters private and public ornaments content-free', { skip: !host }, async () => {
  const tree = '/trees/tree-owner';
  const letter = { author: '친구', message: '비밀 편지', authorUid: 'writer', style: 0, x: 50, y: 50 };
  let result = await request(tree, 'admin', 'PATCH', { fields: fields({ name: '제인', background: 14, styles: [0], lit: false }) });
  assert.equal(result.status, 200, await result.text());
  result = await request(tree + '/letters/old', 'admin', 'PATCH', { fields: { ...fields(letter), createdAt: { timestampValue: '2026-01-01T00:00:00Z' } } });
  assert.equal(result.status, 200);
  for (const uid of ['tree-owner', 'writer']) assert.equal((await request(tree + '/letters/old', uid)).status, 200);
  for (const uid of ['stranger', undefined]) assert.equal((await request(tree + '/letters/old', uid)).status, 403);
  const query = { structuredQuery: { from: [{ collectionId: 'letters' }], limit: 12 } };
  assert.equal((await request(tree + ':runQuery', 'stranger', 'POST', query)).status, 403);
  assert.equal((await request(tree + ':runQuery', 'tree-owner', 'POST', query)).status, 200);

  const ornament = { authorUid: 'writer', style: 0, x: 50, y: 50 };
  const old = { ...fields(ornament), createdAt: { timestampValue: '2026-01-01T00:00:00Z' } };
  result = await request(tree + '/ornaments/old', 'tree-owner', 'PATCH', { fields: old });
  assert.equal(result.status, 200, await result.text());
  assert.equal((await request(tree + '/ornaments/old')).status, 200);
  assert.equal((await request(tree + '/ornaments/leak', 'writer', 'PATCH', { fields: { ...old, message: { stringValue: 'leak' } } })).status, 403);

  const write = (path, data) => ({ update: { name: name(path), fields: fields(data) }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] });
  result = await request(':commit', 'writer', 'POST', { writes: [write('trees/tree-owner/letters/new', letter), write('trees/tree-owner/ornaments/new', ornament)] });
  assert.equal(result.status, 200, await result.text());
  assert.equal((await request(tree + '/letters/new', 'stranger')).status, 403);
  result = await request(tree + '/ornaments/new');
  const publicData = await result.json();
  assert.equal('message' in publicData.fields, false);
  assert.equal('author' in publicData.fields, false);
  for (const uid of ['writer', 'tree-owner']) {
    result = await request(tree + '/ornaments/new?updateMask.fieldPaths=x', uid, 'PATCH', { fields: fields({ x: 55 }) });
    assert.equal(result.status, 200, await result.text());
  }
  assert.equal((await request(tree + '/ornaments/new?updateMask.fieldPaths=x', 'stranger', 'PATCH', { fields: fields({ x: 60 }) })).status, 403);
});
