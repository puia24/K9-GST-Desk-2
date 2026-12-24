import { AlertCircle, Bell, CloudUpload, Loader2, LogOut, RefreshCw, Truck } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { PendingApprovalScreen, SignInScreen } from './components/AuthGateView';
import { BrandLogo } from './components/BrandLogo';
import { CashMemoTabView } from './components/CashMemoTabView';
import { ClientShopsView } from './components/ClientShopsView';
import { ConsultantBillingView } from './components/ConsultantBillingView';
import { DashboardReturnsView } from './components/DashboardReturnsView';
import { EwayBillTabView } from './components/EwayBillTabView';
import { HomeOverviewView } from './components/HomeOverviewView';
import { InvoiceGeneratorView } from './components/InvoiceGeneratorView';
import { LedgerEntryView } from './components/LedgerEntryView';
import { SaveBackupDialogModal } from './components/LocalBackupCard';
import { PrintableInvoiceModal } from './components/PrintableInvoiceModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { VoucherTabView } from './components/VoucherTabView';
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
import {
  BackNavigationProvider,
  useMobileBackNavigation,
} from './hooks/useMobileBackNavigation';
import { ThemeProvider } from './hooks/useTheme';
import { GstInvoice } from './types/gst';

function AppShell() {
  useFigureRounding();
  const {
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
  } = useAuth();

  const {
    shops,
    invoices,
    pharmacyStock,
    challans,
    firmSettings,
    gstTaxConfig,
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
    clientAuthError,
    retryClientAuthCheck,
    isOnline,
    syncingOffline,
    pendingOfflineCount,
    syncOfflineInvoicesNow,
    hasMoreInvoices,
    loadingMoreInvoices,
    loadMoreInvoices,
    loadAllInvoices,
    addShop,
    updateShop,
    deleteShop,
    addInvoice,
    addInvoicesBulk,
    updateInvoice,
    deleteInvoice,
    upsertPharmacyStockItem,
    deletePharmacyStockItem,
    bulkImportPharmacyStock,
    addChallansBulk,
    deleteChallan,
    updateFirmSettings,
    updateGstTaxConfig,
    applyHsnRateToExistingStock,
    upsertFeeRecord,
    grantClientAccess,
    toggleClientAccess,
    revokeClientAccess,
    submitMyAccessRequest,
    approveAccessRequest,
    dismissAccessRequest,
    deleteAccessRequest,
    clearTestBillData,
    restoreBackupPayload,
    migrateLocalStorageToCloud,
  } = useFirestoreGstStore(user, authReady, isAdmin, {
    resolvedEmail,
    providerEmail,
    tokenEmail,
    tokenEmailVerified,
  });

  const backup = useLocalDriveBackup({
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    pharmacyStock,
    shopGrants,
    gstTaxConfig,
    activeShopId,
    selectedMonth,
  });

  const [previewInvoice, setPreviewInvoice] = useState<GstInvoice | null>(null);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState('');
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const handleScrollTop = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const workspaceReady =
    authReady && Boolean(user) && (isAdmin || shops.length > 0);
  const {
    activeTab,
    invoiceSubTab,
    navigateToTab,
    navigateInvoiceSubTab,
    exitPromptVisible,
    backContextValue,
  } = useMobileBackNavigation({
    enabled: workspaceReady,
    rootTab: isAdmin ? 'home' : 'invoice-generator',
    onScrollTop: handleScrollTop,
  });

  const exitPromptToast = exitPromptVisible ? (
    <div
      role="status"
      aria-live="polite"
      className="no-print pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] px-4 py-2.5 rounded-xl bg-slate-900/95 dark:bg-slate-800/95 text-white border border-slate-700 shadow-xl text-xs font-medium text-center"
    >
      App chhuah duh chuan Back hmet nawn rawh · Press back again to exit
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="k9-surface px-6 py-5 text-sm font-medium text-slate-700 dark:text-slate-200">
          Loading K9 Tax Care...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        authError={authError}
        unauthorizedDomain={unauthorizedDomain}
        popupBlocked={popupBlocked}
        signingIn={signingIn}
        onSignIn={() => void signInWithGoogle()}
        onRedirectSignIn={() => void signInWithGoogleRedirect()}
      />
    );
  }

  // Client Mode (any verified signed-in user who is NOT Consultant Admin)
  if (!isAdmin) {
    if (shops.length === 0 && !clientGrantsLoaded && isOnline) {
      return (
        <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="k9-surface max-w-sm w-full px-6 py-6 text-center space-y-4">
            <div className="flex items-center justify-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-100">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600 shrink-0" />
              <span>Checking your Invoice Generator authorization...</span>
            </div>
            {resolvedEmail && (
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                {resolvedEmail}
              </div>
            )}
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out / Switch Account
            </button>
          </div>
        </div>
      );
    }

    if (shops.length === 0 && clientAuthError) {
      return (
        <div className="min-h-screen bg-[#f4f6fa] dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="k9-surface max-w-md w-full px-6 py-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Authorization Check Interrupted
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {clientAuthError}
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all pt-1">
                  {resolvedEmail
                    ? `Signed in as: ${resolvedEmail}`
                    : `Signed in account ID: ${user.uid.slice(0, 10)}... (no email returned)`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  void refreshAuthSession().then(() => retryClientAuthCheck());
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-md hover:bg-teal-700 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Check
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out / Switch Account
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (shops.length === 0) {
      return (
        <PendingApprovalScreen
          userEmail={resolvedEmail || 'Unknown account'}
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
      <BackNavigationProvider value={backContextValue}>
        <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f4f6fa] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
          <header className="no-print bg-slate-900 dark:bg-[#071224] text-white border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-3">
            <div className="w-full max-w-[1480px] mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo size="sm" />
                <div className="min-w-0">
                  <div className="font-display text-base font-bold tracking-tight truncate">
                    K9 Tax Care · Client Invoice Generator
                  </div>
                  <div className="text-[11px] text-teal-300 font-mono truncate">
                    Billing · Returns · Tax Care · {resolvedEmail}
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
                <ThemeSwitcher compact tone="dark" />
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

          <main className="w-full max-w-[1480px] mx-auto p-4 sm:p-6 lg:px-8 lg:py-7">
            <InvoiceGeneratorView
              key={`${activeShop?.id ?? 'client-no-shop'}-${activeShop?.businessMode ?? 'GENERAL'}`}
              shop={activeShop}
              invoices={invoices}
              pharmacyStock={pharmacyStock}
              gstTaxConfig={gstTaxConfig}
              activeSubTab={invoiceSubTab}
              onSubTabChange={navigateInvoiceSubTab}
              onSaveToSalesLedger={addInvoice}
              onUpdateInvoice={updateInvoice}
              onDeleteInvoice={deleteInvoice}
              currentUserUid={user.uid}
              onUpsertPharmacyStock={upsertPharmacyStockItem}
              onDeletePharmacyStock={deletePharmacyStockItem}
              onBulkImportPharmacyStock={bulkImportPharmacyStock}
              onGoToClients={() => {}}
              clientMode
              clientEmail={resolvedEmail}
              isOnline={isOnline}
              pendingOfflineCount={pendingOfflineCount}
              syncingOffline={syncingOffline}
              onSyncOfflineNow={syncOfflineInvoicesNow}
            />
          </main>

          <OfflineIndicator />
          {exitPromptToast}
        </div>
      </BackNavigationProvider>
    );
  }

  const showLegacyMigrationBanner =
    !cloudLoading && shops.length === 0 && hasLocalStorageLegacyData();
  const pendingRequestCount = accessRequests.filter(
    (r) => r.status === 'PENDING'
  ).length;

  return (
    <BackNavigationProvider value={backContextValue}>
    <div className="min-h-screen lg:h-screen lg:overflow-hidden print:h-auto print:overflow-visible w-full overflow-x-clip flex flex-col lg:flex-row bg-[#f4f6fa] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        shops={shops}
        activeShop={activeShop}
        onSelectShop={(id) => setActiveShopId(id)}
        activeTab={activeTab}
        onSelectTab={navigateToTab}
        onQuickAddShop={() => navigateToTab('clients')}
        pendingRequestCount={pendingRequestCount}
      />

      <main
        ref={mainScrollRef}
        className="flex-1 min-w-0 w-full lg:h-screen lg:overflow-y-auto lg:overscroll-contain print:h-auto print:overflow-visible p-4 sm:p-6 lg:px-8 lg:py-7"
      >
        <div className="w-full max-w-[1520px] mx-auto space-y-5">
        {pendingRequestCount > 0 && activeTab !== 'clients' && (
          <div className="no-print k9-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-amber-300 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/35">
            <div className="flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-200">
              <Bell className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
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
              onClick={() => navigateToTab('clients')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              Review Requests
            </button>
          </div>
        )}
        {showLegacyMigrationBanner && (
          <div className="no-print k9-surface px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/35">
            <div className="text-xs text-slate-700 dark:text-slate-300">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Existing Browser Data Found
              </div>
              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-md hover:bg-teal-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" />
              {migratingLocal ? 'Syncing to Cloud...' : 'Sync Local Data to Cloud'}
            </button>
          </div>
        )}

        {migrationNotice && (
          <div className="no-print text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-4 py-2.5">
            {migrationNotice}
          </div>
        )}

        {activeTab === 'home' && (
          <HomeOverviewView
            shops={shops}
            invoices={invoices}
            feeRecords={feeRecords}
            firmSettings={firmSettings}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onNavigateTab={navigateToTab}
            pendingRequestCount={pendingRequestCount}
          />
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
            onUpdateInvoice={(id, patch) => void updateInvoice(id, patch)}
            onGoToEntry={() => navigateToTab('ledger')}
            onGoToClients={() => navigateToTab('clients')}
            onPreviewInvoice={setPreviewInvoice}
            hasMoreInvoices={hasMoreInvoices}
            loadingMoreInvoices={loadingMoreInvoices}
            onLoadMoreInvoices={() => loadMoreInvoices(1)}
            onLoadAllInvoices={loadAllInvoices}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerEntryView
            key={activeShop?.id ?? 'no-shop'}
            shop={activeShop}
            invoices={invoices}
            challans={challans}
            gstTaxConfig={gstTaxConfig}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onAddInvoice={(inv) => void addInvoice(inv)}
            onAddInvoicesBulk={(items) => void addInvoicesBulk(items)}
            onUpdateInvoice={(id, patch) => void updateInvoice(id, patch)}
            onDeleteInvoice={(id) => void deleteInvoice(id)}
            onAddChallansBulk={(items) => void addChallansBulk(items)}
            onDeleteChallan={(id) => void deleteChallan(id)}
            onClearShopBills={(shopId) =>
              clearTestBillData({
                shopId,
                includeInvoices: true,
                includeChallans: true,
              })
            }
            onPreviewInvoice={setPreviewInvoice}
            onGoToClients={() => navigateToTab('clients')}
            hasMoreInvoices={hasMoreInvoices}
            loadingMoreInvoices={loadingMoreInvoices}
            onLoadMoreInvoices={() => loadMoreInvoices(1)}
            onLoadAllInvoices={loadAllInvoices}
          />
        )}

        {activeTab === 'invoice-generator' && (
          <InvoiceGeneratorView
            key={`${activeShop?.id ?? 'no-shop'}-${activeShop?.businessMode ?? 'GENERAL'}`}
            shop={activeShop}
            invoices={invoices}
            pharmacyStock={pharmacyStock}
            gstTaxConfig={gstTaxConfig}
            activeSubTab={invoiceSubTab}
            onSubTabChange={navigateInvoiceSubTab}
            onSaveToSalesLedger={addInvoice}
            onUpdateInvoice={updateInvoice}
            onDeleteInvoice={deleteInvoice}
            currentUserUid={user.uid}
            onUpdateShop={(id, patch) => void updateShop(id, patch)}
            onUpsertPharmacyStock={upsertPharmacyStockItem}
            onDeletePharmacyStock={deletePharmacyStockItem}
            onBulkImportPharmacyStock={bulkImportPharmacyStock}
            onGoToClients={() => navigateToTab('clients')}
          />
        )}

        {activeTab === 'eway-bill' &&
          (activeShop ? (
            <EwayBillTabView
              key={activeShop.id}
              shop={activeShop}
              invoices={invoices.filter((inv) => inv.shopId === activeShop.id)}
            />
          ) : (
            <div className="k9-surface p-10 text-center max-w-xl mx-auto mt-6">
              <Truck className="w-8 h-8 mx-auto text-teal-700 dark:text-teal-400" />
              <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">
                No Client Shop Selected
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
                Select or create a client shop first to prepare E-Way Bill JSON files from its saved Sales and Purchase invoices.
              </p>
              <button
                type="button"
                onClick={() => navigateToTab('clients')}
                className="mt-5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 cursor-pointer"
              >
                Manage Client Shops
              </button>
            </div>
          ))}

        {activeTab === 'cash-memo' && <CashMemoTabView />}

        {activeTab === 'voucher' && <VoucherTabView />}

        {activeTab === 'clients' && (
          <ClientShopsView
            shops={shops}
            invoices={invoices}
            challans={challans}
            feeRecords={feeRecords}
            pharmacyStock={pharmacyStock}
            gstTaxConfig={gstTaxConfig}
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
            onClearTestBillData={clearTestBillData}
            onUpdateGstTaxConfig={updateGstTaxConfig}
            onApplyHsnRateToExistingStock={applyHsnRateToExistingStock}
            backup={backup}
            onRestoreBackup={(payload) => restoreBackupPayload(payload)}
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
            onGoToClients={() => navigateToTab('clients')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            shopCount={shops.length}
            isOnline={isOnline}
            userEmail={resolvedEmail || undefined}
            backup={backup}
            onRestoreBackup={(payload) => void restoreBackupPayload(payload)}
            onSignOut={() => void signOutUser()}
          />
        )}
        </div>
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
      {exitPromptToast}
    </div>
    </BackNavigationProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <FigureRoundingProvider>
        <AppShell />
      </FigureRoundingProvider>
    </ThemeProvider>
  );
}
