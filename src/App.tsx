import { useState } from 'react';
import { ClientShopsView } from './components/ClientShopsView';
import { ConsultantBillingView } from './components/ConsultantBillingView';
import { DashboardReturnsView } from './components/DashboardReturnsView';
import { InvoiceGeneratorView } from './components/InvoiceGeneratorView';
import { LedgerEntryView } from './components/LedgerEntryView';
import { PrintableInvoiceModal } from './components/PrintableInvoiceModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { Sidebar, WorkspaceTab } from './components/Sidebar';
import { useGstStore } from './hooks/useGstStore';
import { useLocalDriveBackup } from './hooks/useLocalDriveBackup';
import { GstInvoice } from './types/gst';

export default function App() {
  const {
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    activeShop,
    activeShopId,
    setActiveShopId,
    selectedMonth,
    setSelectedMonth,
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
    resetDemoData,
    restoreBackupPayload,
  } = useGstStore();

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

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f3f5f8] text-slate-900">
      <Sidebar
        shops={shops}
        activeShop={activeShop}
        onSelectShop={(id) => setActiveShopId(id)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onQuickAddShop={() => setActiveTab('clients')}
        backup={backup}
        onRestoreBackup={restoreBackupPayload}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:px-9 lg:py-8 max-w-[1400px]">
        {activeTab === 'dashboard' && (
          <DashboardReturnsView
            shop={activeShop}
            invoices={invoices}
            challans={challans}
            feeRecords={feeRecords}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            onUpsertFeeRecord={upsertFeeRecord}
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
            onAddInvoice={addInvoice}
            onAddInvoicesBulk={addInvoicesBulk}
            onUpdateInvoice={updateInvoice}
            onDeleteInvoice={deleteInvoice}
            onAddChallansBulk={addChallansBulk}
            onDeleteChallan={deleteChallan}
            onPreviewInvoice={setPreviewInvoice}
            onGoToClients={() => setActiveTab('clients')}
          />
        )}

        {activeTab === 'invoice-generator' && (
          <InvoiceGeneratorView
            key={activeShop?.id ?? 'no-shop'}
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
            activeShopId={activeShopId}
            onSelectShop={setActiveShopId}
            onAddShop={addShop}
            onUpdateShop={updateShop}
            onDeleteShop={deleteShop}
            onResetDemo={resetDemoData}
            backup={backup}
            onRestoreBackup={restoreBackupPayload}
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
            onUpdateFirmSettings={updateFirmSettings}
            onUpdateShop={updateShop}
            onUpsertFeeRecord={upsertFeeRecord}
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

      <OfflineIndicator />
    </div>
  );
}
