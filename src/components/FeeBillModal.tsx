import { Download, Image as ImageIcon, Printer, QrCode, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { amountToIndianWords, formatINR } from '../data/indianStates';
import { FeePaymentStatus, FirmSettings, ShopClient } from '../types/gst';
import {
  exportFeeBillImage,
  exportFeeBillPdf,
  FeeBillPayload,
  formatMonthLabel,
} from '../utils/feeBillExport';

interface FeeBillModalProps {
  isOpen: boolean;
  firm: FirmSettings;
  shop: ShopClient | null;
  month: string;
  initialAmount: number;
  paymentStatus: FeePaymentStatus;
  onClose: () => void;
  onOpenFirmSettings: () => void;
}

export function FeeBillModal({
  isOpen,
  firm,
  shop,
  month,
  initialAmount,
  paymentStatus,
  onClose,
  onOpenFirmSettings,
}: FeeBillModalProps) {
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [amountStr, setAmountStr] = useState('1500');
  const [exportingImage, setExportingImage] = useState(false);

  useEffect(() => {
    if (!isOpen || !shop) return;
    const monthCode = month.replace('-', '');
    const shopSuffix = shop.shopName
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase();
    setBillNo(`FEE/${monthCode}/${shopSuffix || '01'}`);
    setBillDate(new Date().toISOString().slice(0, 10));
    setServiceDescription(
      `GST Return Filing & Accounting Services for ${formatMonthLabel(month)}`
    );
    setAmountStr(String(initialAmount));
  }, [isOpen, shop, month, initialAmount]);

  if (!isOpen || !shop) return null;

  const amount = Math.max(0, Number(amountStr) || 0);
  const billPayload: FeeBillPayload = {
    billNo: billNo.trim() || 'FEE-001',
    billDate: billDate || new Date().toISOString().slice(0, 10),
    month,
    serviceDescription:
      serviceDescription.trim() ||
      `GST Return Filing & Accounting Services for ${formatMonthLabel(month)}`,
    amount,
    paymentStatus,
  };

  const handleDownloadImage = async () => {
    setExportingImage(true);
    try {
      await exportFeeBillImage(firm, shop, billPayload);
    } finally {
      setExportingImage(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-start justify-center overflow-y-auto p-4 sm:p-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-full max-w-3xl overflow-hidden my-auto">
        {/* Modal Top Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Service Fee Bill · {shop.shopName}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingImage}
              onClick={handleDownloadImage}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-600 rounded-md hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {exportingImage ? 'Rendering...' : 'Download Image (WhatsApp)'}
            </button>

            <button
              type="button"
              onClick={() => exportFeeBillPdf(firm, shop, billPayload)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close fee bill preview"
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Customization Bar */}
        <div className="no-print px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Bill No
            </label>
            <input
              type="text"
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Service Description
            </label>
            <input
              type="text"
              value={serviceDescription}
              onChange={(e) => setServiceDescription(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Amount (Rs.)
            </label>
            <input
              type="number"
              min="0"
              step="50"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
        </div>

        {/* Printable Service Fee Bill Preview */}
        <div className="p-4 sm:p-6 bg-slate-100/70 dark:bg-slate-950/70">
          <div className="print-only-container bg-white text-slate-900 border border-slate-300 max-w-[640px] mx-auto overflow-hidden">
            {/* Firm Header */}
            <div className="bg-slate-900 text-white px-6 py-5">
              <h2 className="text-lg font-bold tracking-tight">
                {firm.firmName || 'Tax Consultancy Firm'}
              </h2>
              <div className="mt-1 text-xs text-slate-300 flex flex-wrap gap-x-2">
                {firm.address && <span>{firm.address}</span>}
                {firm.address && firm.phone && <span aria-hidden="true">·</span>}
                {firm.phone && <span className="font-mono">Ph: {firm.phone}</span>}
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Bill Header & Meta */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="text-base font-bold text-slate-900">
                    SERVICE FEE BILL
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Professional Consultancy Statement (Without GST)
                  </div>
                </div>
                <div className="text-right text-xs space-y-0.5">
                  <div className="font-mono font-semibold text-slate-900">
                    Bill No: {billPayload.billNo}
                  </div>
                  <div className="font-mono text-slate-600">
                    Date: {billPayload.billDate}
                  </div>
                </div>
              </div>

              {/* Client Details & Status */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Billed To Client Shop
                  </div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {shop.shopName}
                  </div>
                  <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                    <div>
                      Owner: {shop.ownerName} · GSTIN:{' '}
                      <span className="font-mono">{shop.gstin}</span>
                    </div>
                    {shop.phone && <div className="font-mono">Ph: {shop.phone}</div>}
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500">Payment Status</div>
                  <div
                    className={`mt-0.5 text-sm font-bold ${
                      paymentStatus === 'Paid' ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {paymentStatus === 'Paid' ? 'PAID' : 'PAYMENT DUE'}
                  </div>
                </div>
              </div>

              {/* Fee Particulars Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-md overflow-hidden">
                <div className="grid grid-cols-12 px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  <div className="col-span-8">Service Description</div>
                  <div className="col-span-4 text-right">Amount Payable</div>
                </div>
                <div className="grid grid-cols-12 px-4 py-4 items-center gap-2">
                  <div className="col-span-8 text-sm font-medium text-slate-900">
                    {billPayload.serviceDescription}
                  </div>
                  <div className="col-span-4 text-right font-mono tabular-nums text-lg font-bold text-teal-800">
                    {formatINR(billPayload.amount)}
                  </div>
                </div>
                <div className="px-4 py-2.5 border-t border-slate-200 text-xs text-slate-600">
                  <span className="font-medium text-slate-700">In Words: </span>
                  {amountToIndianWords(billPayload.amount)}
                </div>
              </div>

              {/* Payment & QR Code Section */}
              <div className="border border-slate-200 rounded-md p-4 flex flex-col sm:flex-row items-center justify-between gap-5">
                <div className="space-y-1.5 text-xs text-slate-600 flex-1">
                  <div className="text-sm font-semibold text-slate-900">
                    Pay via GPay / PhonePe / UPI
                  </div>
                  <div>
                    UPI ID:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {firm.upiId || 'Not configured'}
                    </span>
                  </div>
                  <div>Payee: {firm.firmName}</div>
                  {firm.phone && <div>Support: {firm.phone}</div>}
                  <div className="pt-2 text-slate-500">
                    Scan the QR code to pay and share the screenshot on WhatsApp.
                  </div>
                </div>

                {firm.qrCodeDataUrl ? (
                  <div className="shrink-0 bg-white border border-slate-200 rounded-md p-2">
                    <img
                      src={firm.qrCodeDataUrl}
                      alt="UPI Payment QR Code"
                      referrerPolicy="no-referrer"
                      className="w-36 h-36 object-contain"
                    />
                  </div>
                ) : (
                  <div className="shrink-0 w-36 h-36 border border-dashed border-slate-300 rounded-md flex flex-col items-center justify-center text-center p-3 text-xs text-slate-500 bg-slate-50">
                    <QrCode className="w-6 h-6 text-slate-400 mb-1.5" />
                    <span>No QR Uploaded</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenFirmSettings();
                      }}
                      className="no-print mt-1 text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                    >
                      Upload in Settings
                    </button>
                  </div>
                )}
              </div>

              <div className="text-center text-xs text-slate-500 pt-1">
                Thank you for your continued business.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
