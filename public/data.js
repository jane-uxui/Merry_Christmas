import { firebaseConfig } from './firebase-config.js';
import { deleteTreeData } from './delete-tree.js';
import { deriveCredentials } from './credentials.js';

const PAGE_SIZE = 12;
export const isDemo = !firebaseConfig || new URLSearchParams(location.search).get('demo') === '1';
const storageKey = 'sobok-trees-v1';

export const canReadLetter = (treeId, uid, letter) => !!uid && (treeId === uid || letter.authorUid === uid);
const publicOrnament = ({ authorUid, style, x, y, createdAt }) => ({ authorUid, style, x, y, ...(createdAt ? { createdAt } : {}) });

function localStore() {
  const demo = {
    name: '제인', background: null, styles: [0, 1], lit: false,
    letters: [],
  };
  const read = () => {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return { ...saved, demo: { ...demo, letters: saved.demo?.letters ?? demo.letters } };
  };
  function update(id, change) {
    const trees = read();
    trees[id] = change(trees[id]);
    localStorage.setItem(storageKey, JSON.stringify(trees));
  }
  const uid = 'local-tree';
  return {
    uid: () => uid,
    ownerId: () => uid,
    async signIn() {},
    async register() {},
    async legacySignIn() {},
    async signOut() {},
    async deleteTree(id) {
      if (id !== uid) throw new Error('내 트리만 삭제할 수 있어요.');
      const trees = read();
      delete trees[id];
      localStorage.setItem(storageKey, JSON.stringify(trees));
    },
    async tree(id) { return read()[id]; },
    async create(fields) {
      if (read()[uid]) throw new Error('이 계정에는 이미 트리가 있어요. 내 트리 찾기로 확인해 주세요.');
      update(uid, () => ({ ...fields, background: fields.background ?? 14, lit: false, letters: [] }));
      return uid;
    },
    async letters(id, cursor) {
      const all = read()[id].letters;
      const start = cursor ? all.findIndex(letter => letter.id === cursor) + 1 : 0;
      const letters = all.slice(start, start + PAGE_SIZE).map(letter => canReadLetter(id, uid, letter)
        ? letter : { ...publicOrnament(letter), id: letter.id });
      return { letters, cursor: letters.at(-1)?.id, more: start + letters.length < all.length };
    },
    async add(id, fields) {
      const letter = { ...fields, id: crypto.randomUUID(), authorUid: uid };
      update(id, tree => ({ ...tree, letters: [letter, ...tree.letters] }));
      return letter;
    },
    async move(id, letterId, point) {
      update(id, tree => ({
        ...tree, letters: tree.letters.map(letter => letter.id === letterId ? { ...letter, ...point } : letter),
      }));
    },
    async light(id, lit) { update(id, tree => ({ ...tree, lit })); },
  };
}

async function cloudStore() {
  const [{ initializeApp }, authApi, db] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore-lite.js'),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = authApi.getAuth(app);
  const firestore = db.getFirestore(app);
  await auth.authStateReady();
  const treeRef = id => db.doc(firestore, 'trees', id);
  const lettersRef = id => db.collection(treeRef(id), 'letters');
  const ornamentsRef = id => db.collection(treeRef(id), 'ornaments');
  const ownerId = () => auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : null;
  async function migrateOrnaments(id, tree) {
    if (id !== ownerId() || tree?.ornamentsReady || tree?.deleting || !tree) return;
    let cursor;
    while (true) {
      const constraints = [db.orderBy('createdAt', 'desc'), db.limit(PAGE_SIZE)];
      if (cursor) constraints.push(db.startAfter(cursor));
      const page = await db.getDocs(db.query(lettersRef(id), ...constraints));
      // Restart-safe: existing ornaments (and their moved positions) are preserved.
      for (const letter of page.docs) {
        await db.runTransaction(firestore, async tx => {
          const ref = db.doc(ornamentsRef(id), letter.id);
          const existing = await tx.get(ref);
          if (!existing.exists()) tx.set(ref, publicOrnament(letter.data()));
        });
      }
      if (page.size < PAGE_SIZE) break;
      cursor = page.docs.at(-1);
    }
    await db.updateDoc(treeRef(id), { ornamentsReady: true });
  }
  return {
    uid: () => auth.currentUser?.uid,
    ownerId,
    async signIn(username, password) {
      const credentials = await deriveCredentials(username, password);
      await authApi.signInWithEmailAndPassword(auth, credentials.email, credentials.password);
    },
    async register(username, password) {
      const credentials = await deriveCredentials(username, password);
      if (auth.currentUser && !auth.currentUser.providerData.some(item => item.providerId === 'password')) {
        await authApi.linkWithCredential(auth.currentUser, authApi.EmailAuthProvider.credential(credentials.email, credentials.password));
        await auth.currentUser.getIdToken(true);
      } else {
        await authApi.createUserWithEmailAndPassword(auth, credentials.email, credentials.password);
      }
    },
    async legacySignIn() {
      await authApi.signInWithPopup(auth, new authApi.GoogleAuthProvider());
    },
    async signOut() { await authApi.signOut(auth); },
    async deleteTree(id) {
      if (!ownerId() || id !== ownerId()) throw new Error('내 트리만 삭제할 수 있어요.');
      await deleteTreeData(db, firestore, treeRef(id), lettersRef(id), ornamentsRef(id));
    },
    async tree(id) {
      const result = await db.getDoc(treeRef(id));
      await migrateOrnaments(id, result.data());
      return result.data();
    },
    async create(fields) {
      const id = ownerId();
      if (!id) throw new Error('먼저 아이디와 비밀번호로 로그인해 주세요.');
      await db.runTransaction(firestore, async transaction => {
        const ref = treeRef(id);
        if ((await transaction.get(ref)).exists()) {
          throw new Error('이 계정에는 이미 트리가 있어요. 내 트리 찾기로 확인해 주세요.');
        }
        transaction.set(ref, { ...fields, background: fields.background ?? 14, lit: false, ornamentsReady: true, createdAt: db.serverTimestamp() });
      });
      return id;
    },
    async letters(id, cursor) {
      const constraints = [db.orderBy('createdAt', 'desc'), db.limit(PAGE_SIZE)];
      if (cursor) constraints.push(db.startAfter(cursor));
      const result = await db.getDocs(db.query(ornamentsRef(id), ...constraints));
      const letters = await Promise.all(result.docs.map(async item => {
        const ornament = { ...publicOrnament(item.data()), id: item.id };
        if (!canReadLetter(id, auth.currentUser?.uid, ornament)) return ornament;
        const content = await db.getDoc(db.doc(lettersRef(id), item.id));
        return { ...content.data(), ...ornament };
      }));
      return {
        letters,
        cursor: result.docs.at(-1),
        more: result.size === PAGE_SIZE,
      };
    },
    async add(id, fields) {
      if (!auth.currentUser) await authApi.signInAnonymously(auth);
      const letter = { ...fields, authorUid: auth.currentUser.uid };
      const ref = db.doc(lettersRef(id));
      const data = { ...letter, createdAt: db.serverTimestamp() };
      const batch = db.writeBatch(firestore);
      batch.set(ref, data);
      batch.set(db.doc(ornamentsRef(id), ref.id), publicOrnament(data));
      await batch.commit();
      return { ...letter, id: ref.id };
    },
    async move(id, letterId, point) { await db.updateDoc(db.doc(ornamentsRef(id), letterId), point); },
    async light(id, lit) { await db.updateDoc(treeRef(id), { lit }); },
  };
}

export const connect = () => isDemo ? localStore() : cloudStore();

