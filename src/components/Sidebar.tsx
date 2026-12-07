import {
  Building2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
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
}: SidebarProps) {
  return (
    <aside className="no-print w-full lg:w-64 lg:shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between">
      <div>
        {/* Brand Wordmark */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            K9 GST Desk
          </span>
          <PWAInstallButton compact />
        </div>

        {/* Active Client Shop Switcher */}
        <div className="px-4 py-4 border-b border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="active-shop-select"
              className="text-xs font-medium text-slate-500"
            >
              Active Client Shop
            </label>
            <button
              type="button"
              onClick={onQuickAddShop}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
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
              className="w-full appearance-none bg-slate-50 border border-slate-300 rounded-md pl-3 pr-8 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
            >
              {shops.length === 0 ? (
                <option value="">No shops added</option>
              ) : (
                shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.shopName}
                  </option>
                ))
              )}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          {activeShop && (
            <div className="mt-2.5 text-xs text-slate-600 space-y-0.5">
              <div className="font-mono text-slate-800 font-medium truncate">
                {activeShop.gstin}
              </div>
              <div className="truncate text-slate-500">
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
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 text-left cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Info & Desktop App Install */}
      <div className="hidden lg:block px-4 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-3">
        <LocalBackupCard
          backup={backup}
          onRestoreBackup={onRestoreBackup}
          variant="compact"
        />
        <PWAInstallButton />
        <div className="space-y-1 px-1">
          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
            <FileText className="w-3.5 h-3.5 text-teal-700" />
            <span>{shops.length} Registered {shops.length === 1 ? 'Client' : 'Clients'}</span>
          </div>
          <div>Auto-saved locally in browser</div>
        </div>
      </div>
    </aside>
  );
}
