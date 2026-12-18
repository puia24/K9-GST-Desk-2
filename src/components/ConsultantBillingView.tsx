import {
  CheckCircle2,
  Clock,
  FileText,
  QrCode,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { formatINR } from '../data/indianStates';
import { useBackOverlay } from '../hooks/useMobileBackNavigation';
import {
  ClientMonthlyFeeRecord,
  FeePaymentStatus,
  FilingStatus,
  FirmSettings,
  GstInvoice,
  ShopClient,
} from '../types/gst';
import { formatMonthLabel } from '../utils/feeBillExport';
import { generateUpiQrDataUrl, isValidUpiId } from '../utils/upiQr';
import { FeeBillModal } from './FeeBillModal';
import { FigureRoundOffControl } from './FigureRoundOffControl';

interface ConsultantBillingViewProps {
  shops: ShopClient[];
  invoices: GstInvoice[];
  firmSettings: FirmSettings;
  feeRecords: ClientMonthlyFeeRecord[];
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onUpdateFirmSettings: (patch: Partial<FirmSettings>) => void;
  onUpdateShop: (
    id: string,
    patch: Partial<Omit<ShopClient, 'id' | 'createdAt'>>
  ) => void;
  onUpsertFeeRecord: (
    shopId: string,
    month: string,
    patch: Partial<Omit<ClientMonthlyFeeRecord, 'id' | 'shopId' | 'month'>>
  ) => void;
  onGoToClients: () => void;
}

export function ConsultantBillingView({
  shops,
  invoices,
  firmSettings,
  feeRecords,
  selectedMonth,
  onChangeMonth,
  onUpdateFirmSettings,
  onUpdateShop,
  onUpsertFeeRecord,
  onGoToClients,
}: ConsultantBillingViewProps) {
  const [subTab, setSubTab] = useState<'dashboard' | 'settings'>('dashboard');

  // Firm Settings Form State
  const [firmName, setFirmName] = useState(firmSettings.firmName);
  const [firmAddress, setFirmAddress] = useState(firmSettings.address);
  const [firmPhone, setFirmPhone] = useState(firmSettings.phone);
  const [firmUpiId, setFirmUpiId] = useState(firmSettings.upiId);
  const [qrDataUrl, setQrDataUrl] = useState(firmSettings.qrCodeDataUrl);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [qrError, setQrError] = useState('');
  const lastGeneratedUpiRef = useRef<string>(
    firmSettings.qrCodeDataUrl ? firmSettings.upiId.trim() : ''
  );

  // Fee Bill Modal State
  const [billShopId, setBillShopId] = useState<string | null>(null);

  useBackOverlay('fee-bill-modal', Boolean(billShopId), () =>
    setBillShopId(null)
  );

  useEffect(() => {
    const cleanUpi = firmUpiId.trim();
    if (!isValidUpiId(cleanUpi)) return;
    if (cleanUpi === lastGeneratedUpiRef.current && qrDataUrl) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void generateUpiQrDataUrl(cleanUpi, firmName)
        .then((dataUrl) => {
          if (cancelled) return;
          lastGeneratedUpiRef.current = cleanUpi;
          setQrDataUrl(dataUrl);
          setQrError('');
          onUpdateFirmSettings({
            upiId: cleanUpi,
            qrCodeDataUrl: dataUrl,
          });
          setSettingsSavedMsg(
            `Generated UPI QR code for ${cleanUpi}.`
          );
        })
        .catch(() => {
          // ignore live debounce errors; user can save or upload manually
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [firmUpiId, firmName, qrDataUrl, onUpdateFirmSettings]);

  const invoiceCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.date.startsWith(selectedMonth)) {
        map.set(inv.shopId, (map.get(inv.shopId) ?? 0) + 1);
      }
    }
    return map;
  }, [invoices, selectedMonth]);

  const recordMap = useMemo(() => {
    const map = new Map<string, ClientMonthlyFeeRecord>();
    for (const rec of feeRecords) {
      if (rec.month === selectedMonth) {
        map.set(rec.shopId, rec);
      }
    }
    return map;
  }, [feeRecords, selectedMonth]);

  const rows = useMemo(() => {
    return shops.map((shop) => {
      const rec = recordMap.get(shop.id);
      const feeAmount =
        typeof rec?.feeAmount === 'number' ? rec.feeAmount : shop.monthlyFee ?? 1500;
      const gstr1Status: FilingStatus = rec?.gstr1Status ?? 'Pending';
      const gstr3bStatus: FilingStatus = rec?.gstr3bStatus ?? 'Pending';
      const paymentStatus: FeePaymentStatus = rec?.paymentStatus ?? 'Unpaid';
      const monthInvoices = invoiceCountMap.get(shop.id) ?? 0;

      return {
        shop,
        feeAmount,
        gstr1Status,
        gstr3bStatus,
        paymentStatus,
        paidDate: rec?.paidDate,
        monthInvoices,
      };
    });
  }, [shops, recordMap, invoiceCountMap]);

  const totals = useMemo(() => {
    let totalBilling = 0;
    let collected = 0;
    let pending = 0;
    let gstr1Filed = 0;
    let gstr3bFiled = 0;
    let paidCount = 0;

    for (const r of rows) {
      totalBilling += r.feeAmount;
      if (r.paymentStatus === 'Paid') {
        collected += r.feeAmount;
        paidCount += 1;
      } else {
        pending += r.feeAmount;
      }
      if (r.gstr1Status === 'Filed') gstr1Filed += 1;
      if (r.gstr3bStatus === 'Filed') gstr3bFiled += 1;
    }

    return {
      totalBilling,
      collected,
      pending,
      gstr1Filed,
      gstr3bFiled,
      paidCount,
    };
  }, [rows]);

  const handleQrUpload = (e: ChangeEvent<HTMLInputElement>) => {
    setQrError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setQrError('Please upload a PNG, JPG, or WEBP QR code image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        // Resize cleanly to max 520px to keep localStorage lightweight & PDF/PNG sharp
        const maxDim = 520;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL('image/png');
          lastGeneratedUpiRef.current = firmUpiId.trim();
          setQrDataUrl(compressed);
          onUpdateFirmSettings({ qrCodeDataUrl: compressed });
          setSettingsSavedMsg('QR Code uploaded and saved.');
        } else {
          lastGeneratedUpiRef.current = firmUpiId.trim();
          setQrDataUrl(rawUrl);
          onUpdateFirmSettings({ qrCodeDataUrl: rawUrl });
          setSettingsSavedMsg('QR Code uploaded and saved.');
        }
      };
      img.onerror = () => {
        setQrError('Could not read the selected image file.');
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateQrFromUpi = async () => {
    setQrError('');
    const cleanUpi = firmUpiId.trim();
    if (!isValidUpiId(cleanUpi)) {
      setQrError('Please enter a valid UPI ID (e.g. yourname@okicici) to generate QR.');
      return;
    }
    try {
      const generated = await generateUpiQrDataUrl(cleanUpi, firmName);
      lastGeneratedUpiRef.current = cleanUpi;
      setQrDataUrl(generated);
      onUpdateFirmSettings({
        upiId: cleanUpi,
        qrCodeDataUrl: generated,
      });
      setSettingsSavedMsg(`Generated and saved UPI QR code for ${cleanUpi}.`);
    } catch (err: unknown) {
      setQrError(
        err instanceof Error ? err.message : 'Failed to generate UPI QR code.'
      );
    }
  };

  const handleSaveFirmSettings = async (e: FormEvent) => {
    e.preventDefault();
    setQrError('');
    const cleanUpi = firmUpiId.trim();
    const cleanFirmName = firmName.trim() || 'Tax Consultancy Firm';
    let nextQr = qrDataUrl;

    if (isValidUpiId(cleanUpi) && (cleanUpi !== lastGeneratedUpiRef.current || !nextQr)) {
      try {
        nextQr = await generateUpiQrDataUrl(cleanUpi, cleanFirmName);
        lastGeneratedUpiRef.current = cleanUpi;
        setQrDataUrl(nextQr);
      } catch {
        // keep existing qrDataUrl if generation fails
      }
    }

    onUpdateFirmSettings({
      firmName: cleanFirmName,
      address: firmAddress.trim(),
      phone: firmPhone.trim(),
      upiId: cleanUpi,
      qrCodeDataUrl: nextQr,
    });
    setSettingsSavedMsg(
      isValidUpiId(cleanUpi)
        ? `Firm settings & UPI QR code saved for ${cleanUpi}.`
        : 'Firm settings & UPI details saved automatically.'
    );
  };

  const activeBillRow = rows.find((r) => r.shop.id === billShopId) ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Consultant Billing &amp; Fee Tracker
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-900 dark:text-slate-100">{firmSettings.firmName}</span>
            <span aria-hidden="true">·</span>
            <span>
              UPI: <span className="font-mono">{firmSettings.upiId || 'Not set'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {firmSettings.qrCodeDataUrl ? 'QR Ready' : 'No QR Uploaded'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5">
            <label
              htmlFor="fee-month-picker"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              Billing Month
            </label>
            <input
              id="fee-month-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
              className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
            />
          </div>

          <FigureRoundOffControl id="fee-tracker-round-off-select" />

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-700/70 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('dashboard')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'dashboard'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Monthly Fee Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsSavedMsg('');
                setSubTab('settings');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'settings'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              Firm &amp; UPI QR Settings
            </button>
          </div>
        </div>
      </div>

      {subTab === 'settings' ? (
        <form
          onSubmit={(e) => void handleSaveFirmSettings(e)}
          className="k9-surface p-5 sm:p-6 space-y-6 max-w-4xl"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Consultancy Firm Profile &amp; UPI QR Code
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              These details appear on all Service Fee Bills (PDF &amp; WhatsApp Image)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Consultancy / Firm Name *
              </label>
              <input
                type="text"
                value={firmName}
                onChange={(e) => setFirmName(e.target.value)}
                placeholder="e.g. Zoram Tax & Accounting Consultancy"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone / WhatsApp Number
              </label>
              <input
                type="text"
                value={firmPhone}
                onChange={(e) => setFirmPhone(e.target.value)}
                placeholder="+91 98620 ..."
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Office Address
              </label>
              <input
                type="text"
                value={firmAddress}
                onChange={(e) => setFirmAddress(e.target.value)}
                placeholder="e.g. Dawrpui Veng, Aizawl, Mizoram - 796001"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                UPI ID (GPay / PhonePe / Paytm)
              </label>
              <input
                type="text"
                value={firmUpiId}
                onChange={(e) => setFirmUpiId(e.target.value)}
                placeholder="e.g. yourname@okicici"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>

          {/* QR Code Upload Area */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              GPay / PhonePe QR Code Image
            </label>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              {qrDataUrl ? (
                <div className="relative bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5">
                  <img
                    src={qrDataUrl}
                    alt="Uploaded UPI QR Code"
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 object-contain"
                  />
                </div>
              ) : (
                <div className="w-40 h-40 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/60 flex flex-col items-center justify-center text-xs text-slate-500 dark:text-slate-400 p-3 text-center">
                  <QrCode className="w-7 h-7 text-slate-400 mb-1.5" />
                  <span>No QR uploaded</span>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleGenerateQrFromUpi()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Generate QR from UPI ID
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {qrDataUrl ? 'Replace QR Image' : 'Upload QR Image'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleQrUpload}
                      className="hidden"
                    />
                  </label>

                  {qrDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setQrDataUrl('');
                        lastGeneratedUpiRef.current = '';
                        onUpdateFirmSettings({ qrCodeDataUrl: '' });
                        setSettingsSavedMsg('QR Code removed.');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 dark:text-rose-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/80 rounded-md hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove QR
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  Updating your UPI ID automatically generates a scannable GPay/PhonePe/Paytm QR code, or you can upload your own cropped QR screenshot. It embeds directly into every Fee Bill.
                </p>
                {qrError && <p className="text-xs text-red-600 dark:text-rose-400">{qrError}</p>}
              </div>
            </div>
          </div>

          {settingsSavedMsg && (
            <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-md px-3.5 py-2.5">
              {settingsSavedMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSubTab('dashboard')}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
            >
              Back to Fee Dashboard
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 cursor-pointer"
            >
              Save Firm Settings
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* Prompt if QR not uploaded yet */}
          {!firmSettings.qrCodeDataUrl && (
            <div className="k9-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-700 dark:text-slate-300">
                Upload your GPay / PhonePe QR Code in Firm Settings so every Fee Bill is
                ready for instant WhatsApp payment collection.
              </div>
              <button
                type="button"
                onClick={() => setSubTab('settings')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/80 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                Upload QR Code
              </button>
            </div>
          )}

          {/* 4-Column Monthly Earnings Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Monthly Billing ({formatMonthLabel(selectedMonth)})
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
                {formatINR(totals.totalBilling)}
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
                Across {shops.length} active {shops.length === 1 ? 'client' : 'clients'}
              </div>
            </div>

            <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Earnings Collected (Paid)
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
                {formatINR(totals.collected)}
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
                {totals.paidCount} of {shops.length} clients paid
              </div>
            </div>

            <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pending Receivables (Unpaid)
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
                  totals.pending > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatINR(totals.pending)}
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
                {shops.length - totals.paidCount} clients pending payment
              </div>
            </div>

            <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                GST Return Filing Progress
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
                {totals.gstr3bFiled} / {shops.length}
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                GSTR-1: {totals.gstr1Filed}/{shops.length} · GSTR-3B: {totals.gstr3bFiled}/
                {shops.length}
              </div>
            </div>
          </div>

          {/* Client Fee & Filing Status Table */}
          <section className="k9-surface overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Client Fee &amp; Filing Tracker — {formatMonthLabel(selectedMonth)}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Click any filing or payment status to toggle, edit monthly fees inline, or
                  generate a WhatsApp-ready Fee Bill
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">Client Shop</th>
                    <th className="px-4 py-2.5 text-center font-semibold">GSTR-1</th>
                    <th className="px-4 py-2.5 text-center font-semibold">GSTR-3B</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      Monthly Fee (Rs.)
                    </th>
                    <th className="px-4 py-2.5 text-center font-semibold">
                      Payment Status
                    </th>
                    <th className="px-4 py-2.5 text-right font-semibold">Fee Bill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                        <div>No client shops registered yet.</div>
                        <button
                          type="button"
                          onClick={onGoToClients}
                          className="mt-3 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 cursor-pointer"
                        >
                          Add Client Shop
                        </button>
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const nextG1: FilingStatus =
                        row.gstr1Status === 'Filed' ? 'Pending' : 'Filed';
                      const nextG3b: FilingStatus =
                        row.gstr3bStatus === 'Filed' ? 'Pending' : 'Filed';
                      const nextPay: FeePaymentStatus =
                        row.paymentStatus === 'Paid' ? 'Unpaid' : 'Paid';

                      return (
                        <tr key={row.shop.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {row.shop.shopName}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                              {row.shop.ownerName} ·{' '}
                              <span className="font-mono">{row.shop.gstin}</span> ·{' '}
                              {row.shop.registrationType === 'COMPOSITION'
                                ? 'Composition (CMP-08)'
                                : row.shop.registrationType === 'GOVT_TDS'
                                  ? 'Govt Dept (GSTR-7)'
                                  : 'Regular GST'}{' '}
                              · {row.monthInvoices} bills in {formatMonthLabel(selectedMonth)}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onUpsertFeeRecord(row.shop.id, selectedMonth, {
                                  gstr1Status: nextG1,
                                  portalStage:
                                    nextG1 === 'Pending'
                                      ? 'PENDING'
                                      : row.gstr3bStatus === 'Filed'
                                        ? 'GSTR3B_PAID_FILED'
                                        : 'GSTR1_FILED',
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                                row.gstr1Status === 'Filed'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                  : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {row.gstr1Status === 'Filed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              {row.gstr1Status}
                            </button>
                          </td>

                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onUpsertFeeRecord(row.shop.id, selectedMonth, {
                                  gstr3bStatus: nextG3b,
                                  portalStage:
                                    nextG3b === 'Filed'
                                      ? 'GSTR3B_PAID_FILED'
                                      : row.gstr1Status === 'Filed'
                                        ? 'GSTR1_FILED'
                                        : 'PENDING',
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                                row.gstr3bStatus === 'Filed'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                  : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {row.gstr3bStatus === 'Filed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              {row.gstr3bStatus}
                            </button>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <span className="text-slate-400 font-mono">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="100"
                                aria-label={`Monthly fee for ${row.shop.shopName}`}
                                value={row.feeAmount}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  onUpdateShop(row.shop.id, { monthlyFee: val });
                                  onUpsertFeeRecord(row.shop.id, selectedMonth, {
                                    feeAmount: val,
                                  });
                                }}
                                className="w-24 px-2 py-1 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                              />
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onUpsertFeeRecord(row.shop.id, selectedMonth, {
                                  paymentStatus: nextPay,
                                  paidDate:
                                    nextPay === 'Paid'
                                      ? new Date().toISOString().slice(0, 10)
                                      : undefined,
                                })
                              }
                              className={`inline-flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                                row.paymentStatus === 'Paid'
                                  ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/80 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                              }`}
                            >
                              {row.paymentStatus}
                            </button>
                          </td>

                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setBillShopId(row.shop.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Fee Bill (PDF/Img)
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <FeeBillModal
        isOpen={Boolean(activeBillRow)}
        firm={firmSettings}
        shop={activeBillRow?.shop ?? null}
        month={selectedMonth}
        initialAmount={activeBillRow?.feeAmount ?? 1500}
        paymentStatus={activeBillRow?.paymentStatus ?? 'Unpaid'}
        onClose={() => setBillShopId(null)}
        onOpenFirmSettings={() => setSubTab('settings')}
      />
    </div>
  );
}
