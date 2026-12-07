import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import express from 'express';
import fs from 'fs';
import http from 'node:http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

interface ParsedGeminiError {
  statusCode: number;
  statusText: string;
  message: string;
}

function parseGeminiErrorDetails(err: unknown): ParsedGeminiError {
  const errObj = err as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };
  let statusCode =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
        ? errObj.code
        : 500;
  let statusText = '';
  let message =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : 'Failed to process document with Gemini API.';

  const trimmed = message.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
        status?: string;
      };
      const inner = parsed.error ?? parsed;
      if (typeof inner.code === 'number') {
        statusCode = inner.code;
      }
      if (typeof inner.status === 'string') {
        statusText = inner.status;
      }
      if (typeof inner.message === 'string' && inner.message.trim()) {
        message = inner.message.trim();
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }

  return { statusCode, statusText, message };
}

function isTransientGeminiError(details: ParsedGeminiError): boolean {
  if ([429, 500, 502, 503, 504].includes(details.statusCode)) {
    return true;
  }
  const upperStatus = details.statusText.toUpperCase();
  if (
    upperStatus === 'UNAVAILABLE' ||
    upperStatus === 'RESOURCE_EXHAUSTED' ||
    upperStatus === 'INTERNAL' ||
    upperStatus === 'DEADLINE_EXCEEDED'
  ) {
    return true;
  }
  const lowerMsg = details.message.toLowerCase();
  return (
    lowerMsg.includes('high demand') ||
    lowerMsg.includes('overloaded') ||
    lowerMsg.includes('unavailable') ||
    lowerMsg.includes('temporarily') ||
    lowerMsg.includes('try again') ||
    lowerMsg.includes('econnreset') ||
    lowerMsg.includes('etimedout') ||
    lowerMsg.includes('fetch failed')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetryAndFallback(
  ai: GoogleGenAI,
  params: {
    contents: {
      parts: Array<
        | { inlineData: { mimeType: string; data: string } }
        | { text: string }
      >;
    };
    config: {
      systemInstruction: string;
      responseMimeType: string;
      responseSchema: Record<string, unknown>;
    };
  }
) {
  const attemptsPlan: Array<{ model: string; delayBeforeMs: number }> = [
    { model: 'gemini-4-hydrogen', delayBeforeMs: 0 },
    { model: 'gemini-4-hydrogen', delayBeforeMs: 700 },
    { model: 'gemini-4-hydrogen', delayBeforeMs: 1500 },
    { model: 'gemini-3.1-flash-lite', delayBeforeMs: 400 },
    { model: 'gemini-3.1-flash-lite', delayBeforeMs: 1200 },
  ];

  let lastError: unknown;

  for (const attempt of attemptsPlan) {
    if (attempt.delayBeforeMs > 0) {
      const jitter = Math.floor(Math.random() * 250);
      await sleep(attempt.delayBeforeMs + jitter);
    }

    try {
      return await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents,
        config: params.config,
      });
    } catch (err: unknown) {
      lastError = err;
      const details = parseGeminiErrorDetails(err);
      if (!isTransientGeminiError(details)) {
        throw err;
      }
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '25mb' }));

  app.post('/api/extract-gst-document', async (req, res) => {
    try {
      const body = req.body as ExtractRequestBody;
      const fileBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const fileName = typeof body.fileName === 'string' ? body.fileName : 'document';
      const importMode =
        body.importMode === 'SALES' || body.importMode === 'PURCHASE'
          ? body.importMode
          : 'AUTO';
      const shopGstin =
        typeof body.shopGstin === 'string' ? body.shopGstin.trim().toUpperCase() : '';

      if (!fileBase64 || !mimeType) {
        res.status(400).json({ error: 'Missing file data or MIME type.' });
        return;
      }

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: `Unsupported file type "${mimeType}". Please upload a PDF, JPG, PNG, or WEBP file.`,
        });
        return;
      }

      const ai = getAiClient();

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

      const response = await generateWithRetryAndFallback(ai, {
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
        res.status(502).json({ error: 'Gemini returned an empty response for this document.' });
        return;
      }

      const parsed = JSON.parse(rawText) as { entries?: unknown[] };
      const entries = Array.isArray(parsed.entries) ? parsed.entries : [parsed];
      res.json({ extracted: entries[0], entries });
    } catch (err: unknown) {
      const details = parseGeminiErrorDetails(err);
      if (details.statusCode === 503 || details.statusText.toUpperCase() === 'UNAVAILABLE') {
        res.status(503).json({
          error:
            'AI document reader is temporarily busy due to high server demand. Please tap Retry in a few seconds.',
        });
        return;
      }
      if (details.statusCode === 429 || details.statusText.toUpperCase() === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({
          error:
            'AI document reader rate limit reached temporarily. Please wait a few seconds and tap Retry.',
        });
        return;
      }
      const httpStatus =
        details.statusCode >= 400 && details.statusCode < 600 ? details.statusCode : 500;
      res.status(httpStatus).json({ error: details.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`K9 GST Desk server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
