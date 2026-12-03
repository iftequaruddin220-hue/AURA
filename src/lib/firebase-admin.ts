import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

export const firebaseProjectId = (
  process.env.FIREBASE_PROJECT_ID ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.GCLOUD_PROJECT ||
  ''
).trim();

let resolvedAdminAuth: Auth | null = null;
if (firebaseProjectId && firebaseProjectId !== 'remixed-project-id') {
  if (!getApps().length) {
    initializeApp({
      projectId: firebaseProjectId,
    });
  }
  resolvedAdminAuth = getAuth();
}

export const adminAuth: Auth | null = resolvedAdminAuth;
