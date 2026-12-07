import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  auth,
  CONSULTANT_ADMIN_EMAIL,
  db,
  googleProvider,
} from '../firebase';

export interface AuthState {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  authError: string;
  unauthorizedDomain: string;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState('');
  const [unauthorizedDomain, setUnauthorizedDomain] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);

      if (!nextUser) {
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      const emailLower = (nextUser.email ?? '').toLowerCase();
      if (nextUser.emailVerified && emailLower === CONSULTANT_ADMIN_EMAIL) {
        setIsAdmin(true);
        setAuthReady(true);
        return;
      }

      // Check trusted /admins/{uid} doc if not primary consultant email
      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (active) {
          setIsAdmin(adminSnap.exists());
        }
      } catch {
        if (active) {
          setIsAdmin(false);
        }
      } finally {
        if (active) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = async () => {
    setAuthError('');
    setUnauthorizedDomain('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const msg =
        err instanceof Error ? err.message : 'Google sign-in failed. Please try again.';
      if (
        code === 'auth/unauthorized-domain' ||
        msg.includes('auth/unauthorized-domain')
      ) {
        setUnauthorizedDomain(window.location.hostname);
        setAuthError(
          `Domain "${window.location.hostname}" needs to be added to Firebase Authorized Domains before Google Sign-In works.`
        );
      } else if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    setAuthError('');
    setUnauthorizedDomain('');
    await signOut(auth);
  };

  return {
    user,
    authReady,
    isAdmin,
    authError,
    unauthorizedDomain,
    signingIn,
    signInWithGoogle,
    signOutUser,
  };
}
