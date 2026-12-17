import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { AppConfig } from './env.js';

export interface FirebaseServices {
  app: App | null;
  auth: Auth | null;
  db: Firestore | null;
}

export function initFirebase(config: AppConfig): FirebaseServices {
  if (!config.firebaseConfigured) {
    return { app: null, auth: null, db: null };
  }

  const existing = getApps()[0];
  const app =
    existing ??
    initializeApp({
      projectId: config.firebaseProjectId,
      credential: config.firebaseUseAdc
        ? applicationDefault()
        : cert({
            projectId: config.firebaseProjectId,
            clientEmail: config.firebaseClientEmail,
            privateKey: config.firebasePrivateKey,
          }),
    });

  return {
    app,
    auth: getAuth(app),
    db: getFirestore(app),
  };
}
