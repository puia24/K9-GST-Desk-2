import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedFirebaseCerts: Record<string, string> | null = null;
let cachedFirebaseCertsExpiry = 0;

function resolveFirebaseProjectId(): string {
  const envPid = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (envPid && envPid !== 'remixed-project-id') {
    return envPid;
  }

  const candidates: string[] = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(currentDir, '..', 'firebase-applet-config.json'));
  } catch {
    // Ignore if import.meta.url is unavailable in a bundled runtime
  }

  for (const configPath of candidates) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: string };
      const pid = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
      if (pid && pid !== 'remixed-project-id') {
        return pid;
      }
    } catch {
      // Try next candidate
    }
  }

  return '';
}

async function getFirebasePublicCerts(
  forceRefresh = false
): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedFirebaseCerts && now < cachedFirebaseCertsExpiry) {
    return cachedFirebaseCerts;
  }

  const response = await fetch(FIREBASE_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (HTTP ${response.status}).`);
  }

  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;

  cachedFirebaseCerts = certs;
  cachedFirebaseCertsExpiry = now + maxAgeSec * 1000;
  return certs;
}

type VerifyCallerResult =
  | { ok: true; uid: string; email: string }
  | { ok: false; status: number; error: string };

async function verifyFirebaseCaller(
  req: Pick<IncomingMessage, 'headers'>
): Promise<VerifyCallerResult> {
  const rawHeader = req.headers.authorization;
  const authHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const match =
    typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
  const idToken = match?.[1]?.trim() ?? '';

  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in with Google to use AI document scanning.',
    };
  }

  const projectId = resolveFirebaseProjectId();
  if (!projectId) {
    return {
      ok: false,
      status: 500,
      error:
        'Firebase authentication is not configured on the server. Add FIREBASE_PROJECT_ID in Vercel Environment Variables and redeploy.',
    };
  }

  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed token');
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: unknown; kid?: unknown };
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: unknown;
      iss?: unknown;
      sub?: unknown;
      exp?: unknown;
      iat?: unknown;
      auth_time?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };

    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      throw new Error('Invalid token header');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300 ||
      (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300)
    ) {
      throw new Error('Invalid or expired token claims');
    }

    let certs = await getFirebasePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await getFirebasePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw new Error('Unknown signing key');
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const isValidSig = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
    if (!isValidSig) {
      throw new Error('Invalid signature');
    }

    const email =
      typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    if (payload.email_verified !== true || !email) {
      return {
        ok: false,
        status: 403,
        error: 'A verified Google email account is required to use AI document scanning.',
      };
    }

    return {
      ok: true,
      uid: payload.sub,
      email,
    };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Your sign-in session has expired or is invalid. Please refresh or sign in again.',
    };
  }
}

interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
}

type PreferredPurchaseAiModel = 'auto' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';

interface ExtractPurchaseStockBody {
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  shopName?: string;
  shopGstin?: string;
  businessMode?: 'GENERAL' | 'ARMS_DEALER' | 'PHARMACY';
  preferredModel?: PreferredPurchaseAiModel;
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

let hydrogenCooldownUntil = 0;
let flashLiteCooldownUntil = 0;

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
        : 'Failed to process purchase invoice with Gemini API.';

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
  const hydrogenReady = now >= hydrogenCooldownUntil;
  const flashLiteReady = now >= flashLiteCooldownUntil;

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
              hydrogenCooldownUntil = Date.now() + 30 * 60 * 1000;
            } else if (target.model === 'gemini-3.5-flash-lite') {
              flashLiteCooldownUntil = Date.now() + 30 * 60 * 1000;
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

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: VercelLikeRequest): Promise<ExtractPurchaseStockBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as ExtractPurchaseStockBody;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as ExtractPurchaseStockBody;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as ExtractPurchaseStockBody;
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
    const caller = await verifyFirebaseCaller(req);
    if (!caller.ok) {
      sendJson(res, caller.status, { error: caller.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      sendJson(res, 500, {
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets and redeploy.',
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
      typeof body.fileName === 'string' ? body.fileName : 'purchase-invoice';
    const preferredModel: PreferredPurchaseAiModel =
      body.preferredModel === 'gemini-4-hydrogen' ||
      body.preferredModel === 'gemini-3.5-flash-lite'
        ? body.preferredModel
        : 'auto';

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
      sendJson(res, 502, {
        error: 'Gemini returned an empty response for this purchase bill.',
      });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      supplierName?: string;
      invoiceNo?: string;
      invoiceDate?: string;
      items?: unknown[];
    };
    const items = Array.isArray(parsed.items) ? parsed.items : [];
    sendJson(res, 200, {
      supplierName: parsed.supplierName ?? '',
      invoiceNo: parsed.invoiceNo ?? '',
      invoiceDate: parsed.invoiceDate ?? '',
      items,
    });
  } catch (err: unknown) {
    const details = parseGeminiErrorDetails(err);
    if (details.statusCode === 503 || details.statusText.toUpperCase() === 'UNAVAILABLE') {
      sendJson(res, 503, {
        error:
          'AI bill reader is temporarily busy due to high server demand. Please tap Retry in a few seconds.',
      });
      return;
    }
    if (isQuotaOrRateLimitError(details)) {
      const errorMsg = isDailyQuotaExhausted(details)
        ? 'Free-tier daily AI scan quota is exhausted for today. You can still upload Excel/CSV purchase bills (unlimited) or add stock manually.'
        : 'AI bill reader rate limit reached temporarily. Please wait 20–30 seconds and tap Retry.';
      sendJson(res, 429, { error: errorMsg });
      return;
    }
    const httpStatus =
      details.statusCode >= 400 && details.statusCode < 600 ? details.statusCode : 500;
    sendJson(res, httpStatus, { error: details.message });
  }
}
