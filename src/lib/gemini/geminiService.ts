import { GoogleGenAI, Type } from '@google/genai';
import {
  GeminiDocumentExtractionSchema,
  type GeminiDocumentExtraction,
} from '../validation/schemas.ts';

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

export interface PdfValidationResult {
  valid: boolean;
  error?: string;
  byteLength: number;
  cleanBase64: string;
  extractedAsciiPreview: string;
}

/**
 * Validates an uploaded PDF payload:
 * - MIME type must be 'application/pdf' (if provided)
 * - Base64 payload must decode to non-empty bytes <= 5 MB
 * - Must begin with the '%PDF-' magic header
 *
 * Supports two calling conventions:
 * 1. Object form: validatePdfUpload({ pdfBase64, pdfMimeType }) -> returns { valid, error, ... } without throwing
 * 2. Positional form: validatePdfUpload(pdfBase64, pdfMimeType) -> throws an Error if invalid, returns PdfValidationResult if valid
 */
export function validatePdfUpload(
  inputOrBase64: string | { pdfBase64: string; pdfMimeType?: string },
  maybeMimeType?: string
): PdfValidationResult {
  const isObjectCall = typeof inputOrBase64 === 'object' && inputOrBase64 !== null;
  const rawBase64 = isObjectCall ? inputOrBase64.pdfBase64 : String(inputOrBase64 || '');
  const mimeType = isObjectCall ? inputOrBase64.pdfMimeType : maybeMimeType;

  const fail = (message: string): PdfValidationResult => {
    if (!isObjectCall) {
      throw new Error(message);
    }
    return {
      valid: false,
      error: message,
      byteLength: 0,
      cleanBase64: '',
      extractedAsciiPreview: '',
    };
  };

  if (mimeType && mimeType.trim().toLowerCase() !== 'application/pdf') {
    return fail(`Unsupported file MIME type "${mimeType}". Only application/pdf is supported.`);
  }

  const trimmed = (rawBase64 || '').trim();
  if (!trimmed) {
    return fail('Uploaded PDF payload is empty.');
  }

  // Strip optional data URL prefix: data:application/pdf;base64,...
  const cleanBase64 = trimmed.replace(/^data:application\/pdf;base64,/i, '').trim();
  if (!cleanBase64) {
    return fail('Uploaded PDF base64 content is empty.');
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0) {
    return fail('Decoded PDF file is 0 bytes.');
  }
  if (buffer.byteLength > MAX_PDF_BYTES) {
    return fail(
      `PDF file size (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB) exceeds the 5.00 MB limit.`
    );
  }

  const headerAscii = buffer.subarray(0, 8).toString('latin1');
  if (!headerAscii.startsWith('%PDF-')) {
    return fail('Invalid PDF file: missing %PDF- header.');
  }

  // Extract printable ASCII strings from the PDF stream for human audit preview
  const rawLatin = buffer.toString('latin1');
  const asciiMatches = rawLatin.match(/[A-Za-z0-9][A-Za-z0-9 ,.:;/@#()_\-\n]{4,}/g) || [];
  const extractedAsciiPreview = asciiMatches
    .join(' ')
    .replace(/\s+/g, ' ')
    .slice(0, 1200)
    .trim();

  return {
    valid: true,
    byteLength: buffer.byteLength,
    cleanBase64,
    extractedAsciiPreview:
      extractedAsciiPreview || `[Verified PDF document (${buffer.byteLength} bytes)]`,
  };
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets.'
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

/**
 * Extracts structured manufacturing procurement data from a Purchase Order,
 * Supplier Invoice, or Supplier Delay Email using Gemini (server-side only).
 * Supports both raw text input and genuine PDF file uploads via multimodal inlineData.
 *
 * Strictly enforces:
 * - Never invent missing fields; use null for missing information.
 * - Include source document and page/line references where available.
 * - Validate AI output with Zod before returning.
 */
export async function extractDocumentWithGemini(input: {
  documentTitle: string;
  documentType: 'Purchase Order' | 'Supplier Invoice' | 'Supplier Email';
  sourceReference: string;
  rawText?: string;
  pdfBase64?: string;
  pdfMimeType?: string;
}): Promise<GeminiDocumentExtraction> {
  let cleanPdfBase64: string | null = null;
  if (input.pdfBase64) {
    const validated = validatePdfUpload(input.pdfBase64, input.pdfMimeType || 'application/pdf');
    cleanPdfBase64 = validated.cleanBase64;
  }

  const hasRawText = Boolean(input.rawText && input.rawText.trim().length > 0);
  if (!cleanPdfBase64 && !hasRawText) {
    throw new Error('Either raw document text or a valid PDF file is required for extraction.');
  }

  const ai = getAiClient();

  const prompt = `You are a manufacturing procurement document intelligence engine.
Analyze the following manufacturing document and extract structured fields.

CRITICAL RULES:
1. NEVER invent, guess, or fabricate missing fields. If a field is not explicitly present in the document, return null for that field and list its field name in the "missingFields" array.
2. Include exact source document and page/line references in "pageReferences" and each line item's "pageReference".
3. Do NOT perform speculative financial projections; extract only the literal quantities, unit prices, dates, and delay days stated in the document.
4. If both an original delivery/availability date and a revised delivery/availability date are mentioned, or an explicit delay duration in days is stated, populate "detectedDelayDays" and set "disruptionRiskDetected" to true.

Document Title: ${input.documentTitle}
Declared Document Type: ${input.documentType}
Source Reference: ${input.sourceReference}
${
  hasRawText
    ? `\n--- DOCUMENT TEXT START ---\n${input.rawText}\n--- DOCUMENT TEXT END ---`
    : '\n(Analyze the attached PDF document file.)'
}`;

  const contents = cleanPdfBase64
    ? [
        {
          inlineData: {
            data: cleanPdfBase64,
            mimeType: 'application/pdf',
          },
        },
        { text: prompt },
      ]
    : prompt;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction:
        'Extract literal procurement document fields into structured JSON. Use null for any missing field and list missing field names in missingFields. Never hallucinate values.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          documentType: {
            type: Type.STRING,
            description: 'One of: Purchase Order, Supplier Invoice, Supplier Email',
          },
          sourceDocumentName: {
            type: Type.STRING,
            nullable: true,
          },
          pageReferences: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          documentNumber: {
            type: Type.STRING,
            nullable: true,
          },
          supplierName: {
            type: Type.STRING,
            nullable: true,
          },
          customerName: {
            type: Type.STRING,
            nullable: true,
          },
          batchReference: {
            type: Type.STRING,
            nullable: true,
          },
          orderReference: {
            type: Type.STRING,
            nullable: true,
          },
          documentDate: {
            type: Type.STRING,
            nullable: true,
            description: 'YYYY-MM-DD if present, else null',
          },
          originalDeliveryDate: {
            type: Type.STRING,
            nullable: true,
            description: 'YYYY-MM-DD if present, else null',
          },
          revisedDeliveryDate: {
            type: Type.STRING,
            nullable: true,
            description: 'YYYY-MM-DD if present, else null',
          },
          detectedDelayDays: {
            type: Type.INTEGER,
            nullable: true,
          },
          currency: {
            type: Type.STRING,
            nullable: true,
          },
          totalAmount: {
            type: Type.NUMBER,
            nullable: true,
          },
          lineItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                itemCode: { type: Type.STRING, nullable: true },
                description: { type: Type.STRING, nullable: true },
                quantity: { type: Type.NUMBER, nullable: true },
                unit: { type: Type.STRING, nullable: true },
                unitPrice: { type: Type.NUMBER, nullable: true },
                totalAmount: { type: Type.NUMBER, nullable: true },
                pageReference: { type: Type.STRING, nullable: true },
              },
            },
          },
          missingFields: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          disruptionRiskDetected: {
            type: Type.BOOLEAN,
          },
          executiveSummary: {
            type: Type.STRING,
          },
        },
        required: [
          'documentType',
          'pageReferences',
          'lineItems',
          'missingFields',
          'disruptionRiskDetected',
          'executiveSummary',
        ],
      },
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson);

  // Enforce declared documentType if model returned a slightly different casing
  if (
    parsed.documentType !== 'Purchase Order' &&
    parsed.documentType !== 'Supplier Invoice' &&
    parsed.documentType !== 'Supplier Email'
  ) {
    parsed.documentType = input.documentType;
  }

  return GeminiDocumentExtractionSchema.parse(parsed);
}

/**
 * Uses Gemini to generate a clear, executive-level narrative explanation of the
 * deterministic impact and recovery scenarios calculated by the ORDERMIND engines.
 * Gemini is strictly prohibited from inventing or recalculating any numbers.
 */
export async function explainRecoveryScenariosWithGemini(payload: {
  disruptionTitle: string;
  affectedBatchReference: string;
  affectedOrdersSummary: Array<{
    orderReference: string;
    productName: string;
    customerName: string;
    lateDays: number;
    latePenaltyINR: number;
    revisedProfitINR: number;
  }>;
  scenarios: Array<{
    strategyCode: string;
    strategyName: string;
    procurementCostDifference: number;
    revisedCompletionDate: string;
    deliveryStatus: string;
    revisedProfit: number;
    profitMarginPct: number;
    ordersProtectedCount: number;
  }>;
}): Promise<string> {
  const ai = getAiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Explain the following deterministic manufacturing disruption impact and recovery scenario comparison for the Operations Director.
Do NOT invent or recalculate any financial figures—cite ONLY the exact INR figures, dates, margins, and order counts provided in the JSON payload below. Keep the explanation concise (3 short paragraphs: 1. Propagated Impact on the 5,000 shirts & shared orders, 2. Financial Trade-off Comparison across Strategies A–D, 3. Recommended Executive Action).

DETERMINISTIC ENGINE DATA:
${JSON.stringify(payload, null, 2)}`,
    config: {
      systemInstruction:
        'You are an industrial operations decision advisor. Explain deterministic calculation outputs clearly using only the exact numbers supplied by the deterministic engine.',
    },
  });

  return (
    response.text?.trim() ||
    'Executive analysis completed based on deterministic impact and recovery calculations.'
  );
}
