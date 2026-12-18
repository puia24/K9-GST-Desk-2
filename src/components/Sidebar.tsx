import {
  Building2,
  ChevronDown,
  Cloud,
  FileSpreadsheet,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBackOverlay } from '../hooks/useMobileBackNavigation';
import { ShopClient, TaxDeskBackupPayload } from '../types/gst';
import { BrandLogo } from './BrandLogo';
import { LocalBackupCard, LocalBackupController } from './LocalBackupCard';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeSwitcher } from './ThemeSwitcher';

export type WorkspaceTab =
  | 'home'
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
  { id: 'home', label: 'Home', icon: Home },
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useBackOverlay('mobile-nav-drawer', mobileMenuOpen, () =>
    setMobileMenuOpen(false)
  );

  const activeNavItem =
    NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectTab = (tab: WorkspaceTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  const handleQuickAddShop = () => {
    onQuickAddShop();
    setMobileMenuOpen(false);
  };

  const renderShopSwitcher = (selectId: string) => (
    <div className="px-4 py-3 border-b border-slate-800/90">
      <div className="flex items-center justify-between mb-1.5">
        <label
          htmlFor={selectId}
          className="text-xs font-medium text-slate-300"
        >
          Active Client Shop
        </label>
        <button
          type="button"
          onClick={handleQuickAddShop}
          className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Shop
        </button>
      </div>

      <div className="relative">
        <select
          id={selectId}
          value={activeShop?.id ?? ''}
          onChange={(e) => onSelectShop(e.target.value)}
          className="w-full min-h-[40px] appearance-none bg-slate-800/80 border border-slate-700 rounded-lg pl-3 pr-8 py-1.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-teal-500/35 focus:border-teal-500 transition-colors cursor-pointer"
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
        <div className="mt-2 text-xs text-slate-400 space-y-0.5 px-0.5">
          <div className="font-mono text-slate-200 font-medium truncate">
            {activeShop.gstin}
          </div>
          <div className="truncate">
            {activeShop.stateName} ({activeShop.stateCode}) ·{' '}
            {activeShop.registrationType === 'COMPOSITION'
              ? 'Composition (1%)'
              : activeShop.registrationType === 'GOVT_TDS'
                ? 'Govt Dept (GSTR-7)'
                : 'Regular GST'}
          </div>
        </div>
      )}
    </div>
  );

  const renderNavButtons = () => (
    <nav className="p-2.5 flex flex-col gap-1" aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => handleSelectTab(item.id)}
            className={`min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 text-left cursor-pointer ${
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
            <span className="truncate">{item.label}</span>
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
  );

  const renderFooter = () => (
    <div className="px-4 py-3 border-t border-slate-800/90 text-xs text-slate-400 space-y-2.5 shrink-0">
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-slate-400 px-0.5">
          Appearance
        </div>
        <ThemeSwitcher tone="dark" className="w-full" />
      </div>
      <LocalBackupCard
        backup={backup}
        onRestoreBackup={onRestoreBackup}
        variant="compact"
        tone="dark"
      />
      <PWAInstallButton tone="dark" />
      <div className="space-y-1.5 px-0.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
            <FileText className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>
              {shops.length} {shops.length === 1 ? 'Client' : 'Clients'}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Cloud className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>{isOnline ? 'Cloud Sync' : 'Offline'}</span>
          </span>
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
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-200 hover:text-white px-2.5 min-h-[32px] rounded bg-slate-800 hover:bg-slate-700 shrink-0 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                Out
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Compact Header Bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 h-14 bg-slate-900 dark:bg-[#071224] text-slate-100 border-b border-slate-800 px-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => handleSelectTab('home')}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
        >
          <BrandLogo size="sm" />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold tracking-tight text-white leading-tight truncate">
              K9 Tax Care
            </div>
            <div className="text-[11px] text-teal-300/90 truncate">
              {activeTab === 'home'
                ? 'Practice Overview'
                : `${activeNavItem.label}${activeShop ? ` · ${activeShop.shopName}` : ''}`}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileMenuOpen}
          className="relative inline-flex items-center justify-center w-11 h-11 rounded-lg bg-slate-800/90 border border-slate-700 text-white hover:bg-slate-700 shrink-0 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          {pendingRequestCount > 0 && (
            <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded bg-amber-400 text-slate-950 font-mono text-[10px] font-bold leading-none">
              {pendingRequestCount}
            </span>
          )}
        </button>
      </header>

      {/* Mobile Slide-In Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] cursor-pointer"
          />

          <aside className="relative z-10 w-[min(86vw,320px)] max-w-full h-full bg-slate-900 dark:bg-[#071224] text-slate-100 border-r border-slate-800 flex flex-col justify-between overflow-y-auto shadow-2xl">
            <div>
              <div className="px-4 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandLogo size="sm" />
                  <div className="min-w-0">
                    <div className="font-display text-base font-bold tracking-tight text-white leading-tight truncate">
                      K9 Tax Care
                    </div>
                    <div className="text-[10px] font-medium text-teal-300/90 tracking-wide truncate">
                      Billing · Returns · Tax Care
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {renderShopSwitcher('mobile-active-shop-select')}
              {renderNavButtons()}
            </div>

            {renderFooter()}
          </aside>
        </div>
      )}

      {/* Desktop Sidebar — fixed to viewport height, non-scrolling */}
      <aside className="no-print hidden lg:flex lg:w-[17.5rem] xl:w-[18.5rem] lg:h-screen lg:max-h-screen lg:shrink-0 lg:overflow-hidden bg-slate-900 dark:bg-[#071224] text-slate-100 border-r border-slate-800 flex-col justify-between select-none">
        <div className="min-h-0 flex-1 flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('home')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <BrandLogo size="sm" />
              <div className="min-w-0">
                <div className="font-display text-base font-bold tracking-tight text-white leading-tight truncate">
                  K9 Tax Care
                </div>
                <div className="text-[11px] font-medium text-teal-300/90 tracking-wide truncate">
                  Billing · Returns · Tax Care
                </div>
              </div>
            </button>
            <PWAInstallButton compact tone="dark" />
          </div>

          {renderShopSwitcher('desktop-active-shop-select')}
          {renderNavButtons()}
        </div>

        {renderFooter()}
      </aside>
    </>
  );
}
