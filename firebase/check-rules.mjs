// Run only against a disposable Firestore Emulator loaded with firestore.rules.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase/app');
const {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
} = require('firebase/firestore');
const target = process.env.FIRESTORE_EMULATOR_HOST ?? '';
assert.match(target, /^127\.0\.0\.1:\d+$/);
const app = initializeApp({ projectId: 'demo-vaanipath' });
const db = getFirestore(app);
const uid = randomUUID();
connectFirestoreEmulator(db, '127.0.0.1', Number(target.split(':')[1]), {
  mockUserToken: { sub: uid },
});
const denied = (promise) => assert.rejects(promise, { code: 'permission-denied' });
try {
  await getDoc(doc(db, 'users', uid));
  await denied(getDoc(doc(db, 'users', 'another-user')));
  await denied(getDoc(doc(db, 'quizzes', 'other')));
  await denied(setDoc(doc(db, 'quizzes', uid), { userId: uid, score: 3 }));
  await denied(setDoc(doc(db, 'questions', uid), { userId: uid }));
  for (const role of ['teacher', 'student']) {
    await denied(setDoc(doc(db, 'users', uid), { userId: uid, role }));
  }
  console.log('7 Firestore rules checks passed');
} finally {
  await deleteApp(app);
}
