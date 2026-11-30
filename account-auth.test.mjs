import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveCredentials } from './public/credentials.js';
const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
async function call(action, data) {
  const result = await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=fake-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, returnSecureToken: true }),
  });
  return { status: result.status, data: await result.json() };
}
test('Firebase supports duplicate names, rejects duplicate pairs, and signs back into the same UID', { skip: !host }, async () => {
  const name = '테스트-' + crypto.randomUUID().slice(0, 8);
  const a = await deriveCredentials(name, '1234');
  const b = await deriveCredentials(name, '5678');
  const first = await call('signUp', a);
  const second = await call('signUp', b);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.notEqual(first.data.localId, second.data.localId);
  assert.equal((await call('signUp', a)).data.error.message, 'EMAIL_EXISTS');
  const signedIn = await call('signInWithPassword', a);
  assert.equal(signedIn.data.localId, first.data.localId);
  assert.notEqual((await call('signInWithPassword', await deriveCredentials(name, '0000'))).status, 200);
});
test('anonymous guest can register without losing the UID used on their letters', { skip: !host }, async () => {
  const guest = await call('signUp', {});
  const credential = await deriveCredentials('게스트-' + crypto.randomUUID().slice(0, 8), '1234');
  const linked = await call('update', { idToken: guest.data.idToken, ...credential });
  assert.equal(linked.status, 200);
  assert.equal((await call('signInWithPassword', credential)).data.localId, guest.data.localId);
});
