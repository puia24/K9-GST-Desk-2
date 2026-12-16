import {
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Settings2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ClientMonthlyFeeRecord,
  PortalFilingStage,
  ShopClient,
} from '../types/gst';

interface GstPortalFilingBarProps {
  shop: ShopClient;
  periodKey: string;
  periodLabel: string;
  feeRecord?: ClientMonthlyFeeRecord;
  onUpdateFilingRecord: (
    patch: Partial<Omit<ClientMonthlyFeeRecord, 'id' | 'shopId' | 'month'>>
  ) => void;
  onGoToClients: () => void;
}

function resolveStage(
  rec?: ClientMonthlyFeeRecord
): PortalFilingStage {
  if (rec?.portalStage) return rec.portalStage;
  if (rec?.gstr3bStatus === 'Filed') return 'GSTR3B_PAID_FILED';
  if (rec?.gstr1Status === 'Filed') return 'GSTR1_FILED';
  return 'PENDING';
}

export function GstPortalFilingBar({
  shop,
  periodKey,
  periodLabel,
  feeRecord,
  onUpdateFilingRecord,
  onGoToClients,
}: GstPortalFilingBarProps) {
  const [copiedField, setCopiedField] = useState<'username' | 'password' | null>(
    null
  );
  const [copyError, setCopyError] = useState('');
  const [showPasswordPreview, setShowPasswordPreview] = useState(false);
  const [arnInput, setArnInput] = useState(feeRecord?.arn ?? '');
  const [arnSavedToast, setArnSavedToast] = useState(false);

  useEffect(() => {
    setArnInput(feeRecord?.arn ?? '');
  }, [feeRecord?.arn, shop.id, periodKey]);

  const username = shop.gstPortalUsername?.trim() || '';
  const password = shop.gstPortalPassword || '';
  const hasUsername = username.length > 0;
  const hasPassword = password.length > 0;

  const activeStage = resolveStage(feeRecord);
  const isComposition = shop.registrationType === 'COMPOSITION';
  const isGovtTds = shop.registrationType === 'GOVT_TDS';

  const stageOptions: {
    id: PortalFilingStage;
    label: string;
    activeClass: string;
  }[] = isComposition
    ? [
        {
          id: 'PENDING',
          label: 'Pending',
          activeClass: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm',
        },
        {
          id: 'GSTR1_FILED',
          label: 'Challan Generated',
          activeClass: 'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 shadow-sm',
        },
        {
          id: 'GSTR3B_PAID_FILED',
          label: 'CMP-08 Paid & Filed',
          activeClass: 'bg-emerald-700 text-white shadow-sm',
        },
      ]
    : isGovtTds
      ? [
          {
            id: 'PENDING',
            label: 'Pending',
            activeClass: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm',
          },
          {
            id: 'GSTR1_FILED',
            label: 'TDS Challan Paid',
            activeClass: 'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 shadow-sm',
          },
          {
            id: 'GSTR3B_PAID_FILED',
            label: 'GSTR-7 Filed',
            activeClass: 'bg-emerald-700 text-white shadow-sm',
          },
        ]
      : [
          {
            id: 'PENDING',
            label: 'Pending',
            activeClass: 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm',
          },
          {
            id: 'GSTR1_FILED',
            label: 'GSTR-1 Filed',
            activeClass: 'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 shadow-sm',
          },
          {
            id: 'GSTR3B_PAID_FILED',
            label: 'GSTR-3B Paid & Filed',
            activeClass: 'bg-emerald-700 text-white shadow-sm',
          },
        ];

  const copyValue = async (
    field: 'username' | 'password',
    value: string
  ) => {
    setCopyError('');
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      setCopyError('Clipboard access blocked. Please copy manually.');
    }
  };

  const handleStageChange = (stage: PortalFilingStage) => {
    const gstr1Status = stage === 'PENDING' ? 'Pending' : 'Filed';
    const gstr3bStatus = stage === 'GSTR3B_PAID_FILED' ? 'Filed' : 'Pending';
    onUpdateFilingRecord({
      portalStage: stage,
      gstr1Status,
      gstr3bStatus,
    });
  };

  const handleArnCommit = () => {
    const clean = arnInput.trim().toUpperCase();
    if (clean === (feeRecord?.arn ?? '')) return;
    onUpdateFilingRecord({ arn: clean });
    if (clean) {
      setArnSavedToast(true);
      window.setTimeout(() => setArnSavedToast(false), 2000);
    }
  };

  return (
    <section
      aria-label="Direct GST Portal Filing and Credentials Bar"
      className="k9-surface p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
        {/* Left: Credentials & Quick-Copy */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 mr-1">
            <KeyRound className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>GST Portal Login</span>
          </div>

          {hasUsername || hasPassword ? (
            <>
              <div className="inline-flex items-center gap-2 bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">ID:</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {hasUsername ? username : 'Not set'}
                </span>
                <button
                  type="button"
                  disabled={!hasUsername}
                  onClick={() => void copyValue('username', username)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedField === 'username' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Username</span>
                    </>
                  )}
                </button>
              </div>

              <div className="inline-flex items-center gap-2 bg-slate-50/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Pass:</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 min-w-[68px]">
                  {hasPassword
                    ? showPasswordPreview
                      ? password
                      : '••••••••'
                    : 'Not set'}
                </span>
                {hasPassword && (
                  <button
                    type="button"
                    onClick={() => setShowPasswordPreview((prev) => !prev)}
                    title={showPasswordPreview ? 'Hide password' : 'Show password'}
                    aria-label={showPasswordPreview ? 'Hide password' : 'Show password'}
                    className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPasswordPreview ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!hasPassword}
                  onClick={() => void copyValue('password', password)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedField === 'password' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy Password</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>No portal credentials saved for {shop.shopName}.</span>
              <button
                type="button"
                onClick={onGoToClients}
                className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                <Settings2 className="w-3 h-3" />
                Add in Client Shops
              </button>
            </div>
          )}
        </div>

        {/* Right: Launch GST Portal + Filing Stage Toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="https://gst.gov.in"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 shadow-xs transition-all duration-150 whitespace-nowrap shrink-0"
          >
            <span>File &amp; Pay on GST Portal</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>

          <div
            role="group"
            aria-label={`Return filing status for ${periodLabel}`}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-lg"
          >
            {stageOptions.map((opt) => {
              const isSelected = activeStage === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleStageChange(opt.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? opt.activeClass
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Compact ARN Row & Toast Feedback */}
      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="portal-arn-input"
            className="font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
          >
            ARN ({periodLabel}):
          </label>
          <input
            id="portal-arn-input"
            type="text"
            value={arnInput}
            onChange={(e) => setArnInput(e.target.value.toUpperCase())}
            onBlur={handleArnCommit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleArnCommit();
              }
            }}
            placeholder="Optional Acknowledgement Ref No (e.g. AA151226001234X)"
            className="w-64 sm:w-72 px-2.5 py-1 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
          />
          <button
            type="button"
            onClick={handleArnCommit}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Save ARN
          </button>
          {arnSavedToast && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              ARN saved
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
          {copiedField && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              Copied {copiedField === 'username' ? 'GST Portal Username' : 'GST Portal Password'} to clipboard!
            </span>
          )}
          {copyError && <span className="text-red-600 dark:text-red-400">{copyError}</span>}
          {!copiedField && !copyError && hasUsername && (
            <button
              type="button"
              onClick={onGoToClients}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Edit Portal Credentials
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
