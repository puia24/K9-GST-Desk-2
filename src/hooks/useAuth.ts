import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import {
  auth,
  CONSULTANT_ADMIN_EMAIL,
  db,
  getProviderEmail,
  getUserEmail,
  googleProvider,
} from '../firebase';

export interface AuthState {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  resolvedEmail: string;
  providerEmail: string;
  tokenEmail: string;
  tokenEmailVerified: boolean;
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
  const [resolvedEmail, setResolvedEmail] = useState('');
  const [providerEmail, setProviderEmail] = useState('');
  const [tokenEmail, setTokenEmail] = useState('');
  const [tokenEmailVerified, setTokenEmailVerified] = useState(false);
  const [authError, setAuthError] = useState('');
  const [unauthorizedDomain, setUnauthorizedDomain] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const reloadedUidsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;

      if (!nextUser) {
        setUser(null);
        setIsAdmin(false);
        setResolvedEmail('');
        setProviderEmail('');
        setTokenEmail('');
        setTokenEmailVerified(false);
        setAuthReady(true);
        return;
      }

      let currentUser: User = nextUser;
      if (!currentUser.email && !reloadedUidsRef.current.has(currentUser.uid)) {
        reloadedUidsRef.current.add(currentUser.uid);
        try {
          await currentUser.reload();
          if (auth.currentUser && auth.currentUser.uid === currentUser.uid) {
            currentUser = auth.currentUser;
          }
        } catch {
          // ignore reload failure
        }
      }
      if (!active) return;

      let claimEmail = '';
      let claimEmailVerified = false;
      try {
        const tokenResult = await currentUser.getIdTokenResult(!currentUser.email);
        if (typeof tokenResult.claims.email === 'string') {
          claimEmail = tokenResult.claims.email.trim();
        }
        claimEmailVerified = tokenResult.claims.email_verified === true;
      } catch {
        // ignore token fetch failure
      }
      if (!active) return;

      const pEmail = getProviderEmail(currentUser);
      const effectiveEmail =
        (typeof currentUser.email === 'string' ? currentUser.email.trim() : '') ||
        claimEmail ||
        pEmail;
      const effectiveVerified = Boolean(currentUser.emailVerified || claimEmailVerified);

      setUser(currentUser);
      setProviderEmail(pEmail);
      setTokenEmail(claimEmail || (typeof currentUser.email === 'string' ? currentUser.email.trim() : ''));
      setTokenEmailVerified(effectiveVerified);
      setResolvedEmail(effectiveEmail || getUserEmail(currentUser));

      const emailLower = effectiveEmail.toLowerCase();
      if (effectiveVerified && emailLower === CONSULTANT_ADMIN_EMAIL) {
        setIsAdmin(true);
        setAuthReady(true);
        return;
      }

      // Check trusted /admins/{uid} doc if not primary consultant email
      try {
        const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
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
    resolvedEmail,
    providerEmail,
    tokenEmail,
    tokenEmailVerified,
    authError,
    unauthorizedDomain,
    signingIn,
    signInWithGoogle,
    signOutUser,
  };
}
