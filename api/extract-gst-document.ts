import { GoogleGenAI, Type } from '@google/genai';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
}

interface ExtractRequestBody {
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  shopName?: string;
  shopGstin?: string;
  shopStateCode?: string;
  importMode?: 'PURCHASE' | 'SALES' | 'AUTO';
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: VercelLikeRequest): Promise<ExtractRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as ExtractRequestBody;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as ExtractRequestBody;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as ExtractRequestBody;
}

export default async function handler(
  req: VercelLikeRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      sendJson(res, 500, {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Vercel Project Settings > Environment Variables and redeploy.',
      });
      return;
    }

    const body = await readJsonBody(req);
    const fileBase64 =
      typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
    const rawMime =
      typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const fileName =
      typeof body.fileName === 'string' ? body.fileName : 'document';
    const importMode =
      body.importMode === 'SALES' || body.importMode === 'PURCHASE'
        ? body.importMode
        : 'AUTO';
    const shopGstin =
      typeof body.shopGstin === 'string' ? body.shopGstin.trim().toUpperCase() : '';

    if (!fileBase64 || !mimeType) {
      sendJson(res, 400, { error: 'Missing file data or MIME type.' });
      return;
    }

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      sendJson(res, 400, {
        error: `Unsupported file type "${mimeType}". Please upload a PDF, JPG, PNG, or WEBP file.`,
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const modeInstruction =
      importMode === 'SALES'
        ? [
            'UPLOAD MODE: SALES BILLS (Outward Supplies issued BY the active client shop).',
            shopGstin
              ? `CRITICAL: The active client shop's own GSTIN is "${shopGstin}". Do NOT put "${shopGstin}" in partyGstin. Only put the CUSTOMER / BUYER / RECEIVER GSTIN in partyGstin.`
              : 'CRITICAL: Do NOT extract the seller GSTIN into partyGstin. Only extract the CUSTOMER / BUYER / RECEIVER GSTIN.',
            '- Set documentType to "SALES_B2B" ONLY if the buyer/customer has a valid 15-character GSTIN (distinct from the seller).',
            '- Set documentType to "SALES_B2C" if the buyer/customer GSTIN is missing, blank, "N/A", "Unregistered", or retail/walk-in (and set partyGstin to "").',
          ].join('\n')
        : importMode === 'PURCHASE'
          ? [
              'UPLOAD MODE: PURCHASE BILLS (Inward ITC) or PMT-06 CHALLAN.',
              '- Set documentType to "CHALLAN_CREDIT" if it is a Form GST PMT-06 challan / cash ledger deposit (CPIN/CIN).',
              '- Otherwise set documentType to "PURCHASE_INVOICE" and extract the SUPPLIER / SELLER name and 15-char GSTIN into partyName and partyGstin.',
            ].join('\n')
          : [
              'UPLOAD MODE: AUTO-DETECT (Sales B2B, Sales B2C, Purchase B2B, or PMT-06 Challan).',
              shopGstin
                ? `Compare Seller GSTIN and Buyer GSTIN against the active client shop GSTIN "${shopGstin}" (Shop: "${body.shopName || ''}"):`
                : 'Compare Seller vs Buyer details against the active client shop:',
              '- If Form GST PMT-06 challan / tax deposit receipt -> "CHALLAN_CREDIT".',
              '- If the Seller is the active client shop (Outward Supply / Sales Invoice): use "SALES_B2B" when Buyer has a 15-char GSTIN (and put Buyer GSTIN in partyGstin, NEVER the shop GSTIN), or "SALES_B2C" when Buyer has no GSTIN / Unregistered / N/A.',
              '- If the Buyer is the active client shop (Inward Supply / Purchase Bill): use "PURCHASE_INVOICE" and put the Supplier GSTIN in partyGstin.',
            ].join('\n');

    const prompt = [
      `Analyze this uploaded Indian GST document ("${fileName}").`,
      body.shopName
        ? `Active client shop: ${body.shopName}${shopGstin ? ` (GSTIN: ${shopGstin})` : ''} (State Code ${body.shopStateCode || '15'}).`
        : '',
      modeInstruction,
      '',
      'If the PDF/image is a single invoice or single challan, return 1 item in "entries".',
      'If the PDF/image is a multi-invoice Sales Register / Purchase Register / statement table, return 1 item per distinct invoice row in "entries".',
      '',
      'Extract exact values for each entry:',
      '- documentType: "SALES_B2B" | "SALES_B2C" | "PURCHASE_INVOICE" | "CHALLAN_CREDIT"',
      '- referenceNumber: Invoice No or CPIN / CIN / Challan No',
      '- date: Date formatted strictly as YYYY-MM-DD',
      '- partyName: Customer/Buyer Name (for Sales), Supplier Name (for Purchase), or "PMT-06 Challan Deposit" (for Challan)',
      '- partyGstin: Counterparty 15-character GSTIN (empty string "" for B2C / Unregistered / N/A / Challan)',
      '- placeOfSupply: Customer/Place of Supply State Code or State Name (e.g. "15-Mizoram", "18-Assam", or state name) if visible, else empty string',
      '- hsnCode: Primary HSN/SAC code if visible, else empty string',
      '- description: Concise item summary or challan deposit note',
      '- taxableValue: Taxable base value before GST in INR (0 for PMT-06 challan)',
      '- gstRate: Applicable GST percentage (0, 5, 12, 18, or 28; 0 if unknown or challan)',
      '- igst: Exact IGST amount in INR (0 if none)',
      '- cgst: Exact CGST amount in INR (0 if none)',
      '- sgst: Exact SGST / UTGST amount in INR (0 if none)',
      '- totalAmount: Grand Total Invoice Value or Total Challan Amount in INR',
      '- isRcmOrIneligible: true if Reverse Charge (RCM) is marked Yes or purchase ITC is blocked u/s 17(5), else false',
      '- ineligibleReason: Short reason if isRcmOrIneligible is true, else empty string',
    ]
      .filter(Boolean)
      .join('\n');

    const entrySchema = {
      type: Type.OBJECT,
      properties: {
        documentType: {
          type: Type.STRING,
          description:
            'One of SALES_B2B, SALES_B2C, PURCHASE_INVOICE, or CHALLAN_CREDIT.',
        },
        referenceNumber: {
          type: Type.STRING,
          description: 'Invoice number or PMT-06 CPIN/CIN reference.',
        },
        date: {
          type: Type.STRING,
          description: 'Date in YYYY-MM-DD format.',
        },
        partyName: {
          type: Type.STRING,
          description: 'Customer name (Sales), Supplier name (Purchase), or PMT-06 label.',
        },
        partyGstin: {
          type: Type.STRING,
          description:
            '15-char Counterparty GSTIN (Customer for Sales B2B, Supplier for Purchase), or empty string for B2C/Challan.',
        },
        placeOfSupply: {
          type: Type.STRING,
          description: 'Place of Supply state name or 2-digit code (e.g. 15-Mizoram, 18-Assam).',
        },
        hsnCode: {
          type: Type.STRING,
          description: 'Primary HSN/SAC code if shown.',
        },
        description: {
          type: Type.STRING,
          description: 'Brief goods/services or challan summary.',
        },
        taxableValue: {
          type: Type.NUMBER,
          description: 'Taxable value in INR (0 for challans).',
        },
        gstRate: {
          type: Type.NUMBER,
          description: 'GST rate percentage (0, 5, 12, 18, or 28).',
        },
        igst: { type: Type.NUMBER, description: 'IGST amount in INR.' },
        cgst: { type: Type.NUMBER, description: 'CGST amount in INR.' },
        sgst: { type: Type.NUMBER, description: 'SGST/UTGST amount in INR.' },
        totalAmount: {
          type: Type.NUMBER,
          description: 'Grand total invoice or challan deposit amount in INR.',
        },
        isRcmOrIneligible: {
          type: Type.BOOLEAN,
          description: 'True if RCM=Yes or blocked ITC detected.',
        },
        ineligibleReason: {
          type: Type.STRING,
          description: 'Short explanation when isRcmOrIneligible is true.',
        },
      },
      required: [
        'documentType',
        'referenceNumber',
        'date',
        'partyName',
        'partyGstin',
        'taxableValue',
        'igst',
        'cgst',
        'sgst',
        'totalAmount',
        'isRcmOrIneligible',
      ],
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: fileBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        systemInstruction:
          'You are a precision Indian GST Chartered Accountant document extractor. Extract numeric amounts accurately without rounding distortion, distinguish Seller vs Buyer GSTIN accurately, normalize dates to YYYY-MM-DD, and return strictly valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            entries: {
              type: Type.ARRAY,
              items: entrySchema,
              description: 'List of extracted GST invoices or challans from the document.',
            },
          },
          required: ['entries'],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      sendJson(res, 502, {
        error: 'Gemini returned an empty response for this document.',
      });
      return;
    }

    const parsed = JSON.parse(rawText) as { entries?: unknown[] };
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [parsed];
    sendJson(res, 200, { extracted: entries[0], entries });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to process document with Gemini API.';
    sendJson(res, 500, { error: message });
  }
}
