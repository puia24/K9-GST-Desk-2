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
  shopStateCode?: string;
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

    const prompt = [
      `Analyze this uploaded Indian GST document ("${fileName}").`,
      body.shopName
        ? `Active client shop: ${body.shopName} (State Code ${body.shopStateCode || '15'}).`
        : '',
      'Determine whether it is:',
      '1. "CHALLAN_CREDIT": Form GST PMT-06 challan / GST tax deposit receipt (CPIN/CIN payment into Electronic Cash Ledger).',
      '2. "PURCHASE_INVOICE": A B2B supplier Tax Invoice / Purchase Bill.',
      '',
      'Extract exact values:',
      '- documentType: "CHALLAN_CREDIT" or "PURCHASE_INVOICE"',
      '- referenceNumber: Invoice No (for Purchase Invoice) or CPIN / CIN / Challan No (for PMT-06)',
      '- date: Date of invoice or challan payment formatted strictly as YYYY-MM-DD',
      '- partyName: Supplier / Seller Trade Name (for Purchase Invoice) or Bank / Payment Mode e.g. "PMT-06 Challan Deposit" (for Challan)',
      '- partyGstin: Supplier 15-character GSTIN (for Purchase Invoice; empty string for PMT-06 challan if buyer GSTIN is the only one)',
      '- hsnCode: Primary HSN/SAC code if visible, else empty string',
      '- description: Concise item summary or challan deposit note',
      '- taxableValue: Taxable base value before GST in INR (0 for PMT-06 challan)',
      '- igst: Exact IGST amount in INR (0 if none)',
      '- cgst: Exact CGST amount in INR (0 if none)',
      '- sgst: Exact SGST / UTGST amount in INR (0 if none)',
      '- totalAmount: Grand Total Invoice Value or Total Challan Amount in INR',
      '- isRcmOrIneligible: true if Reverse Charge (RCM) is marked Yes or supply is clearly ineligible/blocked ITC u/s 17(5), else false',
      '- ineligibleReason: Short reason if isRcmOrIneligible is true, else empty string',
    ]
      .filter(Boolean)
      .join('\n');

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
          'You are a precision Indian GST Chartered Accountant document extractor. Extract numeric amounts accurately without rounding distortion, normalize dates to YYYY-MM-DD, and return strictly valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            documentType: {
              type: Type.STRING,
              description: 'Either CHALLAN_CREDIT or PURCHASE_INVOICE.',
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
              description: 'Supplier name or PMT-06 payment label.',
            },
            partyGstin: {
              type: Type.STRING,
              description:
                '15-char supplier GSTIN if Purchase Invoice, else empty string.',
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
            igst: { type: Type.NUMBER, description: 'IGST amount in INR.' },
            cgst: { type: Type.NUMBER, description: 'CGST amount in INR.' },
            sgst: { type: Type.NUMBER, description: 'SGST/UTGST amount in INR.' },
            totalAmount: {
              type: Type.NUMBER,
              description:
                'Grand total invoice or challan deposit amount in INR.',
            },
            isRcmOrIneligible: {
              type: Type.BOOLEAN,
              description: 'True if RCM=Yes or blocked credit detected.',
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

    const extracted = JSON.parse(rawText);
    sendJson(res, 200, { extracted });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to process document with Gemini API.';
    sendJson(res, 500, { error: message });
  }
}
