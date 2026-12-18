import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import express from 'express';
import fs from 'fs';
import http from 'node:http';
import path from 'path';
import { fileURLToPath } from 'url';
import { verifyFirebaseCaller } from './api/_auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveServerPort(): number {
  const envPort = Number(process.env.PORT);
  if (Number.isFinite(envPort) && envPort > 0) return envPort;
  const portIdx = process.argv.indexOf('--port');
  if (portIdx >= 0 && process.argv[portIdx + 1]) {
    const cliPort = Number(process.argv[portIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return 3000;
}

const PORT = resolveServerPort();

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

type PreferredAiModel = 'auto' | 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';

interface ExtractRequestBody {
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  shopName?: string;
  shopGstin?: string;
  shopStateCode?: string;
  importMode?: 'PURCHASE' | 'SALES' | 'AUTO';
  preferredModel?: PreferredAiModel;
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

let hydrogenQuotaCooldownUntil = 0;
let flashLiteQuotaCooldownUntil = 0;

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
  const jsonStart = trimmed.indexOf('{');
  const jsonEnd = trimmed.lastIndexOf('}');
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as {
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

  const lowerMsg = message.toLowerCase();
  if (
    statusCode === 500 &&
    (lowerMsg.includes('exceeded your current quota') ||
      lowerMsg.includes('quota exceeded') ||
      lowerMsg.includes('rate limit'))
  ) {
    statusCode = 429;
    if (!statusText) statusText = 'RESOURCE_EXHAUSTED';
  }

  return { statusCode, statusText, message };
}

function isQuotaOrRateLimitError(details: ParsedGeminiError): boolean {
  if (details.statusCode === 429) return true;
  if (details.statusText.toUpperCase() === 'RESOURCE_EXHAUSTED') return true;
  const lower = details.message.toLowerCase();
  return (
    lower.includes('exceeded your current quota') ||
    lower.includes('quota exceeded') ||
    lower.includes('free_tier')
  );
}

function isDailyQuotaExhausted(details: ParsedGeminiError): boolean {
  const lower = details.message.toLowerCase();
  return (
    lower.includes('per day') ||
    lower.includes('perday') ||
    lower.includes('free_tier_requests') ||
    lower.includes('limit: 20')
  );
}

function isTransientServerError(details: ParsedGeminiError): boolean {
  if ([500, 502, 503, 504].includes(details.statusCode)) {
    return true;
  }
  const upperStatus = details.statusText.toUpperCase();
  if (
    upperStatus === 'UNAVAILABLE' ||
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
  preferredModel: PreferredAiModel,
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
  const now = Date.now();
  const hydrogenReady = now >= hydrogenQuotaCooldownUntil;
  const flashLiteReady = now >= flashLiteQuotaCooldownUntil;

  let modelsToTry: Array<{ model: string; maxAttempts: number }>;

  if (preferredModel === 'gemini-3.1-flash-lite') {
    modelsToTry = [
      { model: 'gemini-3.1-flash-lite', maxAttempts: 2 },
      ...(hydrogenReady ? [{ model: 'gemini-4-hydrogen', maxAttempts: 1 }] : []),
    ];
  } else if (preferredModel === 'gemini-4-hydrogen') {
    modelsToTry = [
      { model: 'gemini-4-hydrogen', maxAttempts: 2 },
      ...(flashLiteReady ? [{ model: 'gemini-3.1-flash-lite', maxAttempts: 1 }] : []),
    ];
  } else {
    // 'auto' mode: respect cooldowns and fall back automatically
    if (!hydrogenReady && flashLiteReady) {
      modelsToTry = [{ model: 'gemini-3.1-flash-lite', maxAttempts: 2 }];
    } else if (!flashLiteReady && hydrogenReady) {
      modelsToTry = [{ model: 'gemini-4-hydrogen', maxAttempts: 2 }];
    } else {
      modelsToTry = [
        { model: 'gemini-3.1-flash-lite', maxAttempts: 2 },
        { model: 'gemini-4-hydrogen', maxAttempts: 2 },
      ];
    }
  }

  let lastError: unknown;

  for (const target of modelsToTry) {
    for (let attempt = 0; attempt < target.maxAttempts; attempt++) {
      if (attempt > 0) {
        const delayMs = 700 * attempt + Math.floor(Math.random() * 250);
        await sleep(delayMs);
      }

      try {
        return await ai.models.generateContent({
          model: target.model,
          contents: params.contents,
          config: params.config,
        });
      } catch (err: unknown) {
        lastError = err;
        const details = parseGeminiErrorDetails(err);

        // On 429 quota/rate limit, do NOT retry the same model; immediately try the fallback model
        if (isQuotaOrRateLimitError(details)) {
          if (isDailyQuotaExhausted(details)) {
            if (target.model === 'gemini-4-hydrogen') {
              hydrogenQuotaCooldownUntil = Date.now() + 30 * 60 * 1000;
            } else if (target.model === 'gemini-3.1-flash-lite') {
              flashLiteQuotaCooldownUntil = Date.now() + 30 * 60 * 1000;
            }
          }
          break;
        }

        // On non-transient errors (e.g. 400, 403, 404), abort immediately
        if (!isTransientServerError(details)) {
          throw err;
        }
      }
    }
  }

  throw lastError;
}

type PreferredPurchaseAiModel = 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';

interface ExtractPurchaseStockRequestBody {
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  shopName?: string;
  shopGstin?: string;
  businessMode?: 'GENERAL' | 'ARMS_DEALER' | 'PHARMACY';
  preferredModel?: PreferredPurchaseAiModel;
}

let purchaseHydrogenCooldownUntil = 0;
let purchaseFlashLiteCooldownUntil = 0;

async function generatePurchaseStockWithFallback(
  ai: GoogleGenAI,
  preferredModel: PreferredPurchaseAiModel,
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
  const now = Date.now();
  const hydrogenReady = now >= purchaseHydrogenCooldownUntil;
  const flashLiteReady = now >= purchaseFlashLiteCooldownUntil;

  let modelsToTry: Array<{ model: string; maxAttempts: number }>;

  if (preferredModel === 'gemini-3.5-flash-lite') {
    modelsToTry = [
      { model: 'gemini-3.5-flash-lite', maxAttempts: 2 },
      ...(hydrogenReady ? [{ model: 'gemini-4-hydrogen', maxAttempts: 1 }] : []),
    ];
  } else if (preferredModel === 'gemini-4-hydrogen') {
    modelsToTry = [
      { model: 'gemini-4-hydrogen', maxAttempts: 2 },
      ...(flashLiteReady ? [{ model: 'gemini-3.5-flash-lite', maxAttempts: 1 }] : []),
    ];
  } else {
    if (!hydrogenReady && flashLiteReady) {
      modelsToTry = [{ model: 'gemini-3.5-flash-lite', maxAttempts: 2 }];
    } else if (!flashLiteReady && hydrogenReady) {
      modelsToTry = [{ model: 'gemini-4-hydrogen', maxAttempts: 2 }];
    } else {
      modelsToTry = [
        { model: 'gemini-4-hydrogen', maxAttempts: 2 },
        { model: 'gemini-3.5-flash-lite', maxAttempts: 2 },
      ];
    }
  }

  let lastError: unknown;

  for (const target of modelsToTry) {
    for (let attempt = 0; attempt < target.maxAttempts; attempt++) {
      if (attempt > 0) {
        const delayMs = 700 * attempt + Math.floor(Math.random() * 250);
        await sleep(delayMs);
      }

      try {
        return await ai.models.generateContent({
          model: target.model,
          contents: params.contents,
          config: params.config,
        });
      } catch (err: unknown) {
        lastError = err;
        const details = parseGeminiErrorDetails(err);

        if (isQuotaOrRateLimitError(details)) {
          if (isDailyQuotaExhausted(details)) {
            if (target.model === 'gemini-4-hydrogen') {
              purchaseHydrogenCooldownUntil = Date.now() + 30 * 60 * 1000;
            } else if (target.model === 'gemini-3.5-flash-lite') {
              purchaseFlashLiteCooldownUntil = Date.now() + 30 * 60 * 1000;
            }
          }
          break;
        }

        if (!isTransientServerError(details)) {
          throw err;
        }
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
      const caller = await verifyFirebaseCaller(req);
      if (!caller.ok) {
        res.status(caller.status).json({ error: caller.error });
        return;
      }

      const body = req.body as ExtractRequestBody;
      const fileBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const fileName = typeof body.fileName === 'string' ? body.fileName : 'document';
      const importMode =
        body.importMode === 'SALES' || body.importMode === 'PURCHASE'
          ? body.importMode
          : 'AUTO';
      const preferredModel: PreferredAiModel =
        body.preferredModel === 'gemini-3.1-flash-lite' ||
        body.preferredModel === 'gemini-4-hydrogen'
          ? body.preferredModel
          : 'auto';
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
        'MULTI-PAGE PDF INVOICE RULES (CRITICAL):',
        '- ALWAYS inspect ALL pages of the PDF from Page 1 through the very last page before finalizing any numbers.',
        '- For a multi-page single invoice, IGNORE intermediate page subtotals / "Carried Forward (C/F)" / "Brought Forward (B/F)" totals on earlier pages.',
        '- Extract the final Grand Total Tax Summary from the LAST page of the invoice (so taxableValue, igst, cgst, sgst, and totalAmount match the final Grand Total on the last page), and return 1 entry for that invoice (do NOT emit duplicate entries per page).',
        '- Only return multiple items in "entries" when the document is a multi-invoice Sales/Purchase Register or statement listing multiple distinct invoice numbers.',
        '',
        'GST SLAB SPLITTING RULES (0%, 5%, 12%, 18%, 28%, 40%):',
        '- Inspect the invoice Tax Summary / HSN-wise Tax Breakup / Rate-wise GST Table (usually on the last page).',
        '- Accurately split the taxable amounts and tax amounts into their exact GST slabs (0, 5, 12, 18, 28, 40) in "taxSlabs", with one object per GST rate slab present in the invoice.',
        '- Ensure the sum of taxSlabs[].taxableValue matches the invoice final taxableValue, and the sum of taxSlabs[].igst / cgst / sgst matches the invoice final igst / cgst / sgst.',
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
        '- taxableValue: Final Grand Total taxable base value before GST in INR (0 for PMT-06 challan)',
        '- gstRate: Primary or highest-share GST percentage (0, 5, 12, 18, 28, or 40; 0 if unknown or challan)',
        '- igst: Final Grand Total IGST amount in INR (0 if none)',
        '- cgst: Final Grand Total CGST amount in INR (0 if none)',
        '- sgst: Final Grand Total SGST / UTGST amount in INR (0 if none)',
        '- totalAmount: Final Grand Total Invoice Value or Total Challan Amount in INR from the last page',
        '- taxSlabs: Array of exact GST rate slab totals [{ gstRate, hsnCode, taxableValue, igst, cgst, sgst }] from the invoice tax table (empty array for PMT-06 challans)',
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
            description: 'GST rate percentage (0, 5, 12, 18, 28, or 40).',
          },
          igst: { type: Type.NUMBER, description: 'IGST amount in INR.' },
          cgst: { type: Type.NUMBER, description: 'CGST amount in INR.' },
          sgst: { type: Type.NUMBER, description: 'SGST/UTGST amount in INR.' },
          totalAmount: {
            type: Type.NUMBER,
            description: 'Grand total invoice or challan deposit amount in INR.',
          },
          taxSlabs: {
            type: Type.ARRAY,
            description:
              'Rate-wise GST slab breakdown (0, 5, 12, 18, 28, 40) from the final invoice Grand Total tax summary table.',
            items: {
              type: Type.OBJECT,
              properties: {
                gstRate: {
                  type: Type.NUMBER,
                  description: 'GST slab percentage (0, 5, 12, 18, 28, or 40).',
                },
                hsnCode: {
                  type: Type.STRING,
                  description: 'HSN/SAC code for this slab if shown.',
                },
                taxableValue: {
                  type: Type.NUMBER,
                  description: 'Taxable amount in INR for this GST slab.',
                },
                igst: { type: Type.NUMBER, description: 'IGST amount in INR for this slab.' },
                cgst: { type: Type.NUMBER, description: 'CGST amount in INR for this slab.' },
                sgst: { type: Type.NUMBER, description: 'SGST/UTGST amount in INR for this slab.' },
              },
              required: ['gstRate', 'taxableValue', 'igst', 'cgst', 'sgst'],
            },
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

      const response = await generateWithRetryAndFallback(ai, preferredModel, {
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
            'You are a precision Indian GST Chartered Accountant document extractor. For multi-page PDFs, always inspect every page through the final page, ignore intermediate page subtotals, extract the final Grand Total Tax Summary from the last page, and split multi-rate invoices accurately into their exact GST slabs (0%, 5%, 12%, 18%, 28%). Extract numeric amounts accurately without rounding distortion, distinguish Seller vs Buyer GSTIN accurately, normalize dates to YYYY-MM-DD, and return strictly valid JSON matching the schema.',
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
      if (isQuotaOrRateLimitError(details)) {
        const errorMsg = isDailyQuotaExhausted(details)
          ? 'Free-tier daily AI scan quota is exhausted for today. You can still upload Excel/CSV files (no limit), enter bills manually, or select a billing-enabled Gemini API key in Settings > Secrets.'
          : 'AI document reader rate limit reached temporarily. Please wait 20–30 seconds and tap Retry.';
        res.status(429).json({ error: errorMsg });
        return;
      }
      const httpStatus =
        details.statusCode >= 400 && details.statusCode < 600 ? details.statusCode : 500;
      res.status(httpStatus).json({ error: details.message });
    }
  });

  app.post('/api/extract-purchase-stock', async (req, res) => {
    try {
      const caller = await verifyFirebaseCaller(req);
      if (!caller.ok) {
        res.status(caller.status).json({ error: caller.error });
        return;
      }

      const body = req.body as ExtractPurchaseStockRequestBody;
      const fileBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const fileName = typeof body.fileName === 'string' ? body.fileName : 'purchase-invoice';
      const preferredModel: PreferredPurchaseAiModel =
        body.preferredModel === 'gemini-4-hydrogen' ||
        body.preferredModel === 'gemini-3.5-flash-lite'
          ? body.preferredModel
          : 'auto';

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
      const isPharmacyBill = !body.businessMode || body.businessMode === 'PHARMACY';

      const prompt = [
        isPharmacyBill
          ? `Extract ALL medicine / product line items from this wholesale pharmacy purchase invoice ("${fileName}") for inventory stock entry.`
          : `Extract ALL product / retail line items from this wholesale or distributor purchase invoice ("${fileName}") for inventory stock entry.`,
        body.shopName
          ? `Receiving Shop: ${body.shopName}${body.shopGstin ? ` (GSTIN: ${body.shopGstin})` : ''}.`
          : '',
        '',
        'CRITICAL EXTRACTION RULES:',
        '1. MULTI-PAGE PDF: Inspect EVERY page from Page 1 through the last page and extract every product line item across all pages. Ignore subtotal / Carried Forward / Brought Forward / HSN Tax Summary / Grand Total rows.',
        '2. MRP vs PTR (WHOLESALE RATE): Indian wholesaler bills often print BOTH "MRP" (printed retail price incl. GST) and "PTR / Rate / P.Rate" (wholesale trade rate before GST).',
        '   - Put the MRP / selling rate value into `mrp`. NEVER put PTR/wholesale rate into `mrp`! If MRP is completely missing on the bill, set `mrp: 0`.',
        '   - Put the wholesale PTR / Rate column value into `ptrRate`.',
        '3. QTY + FREE / SCHEME: If quantity is printed as "10+1" or "20 + 2", or if there is a separate "Free" / "Sch" column, set `qty` to the billed qty (e.g. 10) and `freeQty` to the bonus qty (e.g. 1).',
        isPharmacyBill
          ? '4. BATCH NO & EXPIRY: Extract `batchNo` cleanly in uppercase with no internal spaces. Normalize `expiryDate` strictly to `YYYY-MM` (e.g. "08/27" or "08/2027" or "Aug-27" -> "2027-08").'
          : '4. SKU / BATCH & EXPIRY: Extract SKU / Lot / Batch code into `batchNo` in uppercase if printed (otherwise leave `batchNo: ""`). Normalize `expiryDate` to `YYYY-MM` if printed (otherwise `""`).',
        '5. GST %: Return the TOTAL GST percentage per item (e.g. if bill shows CGST 2.5% + SGST 2.5% -> 5; CGST 6% + SGST 6% -> 12; 18% -> 18).',
        isPharmacyBill
          ? '6. UNIT: Return a clean retail unit such as "Strip", "Bottle", "Vial", "Tube", "Box", "Sachet", "Jar", or "Nos" (if only pack size like 10s/1x15 is shown, default tablets/capsules to "Strip", syrups/drops to "Bottle", injections to "Vial", ointments to "Tube").'
          : '6. UNIT: Return a clean retail unit such as "Nos", "Pack", "Box", "Kg", "Ltr", "Bottle", "Jar", "Carton", or "Set".',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generatePurchaseStockWithFallback(ai, preferredModel, {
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
          systemInstruction: isPharmacyBill
            ? 'You are a precision Indian pharmacy purchase bill and stock extractor. Read all pages of the wholesale pharmaceutical invoice (Marg, Medeil, Tally, or scanned GST bills), separate MRP from PTR/wholesale rate accurately, normalize Batch No and Expiry Date (YYYY-MM), split Qty and Free Qty, and return strictly valid JSON matching the schema.'
            : 'You are a precision Indian retail & wholesale GST purchase bill extractor. Read all pages of the supplier invoice (Tally, Busy, Marg, or scanned GST bills), separate MRP from wholesale rate accurately, extract optional SKU/Batch & Expiry Date (YYYY-MM), split Qty and Free Qty, and return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: {
                type: Type.STRING,
                description: 'Wholesale supplier / distributor firm name.',
              },
              invoiceNo: {
                type: Type.STRING,
                description: 'Purchase invoice / bill number.',
              },
              invoiceDate: {
                type: Type.STRING,
                description: 'Invoice date in YYYY-MM-DD format if visible.',
              },
              items: {
                type: Type.ARRAY,
                description: 'All medicine/product line items extracted across all pages.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    itemName: {
                      type: Type.STRING,
                      description: 'Medicine / product name with strength/pack descriptor.',
                    },
                    batchNo: {
                      type: Type.STRING,
                      description: 'Batch number in uppercase without spaces.',
                    },
                    expiryDate: {
                      type: Type.STRING,
                      description: 'Expiry month/year normalized to YYYY-MM.',
                    },
                    hsnSac: {
                      type: Type.STRING,
                      description: '4 to 8 digit HSN code (e.g. 3004, 3002, 3005).',
                    },
                    gstRate: {
                      type: Type.NUMBER,
                      description: 'Total GST percentage (e.g. 0, 5, 12, 18, 28).',
                    },
                    unit: {
                      type: Type.STRING,
                      description: 'Unit such as Strip, Bottle, Vial, Tube, Box, Nos.',
                    },
                    qty: {
                      type: Type.NUMBER,
                      description: 'Billed purchase quantity.',
                    },
                    freeQty: {
                      type: Type.NUMBER,
                      description: 'Free / scheme / bonus quantity (0 if none).',
                    },
                    mrp: {
                      type: Type.NUMBER,
                      description: 'Printed Maximum Retail Price per unit incl. GST (0 if not printed).',
                    },
                    ptrRate: {
                      type: Type.NUMBER,
                      description: 'Wholesale Price to Retailer (PTR / Rate before GST) for reference.',
                    },
                    discountPct: {
                      type: Type.NUMBER,
                      description: 'Trade discount percentage if shown (0 if none).',
                    },
                    taxableValue: {
                      type: Type.NUMBER,
                      description: 'Line item taxable amount in INR if shown.',
                    },
                  },
                  required: [
                    'itemName',
                    'batchNo',
                    'expiryDate',
                    'hsnSac',
                    'gstRate',
                    'unit',
                    'qty',
                    'freeQty',
                    'mrp',
                    'ptrRate',
                  ],
                },
              },
            },
            required: ['supplierName', 'invoiceNo', 'invoiceDate', 'items'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response for this purchase bill.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        supplierName?: string;
        invoiceNo?: string;
        invoiceDate?: string;
        items?: unknown[];
      };
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      res.json({
        supplierName: parsed.supplierName ?? '',
        invoiceNo: parsed.invoiceNo ?? '',
        invoiceDate: parsed.invoiceDate ?? '',
        items,
      });
    } catch (err: unknown) {
      const details = parseGeminiErrorDetails(err);
      if (details.statusCode === 503 || details.statusText.toUpperCase() === 'UNAVAILABLE') {
        res.status(503).json({
          error:
            'AI bill reader is temporarily busy due to high server demand. Please tap Retry in a few seconds.',
        });
        return;
      }
      if (isQuotaOrRateLimitError(details)) {
        const errorMsg = isDailyQuotaExhausted(details)
          ? 'Free-tier daily AI scan quota is exhausted for today. You can still upload Excel/CSV purchase bills (unlimited) or add stock manually.'
          : 'AI bill reader rate limit reached temporarily. Please wait 20–30 seconds and tap Retry.';
        res.status(429).json({ error: errorMsg });
        return;
      }
      const httpStatus =
        details.statusCode >= 400 && details.statusCode < 600 ? details.statusCode : 500;
      res.status(httpStatus).json({ error: details.message });
    }
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const shouldRunViteDev =
    process.env.NODE_ENV === 'development' ||
    (process.env.NODE_ENV !== 'production' && !fs.existsSync(distIndex));

  if (shouldRunViteDev) {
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`K9 GST Desk server listening on http://0.0.0.0:${PORT}`);
  });

  process.on('SIGTERM', () => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start K9 GST Desk server:', err);
  process.exit(1);
});
