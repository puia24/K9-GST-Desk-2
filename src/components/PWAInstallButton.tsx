import { MonitorDown, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  tone?: 'light' | 'dark';
}

export function PWAInstallButton({
  compact = false,
  tone = 'light',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const isInIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  const isDark = tone === 'dark';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          compact
            ? isDark
              ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-300 bg-slate-800/90 border border-slate-700 rounded-md hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer'
              : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : isDark
              ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-100 bg-slate-800/90 border border-slate-700 rounded-lg hover:bg-slate-800 hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
              : 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <MonitorDown className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Install App' : 'Install Desktop App'}</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {isIOS
                    ? 'Install on iPhone / iPad'
                    : 'Install K9 GST Desk on Desktop'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Run K9 GST Desk in its own standalone desktop window
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to install K9 GST Desk.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-700">
                {isInIframe && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-900">
                    Browsers block app installation inside an embedded preview frame. Open your deployed site URL (e.g. your Vercel URL) directly in a normal Chrome or Edge tab first.
                  </div>
                )}
                <ol className="space-y-2 list-decimal list-inside text-sm">
                  <li>
                    Open this app in <strong>Google Chrome</strong> or{' '}
                    <strong>Microsoft Edge</strong> on your PC/Mac.
                  </li>
                  <li>
                    Click the <strong>Install icon</strong> (monitor with down arrow) on the right side of the address bar, OR click{' '}
                    <strong>⋮ Menu → Cast, save, and share → Install K9 GST Desk</strong> (Edge:{' '}
                    <strong>⋯ → Apps → Install this site as an app</strong>).
                  </li>
                </ol>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Local ledger data remains available</span>
    </div>
  );
}
