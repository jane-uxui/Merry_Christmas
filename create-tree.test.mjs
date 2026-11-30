import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = (await readFile(new URL('./public/data.js', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '')
  .replace(/export /g, '')
  .replace(/import\('https:[^']*firebase-app.js'\)/, 'Promise.resolve(appApi)')
  .replace(/import\('https:[^']*firebase-auth.js'\)/, 'Promise.resolve(authApiMock)')
  .replace(/import\('https:[^']*firebase-firestore-lite.js'\)/, 'Promise.resolve(dbMock)');
function context(extra = {}) {
  const saved = new Map();
  return vm.createContext({
    firebaseConfig: {}, location: { search: '?demo=1' }, URLSearchParams, crypto,
    localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
    ...extra,
  });
}
const fields = { name: '테스트', background: 14, styles: [0, 1] };

test('new local tree has no background, lights, or letters; first letter appears only after add', async () => {
  const ctx = context();
  const store = vm.runInContext(source + '\nlocalStore()', ctx);
  const id = await store.create(fields);
  assert.equal((await store.tree(id)).background, 14);
  assert.equal((await store.tree(id)).lit, false);
  assert.equal((await store.letters(id)).letters.length, 0);
  assert.equal((await store.letters('demo')).letters.length, 0);
  await store.add(id, { author: '친구', message: '안녕', style: 0, x: 50, y: 50 });
  assert.equal((await store.letters(id)).letters.length, 1);
  await assert.rejects(store.create(fields), /이미 트리가/);
  assert.equal((await store.letters(id)).letters.length, 1);
});

test('cloud creation stores plain defaults and never writes seeded letter documents', async () => {
  let exists = false;
  const writes = [];
  const ctx = context({
    appApi: { initializeApp: () => ({}) },
    authApiMock: { getAuth: () => ({ authStateReady: async () => {}, currentUser: { uid: 'owner', isAnonymous: false } }) },
    dbMock: {
      getFirestore: () => ({}), doc: (_, collection, id) => collection + '/' + id,
      serverTimestamp: () => 'timestamp',
      runTransaction: async (_, callback) => callback({
        get: async () => ({ exists: () => exists }),
        set: (ref, value) => { writes.push({ ref, value }); exists = true; },
      }),
    },
  });
  const store = await vm.runInContext(source + '\ncloudStore()', ctx);
  await store.create({ name: '테스트', background: null, styles: [0, 1] });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].ref, 'trees/owner');
  assert.equal(writes[0].value.background, 14);
  assert.equal(writes[0].value.lit, false);
  assert.equal('letters' in writes[0].value, false);
  await assert.rejects(store.create(fields), /이미 트리가/);
  assert.equal(writes.length, 1);
});

test('visitors only fetch their own letter content; owners fetch all content', async () => {
  for (const uid of ['writer', 'owner', null]) {
    const reads = [];
    const items = ['writer', 'someone-else'].map((authorUid, index) => ({
      id: String(index), data: () => ({ authorUid, style: 0, x: 50, y: 50, createdAt: 'time' }),
    }));
    const ctx = context({
      appApi: { initializeApp: () => ({}) },
      authApiMock: { getAuth: () => ({ authStateReady: async () => {}, currentUser: uid ? { uid, isAnonymous: uid !== 'owner' } : null }) },
      dbMock: {
        getFirestore: () => ({}), doc: (...args) => args.filter(a => typeof a === 'string').join('/'),
        collection: (ref, key) => ref + '/' + key,
        orderBy: () => ({}), limit: () => ({}), query: ref => ref,
        getDocs: async ref => { assert.equal(ref, 'trees/owner/ornaments'); return { docs: items, size: 2 }; },
        getDoc: async ref => { reads.push(ref); return { data: () => ({ author: '친구', message: '비밀' }) }; },
      },
    });
    const store = await vm.runInContext(source + '\ncloudStore()', ctx);
    const page = await store.letters('owner');
    assert.equal(page.letters.length, 2, 'all decorations remain visible');
    assert.equal(reads.length, uid === 'owner' ? 2 : uid === 'writer' ? 1 : 0);
    assert.equal('message' in page.letters[1], uid === 'owner');
    assert.equal('author' in page.letters[1], uid === 'owner');
  }
});

test('new letter writes public decoration and private content in one atomic batch', async () => {
  const writes = [];
  let commits = 0;
  const ctx = context({
    appApi: { initializeApp: () => ({}) },
    authApiMock: { getAuth: () => ({ authStateReady: async () => {}, currentUser: { uid: 'writer', isAnonymous: true } }) },
    dbMock: {
      getFirestore: () => ({}),
      doc: (...args) => ({ id: args.length === 1 ? 'new-letter' : args.at(-1) }),
      collection: (_, name) => name,
      serverTimestamp: () => 'timestamp',
      writeBatch: () => ({ set: (ref, value) => writes.push({ ref, value }), commit: async () => { commits++; } }),
    },
  });
  const store = await vm.runInContext(source + '\ncloudStore()', ctx);
  await store.add('owner', { author: '친구', message: '비밀', style: 0, x: 50, y: 50 });
  assert.equal(commits, 1);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].ref.id, writes[1].ref.id);
  assert.equal(writes[0].value.message, '비밀');
  assert.equal('message' in writes[1].value, false);
  assert.equal('author' in writes[1].value, false);
});

test('owner migrates old decorations without copying content or overwriting moved ornaments', async () => {
  const writes = [];
  const tree = { name: '제인' };
  const letter = { author: '친구', message: '비밀', authorUid: 'writer', style: 0, x: 50, y: 50, createdAt: 'timestamp' };
  const ctx = context({
    appApi: { initializeApp: () => ({}) },
    authApiMock: { getAuth: () => ({ authStateReady: async () => {}, currentUser: { uid: 'owner', isAnonymous: false } }) },
    dbMock: {
      getFirestore: () => ({}), doc: (...args) => args.filter(a => typeof a === 'string').join('/'),
      collection: (ref, key) => ref + '/' + key, orderBy: () => ({}), limit: () => ({}), query: ref => ref,
      getDoc: async () => ({ data: () => tree }),
      getDocs: async () => ({ size: 2, docs: ['old', 'moved'].map(id => ({ id, data: () => letter })) }),
      runTransaction: async (_, callback) => callback({
        get: async ref => ({ exists: () => ref.endsWith('/moved') }),
        set: (ref, value) => writes.push({ ref, value }),
      }),
      updateDoc: async (ref, value) => { Object.assign(tree, value); },
    },
  });
  const store = await vm.runInContext(source + '\ncloudStore()', ctx);
  await store.tree('owner');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].ref, 'trees/owner/ornaments/old');
  assert.equal('message' in writes[0].value, false);
  assert.equal('author' in writes[0].value, false);
  assert.equal(tree.ornamentsReady, true);
  await store.tree('owner');
  assert.equal(writes.length, 1, 'completed migration is not repeated');
});
