import {
  amountToGrandTotalWords,
  formatExactINR,
  formatGrandTotalINR,
  formatINR,
  formatNumberIN,
  getFigureRoundRuleLabel,
  getGrandTotalRoundOff,
} from '../data/indianStates';
import { resolveSupplierDetails } from '../data/supplierConfig';
import { useFigureRounding } from '../hooks/useFigureRounding';
import { GstInvoice, InvoiceLineItem, ShopClient } from '../types/gst';
import {
  calculateTaxSplitByRegime,
  getInvoiceDocumentType,
  getInvoiceRateBuckets,
  getInvoiceTaxSlabs,
  round2,
} from '../utils/gstCalculations';
import { formatExpiryDisplay } from '../utils/pharmacyUtils';

interface TaxInvoiceSheetProps {
  shop: ShopClient;
  invoice: GstInvoice;
  paperSize?: 'A4' | 'A5';
}

export function TaxInvoiceSheet({
  shop,
  invoice,
  paperSize = 'A4',
}: TaxInvoiceSheetProps) {
  const { roundMode } = useFigureRounding();
  const supplier = resolveSupplierDetails(shop);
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
  const docType = getInvoiceDocumentType(invoice);
  const isNote = docType !== 'INVOICE';
  const isRcm = Boolean(invoice.isReverseCharge);
  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && !isPurchase;
  const isArmsInvoice =
    shop.businessMode === 'ARMS_DEALER' ||
    Boolean(shop.armsLicenseNumber) ||
    Boolean(invoice.armsBuyerDetails) ||
    items.some((i) => Boolean(i.boreCaliber || i.weaponSerialNo));
  const isPharmacyInvoice =
    !isArmsInvoice &&
    (shop.businessMode === 'PHARMACY' ||
      Boolean(shop.drugLicenseNumber) ||
      items.some((i) => Boolean(i.batchNo || i.expiryDate)));

  const armsBuyer = invoice.armsBuyerDetails;
  const hasArmsBuyerCompliance = Boolean(
    armsBuyer &&
      (armsBuyer.armsLicenseNo ||
        armsBuyer.uin ||
        armsBuyer.licenseValidUpto ||
        armsBuyer.idProofType ||
        armsBuyer.idProofNumber ||
        armsBuyer.nocPermitNo)
  );

  const totalBillValue = isCompositionSupply
    ? invoice.taxableValue
    : invoice.totalAmount;
  const { roundOffDiff } = getGrandTotalRoundOff(totalBillValue, roundMode);
  const isRoundedGrandTotal = roundMode !== 'exact';
  const roundRuleLabel = getFigureRoundRuleLabel(roundMode);

  const isA5 = paperSize === 'A5';

  return (
    <div
      className={`print-only-container bg-white border border-slate-300 text-slate-900 mx-auto w-full ${
        isA5
          ? 'print-paper-a5 max-w-[580px] p-3.5 sm:p-5 text-[11px]'
          : 'max-w-[940px] p-5 sm:p-8'
      }`}
    >
      {/* Mandatory Composition Legal Declaration */}
      {isCompositionSupply && (
        <div className="mb-3 px-3 py-2 bg-slate-100 border border-slate-300 text-center text-xs font-semibold text-slate-800">
          Composition Taxable Person, not eligible to collect tax on supplies
        </div>
      )}

      {/* Top Invoice Title */}
      <div className="flex items-center justify-between border-b border-slate-900 pb-2.5 mb-3.5">
        <div>
          <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
            {isNote
              ? isPurchase
                ? `Inward Purchase ${docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'} (B2B)`
                : `Original for Recipient · ${docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'} (Sec 34)`
              : isPurchase
                ? 'Inward Purchase Voucher (B2B)'
                : isCompositionSupply
                  ? 'Original for Recipient · Section 10 Composition'
                  : isArmsInvoice
                    ? 'Original for Recipient · Arms Rules, 2016 Compliant'
                    : isPharmacyInvoice
                      ? 'Original for Recipient · Pharmacy Tax Invoice'
                      : 'Original for Recipient'}
          </p>
          <h2
            className={`font-bold tracking-tight text-slate-900 ${
              isA5 ? 'text-lg' : 'text-xl'
            }`}
          >
            {docType === 'CREDIT_NOTE'
              ? isPurchase
                ? 'PURCHASE CREDIT NOTE'
                : 'CREDIT NOTE'
              : docType === 'DEBIT_NOTE'
                ? isPurchase
                  ? 'PURCHASE DEBIT NOTE'
                  : 'DEBIT NOTE'
                : isPurchase
                  ? 'PURCHASE TAX RECORD'
                  : isCompositionSupply
                    ? 'BILL OF SUPPLY'
                    : 'TAX INVOICE'}
          </h2>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-slate-500">
            {isNote ? 'Note Number' : isCompositionSupply ? 'Bill Number' : 'Invoice Number'}
          </div>
          <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {invoice.invoiceNo}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            Date: <span className="font-mono font-medium">{invoice.date}</span>
          </div>
          {isNote && (invoice.originalInvoiceNo || invoice.originalInvoiceDate) && (
            <div className="text-[11px] text-slate-700 mt-0.5">
              Orig. Inv:{' '}
              <span className="font-mono font-semibold">
                {invoice.originalInvoiceNo || '—'}
              </span>
              {invoice.originalInvoiceDate ? ` (${invoice.originalInvoiceDate})` : ''}
            </div>
          )}
        </div>
      </div>

      {/* Supplier & Receiver Grid */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 border-b border-slate-200 ${
          isA5 ? 'gap-3 pb-3 mb-3' : 'gap-5 pb-4 mb-4'
        }`}
      >
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
            {isPurchase ? 'Recipient (Client Shop)' : 'Supplier / Dealer Details'}
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900">
            {supplier.shopName}
          </div>
          <div className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            {supplier.address}
          </div>
          <div className="mt-2 text-xs text-slate-700 space-y-1">
            <div>
              GSTIN:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {supplier.gstin}
              </span>
            </div>
            <div>
              State: {supplier.stateName} (Code{' '}
              <span className="font-mono font-medium">{supplier.stateCode}</span>)
              {supplier.phone ? ` · Ph: ${supplier.phone}` : ''}
            </div>
            {(shop.armsLicenseNumber ||
              shop.ndalAlisDealerId ||
              shop.drugLicenseNumber) && (
              <div className="mt-1.5 pt-1.5 border-t border-slate-200 space-y-0.5">
                {shop.drugLicenseNumber && (
                  <div className="text-slate-900 font-semibold">
                    Drug License No.:{' '}
                    <span className="font-mono font-bold">
                      {shop.drugLicenseNumber}
                    </span>
                  </div>
                )}
                {shop.armsLicenseNumber && (
                  <div className="text-slate-900 font-semibold">
                    Arms Dealership Lic. No.:{' '}
                    <span className="font-mono font-bold">
                      {shop.armsLicenseNumber}
                    </span>
                  </div>
                )}
                {shop.ndalAlisDealerId && (
                  <div className="text-slate-700">
                    NDAL-ALIS Dealer ID:{' '}
                    <span className="font-mono font-medium text-slate-900">
                      {shop.ndalAlisDealerId}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="sm:border-l sm:border-slate-200 sm:pl-5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
            {isPurchase ? 'Supplier (Vendor)' : 'Bill To / Buyer Details'}
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900">
            {invoice.partyName || '—'}
          </div>
          {invoice.partyAddress && (
            <div className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              {invoice.partyAddress}
            </div>
          )}
          <div className="mt-1.5 text-xs text-slate-700 space-y-0.5">
            {invoice.partyPhone && (
              <div>
                Phone:{' '}
                <span className="font-mono font-medium text-slate-900">
                  {invoice.partyPhone}
                </span>
              </div>
            )}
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
            {!isCompositionSupply && (
              <>
                <div>
                  Tax Regime:{' '}
                  <span className="font-medium">
                    {invoice.isInterState
                      ? 'Inter-State Supply (IGST)'
                      : 'Intra-State Supply (CGST + SGST)'}
                  </span>
                </div>
                {isRcm && (
                  <div className="font-semibold text-slate-900">
                    Reverse Charge (RCM): Yes · Tax Payable by Recipient
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Buyer Arms License & Compliance Box */}
      {hasArmsBuyerCompliance && armsBuyer && (
        <div className="mb-4 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
            Buyer Arms License &amp; Identification Record (Arms Rules, 2016)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-slate-800">
            {armsBuyer.armsLicenseNo && (
              <div>
                <span className="text-slate-500">Arms License No:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {armsBuyer.armsLicenseNo}
                </span>
              </div>
            )}
            {armsBuyer.uin && (
              <div>
                <span className="text-slate-500">UIN (18-digit):</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {armsBuyer.uin}
                </span>
              </div>
            )}
            {armsBuyer.licenseValidUpto && (
              <div>
                <span className="text-slate-500">Valid Upto:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {armsBuyer.licenseValidUpto}
                </span>
              </div>
            )}
            {(armsBuyer.idProofType || armsBuyer.idProofNumber) && (
              <div>
                <span className="text-slate-500">
                  {armsBuyer.idProofType || 'ID Proof'}:
                </span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {armsBuyer.idProofNumber || 'Verified'}
                </span>
              </div>
            )}
            {armsBuyer.nocPermitNo && (
              <div className="sm:col-span-2">
                <span className="text-slate-500">NOC / Transport Permit:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {armsBuyer.nocPermitNo}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Line Items Table */}
      <div className="overflow-x-auto mb-4">
        {isArmsInvoice ? (
          <table
            className={`w-full border-collapse border border-slate-300 ${
              isA5 ? 'text-[10px]' : 'text-xs'
            }`}
          >
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-300 px-1.5 py-1.5 text-center w-7">
                  #
                </th>
                <th className="border border-slate-300 px-2 py-1.5 text-left">
                  Make &amp; Model / Description
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-center">
                  Bore / Cal.
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-left">
                  Weapon Serial No.
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-center">
                  HSN
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-right">
                  Qty
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-right">
                  Rate (₹)
                </th>
                <th className="border border-slate-300 px-1.5 py-1.5 text-right">
                  Taxable (₹)
                </th>
                {!isCompositionSupply && (
                  <th className="border border-slate-300 px-1.5 py-1.5 text-right">
                    {invoice.isInterState ? 'IGST (₹)' : 'CGST + SGST (₹)'}
                  </th>
                )}
                <th className="border border-slate-300 px-2 py-1.5 text-right">
                  Total (₹)
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const split = calculateTaxSplitByRegime(
                  item.taxableValue,
                  item.gstRate,
                  invoice.isInterState
                );
                const lineTotal = isCompositionSupply
                  ? item.taxableValue
                  : split.totalAmount;

                return (
                  <tr key={item.id}>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-center font-mono tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-slate-900 font-medium">
                      {item.description}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-center font-mono text-slate-800">
                      {item.boreCaliber || '—'}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 font-mono text-slate-900">
                      {item.weaponSerialNo || '—'}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-center font-mono tabular-nums">
                      {item.hsnSac || '—'}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {formatNumberIN(item.ratePerUnit)}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {formatNumberIN(item.taxableValue)}
                    </td>
                    {!isCompositionSupply && (
                      <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
                        {invoice.isInterState ? (
                          <div>
                            <div>{formatNumberIN(split.igst)}</div>
                            <div className="text-[10px] text-slate-500">
                              ({item.gstRate}%)
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div>
                              {formatNumberIN(split.cgst)} + {formatNumberIN(split.sgst)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              ({item.gstRate / 2}% + {item.gstRate / 2}%)
                            </div>
                          </div>
                        )}
                      </td>
                    )}
                    <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatNumberIN(lineTotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table
            className={`w-full border-collapse border border-slate-300 ${
              isA5 ? 'text-[10.5px]' : 'text-xs'
            }`}
          >
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-300 px-2 py-2 text-center w-9">#</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left">
                  {isPharmacyInvoice
                    ? 'Medicine / Item Description'
                    : 'Description of Goods / Services'}
                </th>
                {isPharmacyInvoice && (
                  <>
                    <th className="border border-slate-300 px-2 py-2 text-left w-24">
                      Batch No.
                    </th>
                    <th className="border border-slate-300 px-2 py-2 text-center w-20">
                      Expiry
                    </th>
                  </>
                )}
                <th className="border border-slate-300 px-2 py-2 text-center w-20">
                  HSN / SAC
                </th>
                <th className="border border-slate-300 px-2 py-2 text-right w-20">
                  Qty
                </th>
                <th className="border border-slate-300 px-2 py-2 text-right w-24">
                  Rate (₹)
                </th>
                <th className="border border-slate-300 px-2 py-2 text-right w-24">
                  {isCompositionSupply ? 'Amount (₹)' : 'Taxable (₹)'}
                </th>
                {!isCompositionSupply && (
                  <th className="border border-slate-300 px-2 py-2 text-center w-16">
                    GST %
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const unitExGst =
                  item.ratePerUnit > 0
                    ? item.ratePerUnit
                    : item.quantity > 0
                      ? round2(item.taxableValue / item.quantity)
                      : 0;

                return (
                  <tr key={item.id}>
                    <td className="border border-slate-300 px-2 py-2 text-center font-mono tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-slate-900 font-medium">
                      {item.description}
                    </td>
                    {isPharmacyInvoice && (
                      <>
                        <td className="border border-slate-300 px-2 py-2 font-mono text-slate-800 whitespace-nowrap">
                          {item.batchNo || '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-2 text-center font-mono text-slate-800 whitespace-nowrap">
                          {formatExpiryDisplay(item.expiryDate)}
                        </td>
                      </>
                    )}
                    <td className="border border-slate-300 px-2 py-2 text-center font-mono tabular-nums">
                      {item.hsnSac || '—'}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-right font-mono tabular-nums">
                      {formatNumberIN(unitExGst)}
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-right font-mono tabular-nums">
                      {formatNumberIN(item.taxableValue)}
                    </td>
                    {!isCompositionSupply && (
                      <td className="border border-slate-300 px-2 py-2 text-center font-mono tabular-nums">
                        {item.gstRate}%
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Tax Summary & Amount in Words */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
        <div className="sm:col-span-7 space-y-2.5">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              {isCompositionSupply
                ? 'Total Bill Value (in Words'
                : 'Total Invoice Value (in Words'}
              {isRoundedGrandTotal ? ' · Rounded)' : ')'}
            </div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5 leading-relaxed">
              {amountToGrandTotalWords(totalBillValue)}
            </div>
          </div>

          {isNote && invoice.noteReason && (
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Reason for {docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'}
              </div>
              <div className="text-xs text-slate-800 font-medium mt-0.5">
                {invoice.noteReason}
              </div>
            </div>
          )}

          {isRcm && !isCompositionSupply && (
            <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900">
              Reverse Charge Mechanism (Sec 9(3)/9(4)): Tax on this supply is payable directly by the Recipient.
            </div>
          )}

          {isNote && invoice.noteReason && (
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Reason for {docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'}
              </div>
              <div className="text-xs text-slate-800 font-medium mt-0.5">
                {invoice.noteReason}
              </div>
            </div>
          )}

          {isRcm && !isCompositionSupply && (
            <div className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900">
              Reverse Charge Mechanism (Sec 9(3)/9(4)): Tax on this supply is payable directly by the Recipient.
            </div>
          )}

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
              {(isRoundedGrandTotal || roundOffDiff !== 0) && (
                <tr>
                  <td className="border border-slate-300 px-3 py-1.5 text-slate-600">
                    Round Off{roundRuleLabel ? ` (${roundRuleLabel})` : ''}
                  </td>
                  <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">
                    {roundOffDiff > 0
                      ? `+${formatExactINR(roundOffDiff)}`
                      : roundOffDiff < 0
                        ? `-${formatExactINR(Math.abs(roundOffDiff))}`
                        : formatExactINR(0)}
                  </td>
                </tr>
              )}
              <tr className="bg-slate-100">
                <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                  {isCompositionSupply ? 'Total Bill Value' : 'Grand Total'}
                  {isRoundedGrandTotal ? ' (Rounded)' : ''}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900 text-sm">
                  {formatGrandTotalINR(totalBillValue)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Signatory & Dealer Stamp Footer */}
      <div
        className={`${
          isA5 ? 'mt-6 pt-3' : 'mt-8 pt-4'
        } border-t border-slate-200 flex flex-wrap items-end justify-between gap-4 text-xs text-slate-600`}
      >
        <div className="space-y-1">
          <div>Subject to {supplier.stateName} Jurisdiction</div>
          {isArmsInvoice && (
            <div className="text-[11px] text-slate-500">
              Buyer / Recipient Signature: _______________________
            </div>
          )}
        </div>

        <div className="flex items-end gap-5 ml-auto">
          <div className="border border-dashed border-slate-300 rounded px-4 py-2 text-center min-w-[115px] h-[58px] flex flex-col justify-end">
            <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
              Dealer Stamp / Seal
            </span>
          </div>

          <div className="text-right">
            <div className="font-semibold text-slate-900 mb-7">For {supplier.shopName}</div>
            <div className="border-t border-slate-400 pt-1 px-4">
              Authorized Signatory
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
