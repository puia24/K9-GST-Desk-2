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

interface SignInScreenProps {
  authError: string;
  unauthorizedDomain?: string;
  signingIn: boolean;
  onSignIn: () => void;
}

export function SignInScreen({
  authError,
  unauthorizedDomain,
  signingIn,
  onSignIn,
}: SignInScreenProps) {
  const [copiedDomain, setCopiedDomain] = useState(false);

  return (
    <div className="min-h-screen bg-[#f3f5f8] flex items-center justify-center p-5">
      <div className="max-w-md w-full bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        <div className="bg-[#0f172a] px-7 py-6 text-white">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="w-4 h-4"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 4v16" />
                <path d="M13 4 6.5 11.5 13 20" />
                <path d="M17 8h2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
              </svg>
            </span>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight">
                K9 GST Desk
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                GST Return Portal &amp; Authorized Client Invoicing
              </p>
            </div>
          </div>
        </div>

        <div className="p-7 space-y-5">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              Sign in with Google
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Consultants access the full GST Return Dashboard and Client Ledgers.
              Approved shop clients sign in with their authorized Google account to
              open the Invoice Generator and sync bills directly.
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-2 font-medium text-slate-800">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
              <span>Role-Protected Cloud Access</span>
            </div>
            <p className="pl-6 text-[11px] text-slate-500">
              Client accounts only see their own shop&apos;s Invoice Generator and
              cannot view other shops, purchase ITC, or GST portal passwords.
            </p>
          </div>

          {authError && (
            <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5 space-y-2">
              <div>{authError}</div>
              {unauthorizedDomain && (
                <div className="pt-1 border-t border-red-200/80 space-y-2 text-[11px] text-red-900">
                  <div className="font-mono bg-white border border-red-200 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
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
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-semibold bg-red-50 hover:bg-red-100 text-red-800 rounded shrink-0 cursor-pointer"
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
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-red-700"
                  >
                    Open Firebase Authorized Domains Settings
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={onSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            {signingIn ? 'Signing in...' : 'Continue with Google'}
          </button>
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
    <div className="min-h-screen bg-[#f3f5f8] flex items-center justify-center p-5">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-sm p-7 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Consultant Approval Required
            </h1>
            <p className="text-xs text-slate-500">
              K9 GST Desk · Invoice Generator Access
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-xs text-slate-700">
          <div>
            Signed in as:{' '}
            <span className="font-mono font-semibold text-slate-900 break-all">
              {userEmail}
            </span>
          </div>
          {displayName && (
            <div className="text-slate-600">
              Name: <span className="font-medium text-slate-900">{displayName}</span>
            </div>
          )}

          {accessRequestSynced && isPending ? (
            <div className="flex items-start gap-2 rounded-md bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Your login request has been sent to the GST Consultant (
                <span className="font-mono">{CONSULTANT_ADMIN_EMAIL}</span>). Once
                approved, this screen will unlock your Invoice Generator
                automatically.
              </span>
            </div>
          ) : (
            <p className="text-slate-600 leading-relaxed">
              This Google account does not have active Invoice Generator permission
              yet. Submit your request below or contact your GST Consultant (
              <span className="font-mono text-slate-800">{CONSULTANT_ADMIN_EMAIL}</span>
              ) to authorize your shop.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="client-shop-note"
              className="block text-xs font-medium text-slate-700 mb-1"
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
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          {feedback && (
            <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
              {feedback}
            </div>
          )}
          {errorMsg && (
            <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isOnline}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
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
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out / Switch Google Account
        </button>
      </div>
    </div>
  );
}
