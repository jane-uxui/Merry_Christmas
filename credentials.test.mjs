import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveCredentials } from './public/credentials.js';

test('duplicate username with distinct four-character passwords creates distinct credentials', async () => {
  const first = await deriveCredentials('제인', '1234');
  const second = await deriveCredentials('제인', '5678');
  assert.notEqual(first.email, second.email);
  assert.notEqual(first.password, second.password);
  assert.deepEqual(await deriveCredentials(' 제인 ', '1234'), first);
  assert.match(first.email, /^[a-f0-9]{64}@accounts\.sobok\.invalid$/);
  assert.equal(first.password.length, 68);
  assert.ok(!first.email.includes('1234@'));
});

test('credentials reject short passwords and empty names and preserve password spaces', async () => {
  await assert.rejects(deriveCredentials('제인', '123'), /4~128/);
  await assert.rejects(deriveCredentials('  ', '1234'), /아이디/);
  assert.notDeepEqual(await deriveCredentials('제인', '1234'), await deriveCredentials('제인', '1234 '));
});
