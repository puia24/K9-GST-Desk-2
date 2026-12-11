import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const CONSULTANT_ADMIN_EMAIL = 'puia4mlbb@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function getProviderEmail(user: User | null): string {
  if (!user) return '';
  for (const profile of user.providerData ?? []) {
    if (typeof profile?.email === 'string' && profile.email.trim()) {
      return profile.email.trim();
    }
  }
  return '';
}

export function getUserEmail(user: User | null): string {
  const primary = typeof user?.email === 'string' ? user.email.trim() : '';
  return primary || getProviderEmail(user);
}

export function encodeEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
}

export function buildGrantId(shopId: string, email: string): string {
  return `${shopId}__${encodeEmailKey(email)}`;
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
