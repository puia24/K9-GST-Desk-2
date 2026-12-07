import { amountToIndianWords, formatINR, formatNumberIN } from '../data/indianStates';
import { GstInvoice, InvoiceLineItem, ShopClient } from '../types/gst';
import { getInvoiceRateBuckets, getInvoiceTaxSlabs } from '../utils/gstCalculations';

interface TaxInvoiceSheetProps {
  shop: ShopClient;
  invoice: GstInvoice;
}

export function TaxInvoiceSheet({ shop, invoice }: TaxInvoiceSheetProps) {
  const rateBuckets = getInvoiceRateBuckets(invoice);
  const items: InvoiceLineItem[] =
    invoice.lineItems && invoice.lineItems.length > 0
      ? invoice.lineItems
      : getInvoiceTaxSlabs(invoice).map((slab, idx) => ({
          id: slab.id || `slab-${idx}`,
          description:
            slab.description ||
            invoice.description ||
            `Goods / Services (${slab.gstRate}% GST)`,
          hsnSac: slab.hsnCode || invoice.hsnCode || '9997',
          quantity: 1,
          unit: 'Lot',
          ratePerUnit: slab.taxableValue,
          taxableValue: slab.taxableValue,
          gstRate: slab.gstRate,
        }));

  const isPurchase = invoice.category === 'PURCHASE_B2B';
  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && !isPurchase;

  const totalBillValue = isCompositionSupply
    ? invoice.taxableValue
    : invoice.totalAmount;

  return (
    <div className="print-only-container bg-white border border-slate-300 text-slate-900 p-4 sm:p-8 w-full max-w-[820px] mx-auto">
      {/* Mandatory Composition Legal Declaration */}
      {isCompositionSupply && (
        <div className="mb-4 px-3 py-2 bg-slate-100 border border-slate-300 text-center text-xs font-semibold text-slate-800">
          Composition Taxable Person, not eligible to collect tax on supplies
        </div>
      )}

      {/* Top Invoice Title */}
      <div className="flex items-center justify-between border-b border-slate-900 pb-3 mb-4">
        <div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            {isPurchase
              ? 'Inward Purchase Voucher (B2B)'
              : isCompositionSupply
                ? 'Original for Recipient · Section 10 Composition'
                : 'Original for Recipient'}
          </p>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isPurchase
              ? 'PURCHASE TAX RECORD'
              : isCompositionSupply
                ? 'BILL OF SUPPLY'
                : 'TAX INVOICE'}
          </h2>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500">
            {isCompositionSupply ? 'Bill Number' : 'Invoice Number'}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {invoice.invoiceNo}
          </div>
        </div>
      </div>

      {/* Supplier & Receiver Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-slate-200 pb-5 mb-5">
        <div>
          <div className="text-xs font-semibold text-slate-500 mb-1">
            {isPurchase ? 'Recipient (Client Shop)' : 'Supplier Details'}
          </div>
          <div className="text-base font-bold text-slate-900">{shop.shopName}</div>
          <div className="text-xs text-slate-600 mt-1 leading-relaxed">
            {shop.address || `${shop.stateName} (Code ${shop.stateCode})`}
          </div>
          <div className="mt-2 text-xs text-slate-700 space-y-0.5">
            <div>
              GSTIN:{' '}
              <span className="font-mono font-semibold text-slate-900">{shop.gstin}</span>
            </div>
            <div>
              State: {shop.stateName} (Code{' '}
              <span className="font-mono font-medium">{shop.stateCode}</span>)
              {shop.phone ? ` · Ph: ${shop.phone}` : ''}
            </div>
          </div>
        </div>

        <div className="sm:border-l sm:border-slate-200 sm:pl-6">
          <div className="text-xs font-semibold text-slate-500 mb-1">
            {isPurchase ? 'Supplier (Vendor)' : 'Bill To / Receiver'}
          </div>
          <div className="text-base font-bold text-slate-900">
            {invoice.partyName || 'Walk-in / Cash Customer'}
          </div>
          <div className="mt-2 text-xs text-slate-700 space-y-1">
            {!isCompositionSupply && (
              <div>
                Party GSTIN:{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {invoice.partyGstin || 'Unregistered (B2C)'}
                </span>
              </div>
            )}
            <div>
              Place of Supply: {invoice.partyStateName} (Code{' '}
              <span className="font-mono font-medium">{invoice.partyStateCode}</span>)
            </div>
            <div>
              {isCompositionSupply ? 'Bill Date: ' : 'Invoice Date: '}
              <span className="font-mono font-medium">{invoice.date}</span>
            </div>
            {!isCompositionSupply && (
              <div>
                Tax Regime:{' '}
                <span className="font-medium">
                  {invoice.isInterState
                    ? 'Inter-State Supply (IGST)'
                    : 'Intra-State Supply (CGST + SGST)'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="overflow-x-auto mb-5">
        <table className="w-full border-collapse border border-slate-300 text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800">
              <th className="border border-slate-300 px-2.5 py-2 text-center w-10">#</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">
                Description of Goods / Services
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-center w-20">
                HSN / SAC
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-right w-20">
                Qty
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-right w-24">
                MRP (₹)
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-right w-28">
                Amount (₹)
              </th>
              {!isCompositionSupply && (
                <th className="border border-slate-300 px-2.5 py-2 text-center w-16">
                  GST %
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const displayMrp =
                item.mrp !== undefined && item.mrp > 0
                  ? item.mrp
                  : isCompositionSupply || item.gstRate <= 0
                    ? item.ratePerUnit
                    : Math.round(item.ratePerUnit * (1 + item.gstRate / 100) * 100) / 100;
              const lineAmount = isCompositionSupply
                ? item.taxableValue
                : Math.round(item.quantity * displayMrp * 100) / 100;

              return (
                <tr key={item.id}>
                  <td className="border border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-slate-900 font-medium">
                    {item.description}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                    {item.hsnSac || '—'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                    {item.quantity} {item.unit}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatNumberIN(displayMrp)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatNumberIN(lineAmount)}
                  </td>
                  {!isCompositionSupply && (
                    <td className="border border-slate-300 px-2.5 py-2 text-center font-mono tabular-nums">
                      {item.gstRate}%
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tax Summary & Amount in Words */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
        <div className="sm:col-span-7 space-y-3">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              {isCompositionSupply
                ? 'Total Bill Value (in Words)'
                : 'Total Invoice Value (in Words)'}
            </div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5 leading-relaxed">
              {amountToIndianWords(totalBillValue)}
            </div>
          </div>

          {invoice.notes ? (
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Terms &amp; Remarks
              </div>
              <div className="text-xs text-slate-600 mt-0.5 whitespace-pre-line">
                {invoice.notes}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 leading-relaxed">
              Certified that the particulars given above are true and correct and the amount
              indicated represents the price actually charged.
            </div>
          )}
        </div>

        <div className="sm:col-span-5">
          <table className="w-full border-collapse border border-slate-300 text-xs">
            <tbody>
              {!isCompositionSupply && (
                <>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-600">
                      Taxable Value
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums font-medium">
                      {formatINR(invoice.taxableValue)}
                    </td>
                  </tr>
                  {invoice.isInterState ? (
                    rateBuckets.map((bucket) => (
                      <tr key={`igst-${bucket.gstRate}`}>
                        <td className="border border-slate-300 px-3 py-1.5 text-slate-600">
                          IGST ({bucket.gstRate}%)
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">
                          {formatINR(bucket.igst)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    rateBuckets.map((bucket) => (
                      <tr key={`cgst-sgst-${bucket.gstRate}`}>
                        <td className="border border-slate-300 px-3 py-1.5 text-slate-600">
                          CGST ({bucket.gstRate / 2}%) + SGST ({bucket.gstRate / 2}%)
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">
                          {formatINR(bucket.cgst)} + {formatINR(bucket.sgst)}
                        </td>
                      </tr>
                    ))
                  )}
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-600">
                      Total Tax
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums font-medium">
                      {formatINR(invoice.totalTax)}
                    </td>
                  </tr>
                </>
              )}
              <tr className="bg-slate-100">
                <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                  {isCompositionSupply ? 'Total Bill Value' : 'Grand Total'}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900 text-sm">
                  {formatINR(totalBillValue)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Signatory Footer */}
      <div className="mt-10 pt-4 border-t border-slate-200 flex items-end justify-between text-xs text-slate-600">
        <div>Subject to {shop.stateName} Jurisdiction</div>
        <div className="text-right">
          <div className="font-semibold text-slate-900 mb-8">For {shop.shopName}</div>
          <div className="border-t border-slate-400 pt-1 px-4">Authorized Signatory</div>
        </div>
      </div>
    </div>
  );
}
