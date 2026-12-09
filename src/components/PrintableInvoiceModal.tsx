import { Download, Printer, X } from 'lucide-react';
import { useState } from 'react';
import { GstInvoice, ShopClient } from '../types/gst';
import { exportTaxInvoicePdf } from '../utils/exports';
import { TaxInvoiceSheet } from './TaxInvoiceSheet';

interface PrintableInvoiceModalProps {
  shop: ShopClient;
  invoice: GstInvoice | null;
  onClose: () => void;
}

export function PrintableInvoiceModal({
  shop,
  invoice,
  onClose,
}: PrintableInvoiceModalProps) {
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');

  if (!invoice) return null;

  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && invoice.category !== 'PURCHASE_B2B';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-start justify-center overflow-y-auto p-4 sm:p-6">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl overflow-hidden my-auto">
        <div className="no-print flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="text-sm font-semibold text-slate-900">
            {isCompositionSupply ? 'Bill of Supply Preview' : 'Tax Invoice Preview'} ·{' '}
            <span className="font-mono">{invoice.invoiceNo}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-md border border-slate-300 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                  paperSize === 'A4'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('A5')}
                className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                  paperSize === 'A5'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A5
              </button>
            </div>
            <button
              type="button"
              onClick={() => exportTaxInvoicePdf(shop, invoice, paperSize)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF ({paperSize})
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print {paperSize}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 bg-slate-100/70">
          <TaxInvoiceSheet shop={shop} invoice={invoice} paperSize={paperSize} />
        </div>
      </div>
    </div>
  );
}
