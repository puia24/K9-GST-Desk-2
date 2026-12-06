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
  shopStateCode?: string;
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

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

      const prompt = [
        `Analyze this uploaded Indian GST document ("${fileName}").`,
        body.shopName ? `Active client shop: ${body.shopName} (State Code ${body.shopStateCode || '15'}).` : '',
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
                description: '15-char supplier GSTIN if Purchase Invoice, else empty string.',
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
                description: 'Grand total invoice or challan deposit amount in INR.',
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
        res.status(502).json({ error: 'Gemini returned an empty response for this document.' });
        return;
      }

      const extracted = JSON.parse(rawText);
      res.json({ extracted });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to process document with Gemini API.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr:
          process.env.DISABLE_HMR === 'true'
            ? false
            : { server: httpServer },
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
    console.log(`TaxDesk GST server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
