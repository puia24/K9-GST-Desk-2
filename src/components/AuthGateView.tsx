import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  LogIn,
  LogOut,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import { CONSULTANT_ADMIN_EMAIL } from '../firebase';
import { ClientAccessRequest } from '../types/gst';
import { BrandLogo } from './BrandLogo';
import { ThemeSwitcher } from './ThemeSwitcher';

interface SignInScreenProps {
  authError: string;
  unauthorizedDomain?: string;
  popupBlocked?: boolean;
  signingIn: boolean;
  onSignIn: () => void;
  onRedirectSignIn?: () => void;
}

export function SignInScreen({
  authError,
  unauthorizedDomain,
  popupBlocked = false,
  signingIn,
  onSignIn,
  onRedirectSignIn,
}: SignInScreenProps) {
  const [copiedDomain, setCopiedDomain] = useState(false);
  const isInIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  return (
    <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex flex-col items-center justify-center p-5 gap-4">
      <div className="max-w-md w-full flex justify-end">
        <ThemeSwitcher compact />
      </div>

      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="bg-slate-900 dark:bg-[#071224] px-7 py-6 text-white border-b border-slate-800">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" />
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight">
                K9 Tax Care
              </h1>
              <p className="text-xs text-teal-300 font-medium mt-0.5">
                Billing · Returns · Tax Care
              </p>
            </div>
          </div>
        </div>

        <div className="p-7 space-y-5">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Sign in with Google
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Consultants access the full GST Return Dashboard and Client Ledgers.
              Approved shop clients sign in with their authorized Google account to
              open the Invoice Generator and sync bills directly.
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>Role-Protected Cloud Access</span>
            </div>
            <p className="pl-6 text-[11px] text-slate-500 dark:text-slate-400">
              Client accounts only see their own shop&apos;s Invoice Generator and
              cannot view other shops, purchase ITC, or GST portal passwords.
            </p>
          </div>

          {authError && (
            <div className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-md px-3.5 py-2.5 space-y-2">
              <div>{authError}</div>
              {unauthorizedDomain && (
                <div className="pt-1 border-t border-red-200/80 dark:border-red-800/70 space-y-2 text-[11px] text-red-900 dark:text-red-200">
                  <div className="font-mono bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">{unauthorizedDomain}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(unauthorizedDomain);
                          setCopiedDomain(true);
                          window.setTimeout(() => setCopiedDomain(false), 2000);
                        } catch {
                          // ignore
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-semibold bg-red-50 dark:bg-red-900/50 hover:bg-red-100 text-red-800 dark:text-red-200 rounded shrink-0 cursor-pointer"
                    >
                      {copiedDomain ? (
                        <>
                          <Check className="w-3 h-3" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-red-700 dark:hover:text-red-300"
                  >
                    Open Firebase Authorized Domains Settings
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
              {popupBlocked && isInIframe && typeof window !== 'undefined' && (
                <div className="pt-1 border-t border-red-200/80 dark:border-red-800/70">
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold underline text-red-800 dark:text-red-200 hover:text-red-950 dark:hover:text-white"
                  >
                    Open App in New Tab to Sign In
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? 'Signing in...' : 'Continue with Google'}
            </button>

            {onRedirectSignIn && (
              <button
                type="button"
                disabled={signingIn}
                onClick={onRedirectSignIn}
                className={
                  popupBlocked
                    ? 'w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/50 disabled:opacity-60 transition-colors cursor-pointer'
                    : 'w-full text-center py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2 disabled:opacity-50 cursor-pointer'
                }
              >
                {popupBlocked
                  ? 'Sign in via Redirect (Mobile / PWA)'
                  : 'Popup blocked or on mobile? Sign in via redirect'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PendingApprovalScreenProps {
  userEmail: string;
  displayName?: string;
  myAccessRequest: ClientAccessRequest | null;
  accessRequestSynced: boolean;
  isOnline: boolean;
  onSubmitRequest: (shopNote: string) => Promise<void>;
  onSignOut: () => void;
}

export function PendingApprovalScreen({
  userEmail,
  displayName,
  myAccessRequest,
  accessRequestSynced,
  isOnline,
  onSubmitRequest,
  onSignOut,
}: PendingApprovalScreenProps) {
  const [shopNote, setShopNote] = useState(myAccessRequest?.shopNote ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (myAccessRequest?.shopNote !== undefined) {
      setShopNote((prev) => (prev ? prev : myAccessRequest.shopNote));
    }
  }, [myAccessRequest?.shopNote]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onSubmitRequest(shopNote);
      setFeedback('Your shop details and login request were sent to the consultant.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not send login request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isPending = myAccessRequest?.status === 'PENDING';

  return (
    <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex flex-col items-center justify-center p-5 gap-4">
      <div className="max-w-md w-full flex justify-end">
        <ThemeSwitcher compact />
      </div>

      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-7 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Consultant Approval Required
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              K9 Tax Care · Billing · Returns · Tax Care
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
          <div>
            Signed in as:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
              {userEmail}
            </span>
          </div>
          {displayName && (
            <div className="text-slate-600 dark:text-slate-400">
              Name: <span className="font-medium text-slate-900 dark:text-slate-100">{displayName}</span>
            </div>
          )}

          {accessRequestSynced && isPending ? (
            <div className="flex items-start gap-2 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Your login request has been sent to the GST Consultant (
                <span className="font-mono">{CONSULTANT_ADMIN_EMAIL}</span>). Once
                approved, this screen will unlock your Invoice Generator
                automatically.
              </span>
            </div>
          ) : (
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              This Google account does not have active Invoice Generator permission
              yet. Submit your request below or contact your GST Consultant (
              <span className="font-mono text-slate-800 dark:text-slate-200">{CONSULTANT_ADMIN_EMAIL}</span>
              ) to authorize your shop.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="client-shop-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Shop / Firm Name &amp; Phone (helps consultant identify you)
            </label>
            <input
              id="client-shop-note"
              type="text"
              maxLength={200}
              value={shopNote}
              onChange={(e) => setShopNote(e.target.value)}
              placeholder="e.g. Zoram Hardware, 98620xxxxx"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
            />
          </div>

          {feedback && (
            <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-3 py-2">
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-md px-3 py-2">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isOnline}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting
              ? 'Sending Request...'
              : isPending
              ? 'Update Shop Note for Consultant'
              : 'Send Login Request to Consultant'}
          </button>
        </form>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out / Switch Google Account
        </button>
      </div>
    </div>
  );
}
