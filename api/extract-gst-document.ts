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
    const caller = await verifyFirebaseCaller(req);
    if (!caller.ok) {
      sendJson(res, caller.status, { error: caller.error });
      return;
    }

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
    const preferredModel: PreferredAiModel =
      body.preferredModel === 'gemini-3.1-flash-lite' ||
      body.preferredModel === 'gemini-4-hydrogen'
        ? body.preferredModel
        : 'auto';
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
      sendJson(res, 502, {
        error: 'Gemini returned an empty response for this document.',
      });
      return;
    }

    const parsed = JSON.parse(rawText) as { entries?: unknown[] };
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [parsed];
    sendJson(res, 200, { extracted: entries[0], entries });
  } catch (err: unknown) {
    const details = parseGeminiErrorDetails(err);
    if (details.statusCode === 503 || details.statusText.toUpperCase() === 'UNAVAILABLE') {
      sendJson(res, 503, {
        error:
          'AI document reader is temporarily busy due to high server demand. Please tap Retry in a few seconds.',
      });
      return;
    }
    if (isQuotaOrRateLimitError(details)) {
      const errorMsg = isDailyQuotaExhausted(details)
        ? 'Free-tier daily AI scan quota is exhausted for today. You can still upload Excel/CSV files (no limit), enter bills manually, or select a billing-enabled Gemini API key.'
        : 'AI document reader rate limit reached temporarily. Please wait 20–30 seconds and tap Retry.';
      sendJson(res, 429, { error: errorMsg });
      return;
    }
    const httpStatus =
      details.statusCode >= 400 && details.statusCode < 600 ? details.statusCode : 500;
    sendJson(res, httpStatus, { error: details.message });
  }
}
