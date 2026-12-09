import {
  Building2,
  ChevronDown,
  Cloud,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { ShopClient, TaxDeskBackupPayload } from '../types/gst';
import { LocalBackupCard, LocalBackupController } from './LocalBackupCard';
import { PWAInstallButton } from './PWAInstallButton';

export type WorkspaceTab =
  | 'dashboard'
  | 'ledger'
  | 'invoice-generator'
  | 'clients'
  | 'consultant-billing';

interface SidebarProps {
  shops: ShopClient[];
  activeShop: ShopClient | null;
  onSelectShop: (shopId: string) => void;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onQuickAddShop: () => void;
  backup: LocalBackupController;
  onRestoreBackup: (payload: TaxDeskBackupPayload) => void;
  userEmail?: string;
  isOnline?: boolean;
  pendingRequestCount?: number;
  onSignOut?: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'GST Return Dashboard', icon: LayoutDashboard },
  { id: 'ledger', label: 'Purchase & Sales', icon: FileSpreadsheet },
  { id: 'invoice-generator', label: 'Invoice Generator', icon: ReceiptText },
  { id: 'clients', label: 'Client Shops', icon: Building2 },
  { id: 'consultant-billing', label: 'Consultant Fee Tracker', icon: Wallet },
];

export function Sidebar({
  shops,
  activeShop,
  onSelectShop,
  activeTab,
  onSelectTab,
  onQuickAddShop,
  backup,
  onRestoreBackup,
  userEmail,
  isOnline = true,
  pendingRequestCount = 0,
  onSignOut,
}: SidebarProps) {
  return (
    <aside className="no-print w-full lg:w-[272px] lg:shrink-0 bg-[#0f172a] text-slate-100 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col justify-between">
      <div>
        {/* Brand Wordmark */}
        <div className="px-5 py-4 border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-xs shrink-0"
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
            <span className="font-display text-lg font-bold tracking-tight text-white">
              K9 GST Desk
            </span>
          </div>
          <PWAInstallButton compact tone="dark" />
        </div>

        {/* Active Client Shop Switcher */}
        <div className="px-4 py-4 border-b border-slate-800/90">
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="active-shop-select"
              className="text-xs font-medium text-slate-400"
            >
              Active Client Shop
            </label>
            <button
              type="button"
              onClick={onQuickAddShop}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Shop
            </button>
          </div>

          <div className="relative">
            <select
              id="active-shop-select"
              value={activeShop?.id ?? ''}
              onChange={(e) => onSelectShop(e.target.value)}
              className="w-full appearance-none bg-slate-800/80 border border-slate-700 rounded-lg pl-3 pr-8 py-2.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-teal-500/35 focus:border-teal-500 transition-colors cursor-pointer"
            >
              {shops.length === 0 ? (
                <option value="" className="bg-slate-900 text-slate-200">
                  No shops added
                </option>
              ) : (
                shops.map((shop) => (
                  <option
                    key={shop.id}
                    value={shop.id}
                    className="bg-slate-900 text-slate-100"
                  >
                    {shop.shopName}
                  </option>
                ))
              )}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          {activeShop && (
            <div className="mt-2.5 text-xs text-slate-400 space-y-0.5 px-0.5">
              <div className="font-mono text-slate-200 font-medium truncate">
                {activeShop.gstin}
              </div>
              <div className="truncate">
                {activeShop.stateName} ({activeShop.stateCode}) ·{' '}
                {activeShop.registrationType === 'COMPOSITION'
                  ? 'Composition (1%)'
                  : 'Regular GST'}
              </div>
            </div>
          )}
        </div>

        {/* Workspace Navigation */}
        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 text-left cursor-pointer ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/75'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
                {item.id === 'clients' && pendingRequestCount > 0 && (
                  <span
                    aria-label={`${pendingRequestCount} pending login requests`}
                    className="ml-auto inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded bg-amber-400 text-slate-950 font-mono text-[11px] font-bold leading-none"
                  >
                    {pendingRequestCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Info & Desktop App Install */}
      <div className="hidden lg:block px-4 py-4 border-t border-slate-800/90 text-xs text-slate-400 space-y-3">
        <LocalBackupCard
          backup={backup}
          onRestoreBackup={onRestoreBackup}
          variant="compact"
          tone="dark"
        />
        <PWAInstallButton tone="dark" />
        <div className="space-y-2 px-1">
          <div className="flex items-center gap-1.5 text-slate-200 font-medium">
            <FileText className="w-3.5 h-3.5 text-teal-400" />
            <span>
              {shops.length} Registered {shops.length === 1 ? 'Client' : 'Clients'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-400">
            <Cloud className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>{isOnline ? 'Cloud Sync Active' : 'Offline Mode'}</span>
          </div>
          {userEmail && (
            <div className="pt-2 border-t border-slate-800/90 flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-mono text-slate-300">
                {userEmail}
              </span>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Sign Out"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Out
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
