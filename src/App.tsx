import { Bell, CloudUpload, LogOut } from 'lucide-react';
import { useState } from 'react';
import { PendingApprovalScreen, SignInScreen } from './components/AuthGateView';
import { ClientShopsView } from './components/ClientShopsView';
import { ConsultantBillingView } from './components/ConsultantBillingView';
import { DashboardReturnsView } from './components/DashboardReturnsView';
import { InvoiceGeneratorView } from './components/InvoiceGeneratorView';
import { LedgerEntryView } from './components/LedgerEntryView';
import { SaveBackupDialogModal } from './components/LocalBackupCard';
import { PrintableInvoiceModal } from './components/PrintableInvoiceModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { Sidebar, WorkspaceTab } from './components/Sidebar';
import { useAuth } from './hooks/useAuth';
import {
  FigureRoundingProvider,
  useFigureRounding,
} from './hooks/useFigureRounding';
import {
  hasLocalStorageLegacyData,
  useFirestoreGstStore,
} from './hooks/useFirestoreGstStore';
import { useLocalDriveBackup } from './hooks/useLocalDriveBackup';
import { GstInvoice } from './types/gst';

function AppShell() {
  useFigureRounding();
  const {
    user,
    authReady,
    isAdmin,
    authError,
    unauthorizedDomain,
    signingIn,
    signInWithGoogle,
    signOutUser,
  } = useAuth();

  const {
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    shopGrants,
    accessRequests,
    myAccessRequest,
    accessRequestSynced,
    activeShop,
    activeShopId,
    setActiveShopId,
    selectedMonth,
    setSelectedMonth,
    cloudLoading,
    clientGrantsLoaded,
    isOnline,
    syncingOffline,
    pendingOfflineCount,
    syncOfflineInvoicesNow,
    addShop,
    updateShop,
    deleteShop,
    addInvoice,
    addInvoicesBulk,
    updateInvoice,
    deleteInvoice,
    addChallansBulk,
    deleteChallan,
    updateFirmSettings,
    upsertFeeRecord,
    grantClientAccess,
    toggleClientAccess,
    revokeClientAccess,
    submitMyAccessRequest,
    approveAccessRequest,
    dismissAccessRequest,
    deleteAccessRequest,
    resetDemoData,
    restoreBackupPayload,
    migrateLocalStorageToCloud,
  } = useFirestoreGstStore(user, authReady, isAdmin);

  const backup = useLocalDriveBackup({
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    activeShopId,
    selectedMonth,
  });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [previewInvoice, setPreviewInvoice] = useState<GstInvoice | null>(null);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState('');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f3f5f8] flex items-center justify-center p-6">
        <div className="k9-surface px-6 py-5 text-sm font-medium text-slate-700">
          Loading K9 GST Desk...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        authError={authError}
        unauthorizedDomain={unauthorizedDomain}
        signingIn={signingIn}
        onSignIn={() => void signInWithGoogle()}
      />
    );
  }

  // Client Mode (any verified signed-in user who is NOT Consultant Admin)
  if (!isAdmin) {
    if (shops.length === 0 && !clientGrantsLoaded && isOnline) {
      return (
        <div className="min-h-screen bg-[#f3f5f8] flex items-center justify-center p-6">
          <div className="k9-surface px-6 py-5 text-sm font-medium text-slate-700">
            Checking your Invoice Generator authorization...
          </div>
        </div>
      );
    }

    if (shops.length === 0) {
      return (
        <PendingApprovalScreen
          userEmail={user.email ?? 'Unknown account'}
          displayName={user.displayName ?? undefined}
          myAccessRequest={myAccessRequest}
          accessRequestSynced={accessRequestSynced}
          isOnline={isOnline}
          onSubmitRequest={submitMyAccessRequest}
          onSignOut={() => void signOutUser()}
        />
      );
    }

    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f3f5f8] text-slate-900">
        <header className="no-print bg-[#0f172a] text-white border-b border-slate-800 px-4 sm:px-6 py-3">
          <div className="w-full max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0"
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
              <div className="min-w-0">
                <div className="font-display text-base font-bold tracking-tight truncate">
                  K9 GST Desk · Client Invoice Generator
                </div>
                <div className="text-[11px] text-slate-300 font-mono truncate">
                  {user.email}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {shops.length > 1 && (
                <select
                  value={activeShop?.id ?? ''}
                  onChange={(e) => setActiveShopId(e.target.value)}
                  className="max-w-full bg-slate-800 border border-slate-700 rounded-md px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id} className="bg-slate-900">
                      {s.shopName}
                    </option>
                  ))}
                </select>
              )}
              <PWAInstallButton compact tone="dark" />
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        <main className="w-full max-w-[1200px] mx-auto p-4 sm:p-6 lg:px-8 lg:py-8">
          <InvoiceGeneratorView
            key={activeShop?.id ?? 'client-no-shop'}
            shop={activeShop}
            invoices={invoices}
            onSaveToSalesLedger={addInvoice}
            onGoToClients={() => {}}
            clientMode
            clientEmail={user.email ?? ''}
            isOnline={isOnline}
            pendingOfflineCount={pendingOfflineCount}
            syncingOffline={syncingOffline}
            onSyncOfflineNow={syncOfflineInvoicesNow}
          />
        </main>

        <OfflineIndicator />
      </div>
    );
  }

  const showLegacyMigrationBanner =
    !cloudLoading && shops.length === 0 && hasLocalStorageLegacyData();
  const pendingRequestCount = accessRequests.filter(
    (r) => r.status === 'PENDING'
  ).length;

  return (
    <div className="min-h-screen w-full max-w-[1440px] mx-auto overflow-x-clip flex flex-col lg:flex-row bg-[#f3f5f8] text-slate-900 2xl:border-x 2xl:border-slate-200/80">
      <Sidebar
        shops={shops}
        activeShop={activeShop}
        onSelectShop={(id) => setActiveShopId(id)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onQuickAddShop={() => setActiveTab('clients')}
        backup={backup}
        onRestoreBackup={(payload) => void restoreBackupPayload(payload)}
        userEmail={user.email ?? undefined}
        isOnline={isOnline}
        pendingRequestCount={pendingRequestCount}
        onSignOut={() => void signOutUser()}
      />

      <main className="flex-1 min-w-0 w-full p-4 sm:p-6 lg:px-8 lg:py-8 space-y-5">
        {pendingRequestCount > 0 && activeTab !== 'clients' && (
          <div className="no-print k9-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-amber-300 bg-amber-50/90">
            <div className="flex items-center gap-2.5 text-xs text-amber-950">
              <Bell className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong className="font-semibold">
                  {pendingRequestCount} incoming login{' '}
                  {pendingRequestCount === 1 ? 'request' : 'requests'}
                </strong>{' '}
                awaiting your approval to access the Invoice Generator.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('clients')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              Review Requests
            </button>
          </div>
        )}
        {showLegacyMigrationBanner && (
          <div className="no-print k9-surface px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-teal-200 bg-teal-50/50">
            <div className="text-xs text-slate-700">
              <div className="font-semibold text-slate-900">
                Existing Browser Data Found
              </div>
              <p className="mt-0.5 text-slate-600">
                Your cloud database is currently empty. Import your existing local shops and invoices into Firestore so clients can sync live with your dashboard.
              </p>
            </div>
            <button
              type="button"
              disabled={migratingLocal}
              onClick={async () => {
                setMigratingLocal(true);
                const ok = await migrateLocalStorageToCloud();
                setMigrationNotice(
                  ok
                    ? 'Synced local browser shops & invoices to Cloud Firestore.'
                    : 'No local data needed migration.'
                );
                setMigratingLocal(false);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" />
              {migratingLocal ? 'Syncing to Cloud...' : 'Sync Local Data to Cloud'}
            </button>
          </div>
        )}

        {migrationNotice && (
          <div className="no-print text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-4 py-2.5">
            {migrationNotice}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardReturnsView
            shop={activeShop}
            invoices={invoices}
            challans={challans}
            feeRecords={feeRecords}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onUpsertFeeRecord={(shopId, month, patch) =>
              void upsertFeeRecord(shopId, month, patch)
            }
            onGoToEntry={() => setActiveTab('ledger')}
            onGoToClients={() => setActiveTab('clients')}
            onPreviewInvoice={setPreviewInvoice}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerEntryView
            key={activeShop?.id ?? 'no-shop'}
            shop={activeShop}
            invoices={invoices}
            challans={challans}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onAddInvoice={(inv) => void addInvoice(inv)}
            onAddInvoicesBulk={(items) => void addInvoicesBulk(items)}
            onUpdateInvoice={(id, patch) => void updateInvoice(id, patch)}
            onDeleteInvoice={(id) => void deleteInvoice(id)}
            onAddChallansBulk={(items) => void addChallansBulk(items)}
            onDeleteChallan={(id) => void deleteChallan(id)}
            onPreviewInvoice={setPreviewInvoice}
            onGoToClients={() => setActiveTab('clients')}
          />
        )}

        {activeTab === 'invoice-generator' && (
          <InvoiceGeneratorView
            key={`${activeShop?.id ?? 'no-shop'}-${activeShop?.businessMode ?? 'GENERAL'}`}
            shop={activeShop}
            invoices={invoices}
            onSaveToSalesLedger={addInvoice}
            onGoToClients={() => setActiveTab('clients')}
          />
        )}

        {activeTab === 'clients' && (
          <ClientShopsView
            shops={shops}
            invoices={invoices}
            shopGrants={shopGrants}
            accessRequests={accessRequests}
            activeShopId={activeShopId}
            onSelectShop={setActiveShopId}
            onAddShop={(shop) => void addShop(shop)}
            onUpdateShop={(id, patch) => void updateShop(id, patch)}
            onDeleteShop={(id) => void deleteShop(id)}
            onGrantClientAccess={grantClientAccess}
            onToggleClientAccess={toggleClientAccess}
            onRevokeClientAccess={revokeClientAccess}
            onApproveAccessRequest={approveAccessRequest}
            onDismissAccessRequest={dismissAccessRequest}
            onDeleteAccessRequest={deleteAccessRequest}
            onResetDemo={() => void resetDemoData()}
            backup={backup}
            onRestoreBackup={(payload) => void restoreBackupPayload(payload)}
          />
        )}

        {activeTab === 'consultant-billing' && (
          <ConsultantBillingView
            shops={shops}
            invoices={invoices}
            firmSettings={firmSettings}
            feeRecords={feeRecords}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onUpdateFirmSettings={(patch) => void updateFirmSettings(patch)}
            onUpdateShop={(id, patch) => void updateShop(id, patch)}
            onUpsertFeeRecord={(shopId, month, patch) =>
              void upsertFeeRecord(shopId, month, patch)
            }
            onGoToClients={() => setActiveTab('clients')}
          />
        )}
      </main>

      {activeShop && (
        <PrintableInvoiceModal
          shop={activeShop}
          invoice={previewInvoice}
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      <SaveBackupDialogModal backup={backup} />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <FigureRoundingProvider>
      <AppShell />
    </FigureRoundingProvider>
  );
}
