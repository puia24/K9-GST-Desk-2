import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  popupBlocked: boolean;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  refreshAuthSession: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out`));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function extractAuthErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code ?? '');
  }
  return '';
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
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const reloadedUidsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  const applyAuthFailure = useCallback((err: unknown, elapsedMs?: number) => {
    const code = extractAuthErrorCode(err);
    const msg =
      err instanceof Error ? err.message : 'Google sign-in failed. Please try again.';
    const hostname =
      typeof window !== 'undefined' ? window.location.hostname : '';

    if (
      code === 'auth/unauthorized-domain' ||
      msg.includes('auth/unauthorized-domain')
    ) {
      setUnauthorizedDomain(hostname);
      setPopupBlocked(false);
      setAuthError(
        `Domain "${hostname}" needs to be added to Firebase Authorized Domains before Google Sign-In works.`
      );
      return;
    }

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      msg.includes('popup-blocked')
    ) {
      setPopupBlocked(true);
      setAuthError(
        'Your browser blocked the Google Sign-In popup window. Tap "Sign in via Redirect" below (or allow popups / open in a new tab).'
      );
      return;
    }

    if (
      code === 'auth/popup-closed-by-user' ||
      msg.includes('popup-closed-by-user')
    ) {
      if (typeof elapsedMs === 'number' && elapsedMs < 1500) {
        setPopupBlocked(true);
        setAuthError(
          'The Google Sign-In popup closed immediately (often caused by a popup blocker or standalone app mode). Tap "Sign in via Redirect" below or open in a browser tab.'
        );
      }
      return;
    }

    if (code === 'auth/cancelled-popup-request') {
      return;
    }

    if (code === 'auth/web-storage-unsupported') {
      setPopupBlocked(true);
      setAuthError(
        'Browser storage or third-party cookies are blocked here. Enable cookies/storage for this site or open the app in a normal browser tab.'
      );
      return;
    }

    if (code === 'auth/network-request-failed') {
      setAuthError(
        'Network error while contacting Google Sign-In. Please check your internet connection and try again.'
      );
      return;
    }

    if (code === 'auth/user-disabled') {
      setAuthError(
        'This Google account has been disabled in Firebase Authentication.'
      );
      return;
    }

    if (code === 'auth/account-exists-with-different-credential') {
      setAuthError(
        'An account already exists with this email using another sign-in method. Please check Firebase Authentication user account linking.'
      );
      return;
    }

    if (code === 'auth/internal-error') {
      setPopupBlocked(true);
      setAuthError(
        'Google Sign-In encountered a browser frame or session error. Try "Sign in via Redirect" or open the app in a new tab.'
      );
      return;
    }

    setAuthError(msg);
  }, []);

  const hydrateUserAuthState = useCallback(
    async (nextUser: User | null, forceTokenRefresh = false) => {
      if (!mountedRef.current) return;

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

      setAuthError('');
      setUnauthorizedDomain('');
      setPopupBlocked(false);

      let currentUser: User = nextUser;
      const needsReload =
        forceTokenRefresh ||
        (!currentUser.email && !reloadedUidsRef.current.has(currentUser.uid));
      if (needsReload) {
        reloadedUidsRef.current.add(currentUser.uid);
        try {
          await withTimeout(currentUser.reload(), 5000, 'Auth reload');
          if (auth.currentUser && auth.currentUser.uid === currentUser.uid) {
            currentUser = auth.currentUser;
          }
        } catch {
          // ignore reload failure or timeout
        }
      }
      if (!mountedRef.current) return;

      let claimEmail = '';
      let claimEmailVerified = false;
      try {
        const shouldForce =
          forceTokenRefresh ||
          !currentUser.email ||
          !currentUser.emailVerified;
        const tokenResult = await withTimeout(
          currentUser.getIdTokenResult(shouldForce),
          5000,
          'Token refresh'
        );
        if (typeof tokenResult.claims.email === 'string') {
          claimEmail = tokenResult.claims.email.trim();
        }
        claimEmailVerified = tokenResult.claims.email_verified === true;
      } catch {
        // ignore token fetch failure or timeout
      }
      if (!mountedRef.current) return;

      const pEmail = getProviderEmail(currentUser);
      const effectiveEmail =
        (typeof currentUser.email === 'string' ? currentUser.email.trim() : '') ||
        claimEmail ||
        pEmail;
      const effectiveVerified = Boolean(
        currentUser.emailVerified || claimEmailVerified
      );

      setUser(currentUser);
      setProviderEmail(pEmail);
      setTokenEmail(
        claimEmail ||
          (typeof currentUser.email === 'string' ? currentUser.email.trim() : '')
      );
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
        const adminSnap = await withTimeout(
          getDoc(doc(db, 'admins', currentUser.uid)),
          5000,
          'Admin check'
        );
        if (mountedRef.current) {
          setIsAdmin(adminSnap.exists());
        }
      } catch {
        if (mountedRef.current) {
          setIsAdmin(false);
        }
      } finally {
        if (mountedRef.current) {
          setAuthReady(true);
        }
      }
    },
    []
  );

  useEffect(() => {
    mountedRef.current = true;

    const safetyTimer = window.setTimeout(() => {
      if (mountedRef.current) {
        setAuthReady(true);
      }
    }, 8000);

    // Complete redirect sign-in if the user returned from signInWithRedirect
    void getRedirectResult(auth)
      .then((result) => {
        if (mountedRef.current && result?.user) {
          return hydrateUserAuthState(result.user, false);
        }
      })
      .catch((err) => {
        if (mountedRef.current) {
          applyAuthFailure(err);
          setSigningIn(false);
          setAuthReady(true);
        }
      });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      window.clearTimeout(safetyTimer);
      void hydrateUserAuthState(nextUser, false);
    });

    return () => {
      mountedRef.current = false;
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [applyAuthFailure, hydrateUserAuthState]);

  const signInWithGoogle = async () => {
    setAuthError('');
    setUnauthorizedDomain('');
    setPopupBlocked(false);
    setSigningIn(true);
    const startedAt = Date.now();
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred?.user && mountedRef.current) {
        await hydrateUserAuthState(cred.user, false);
      }
    } catch (err) {
      applyAuthFailure(err, Date.now() - startedAt);
    } finally {
      if (mountedRef.current) {
        setSigningIn(false);
      }
    }
  };

  const signInWithGoogleRedirect = async () => {
    setAuthError('');
    setUnauthorizedDomain('');
    setPopupBlocked(false);
    setSigningIn(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      applyAuthFailure(err);
      if (mountedRef.current) {
        setSigningIn(false);
      }
    }
  };

  const refreshAuthSession = useCallback(async () => {
    if (!auth.currentUser) return;
    await hydrateUserAuthState(auth.currentUser, true);
  }, [hydrateUserAuthState]);

  const signOutUser = async () => {
    setAuthError('');
    setUnauthorizedDomain('');
    setPopupBlocked(false);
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
    popupBlocked,
    signingIn,
    signInWithGoogle,
    signInWithGoogleRedirect,
    refreshAuthSession,
    signOutUser,
  };
}
