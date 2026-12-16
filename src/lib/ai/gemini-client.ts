import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ApiErrorResponse } from "@/types/studio";

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  operationName?: string;
}

export interface ApiErrorPayload extends ApiErrorResponse {
  retryable: boolean;
  code?: string;
}

export class GeminiApiError extends Error {
  public readonly status: number;
  public readonly retryable: boolean;
  public readonly code: string;
  public readonly details?: string;

  constructor(params: {
    message: string;
    status: number;
    retryable: boolean;
    code: string;
    details?: string;
    cause?: unknown;
  }) {
    super(params.message, params.cause ? { cause: params.cause } : undefined);
    this.name = "GeminiApiError";
    this.status = params.status;
    this.retryable = params.retryable;
    this.code = params.code;
    this.details = params.details;
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

/**
 * Reads and validates `GEMINI_API_KEY` from the server environment.
 * Throws a structured HTTP 503 GeminiApiError if missing so the UI
 * can render a clear configuration banner instead of an unhandled crash.
 */
export function getGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError({
      message:
        "GEMINI_API_KEY is not configured. Please add GEMINI_API_KEY to your .env.local file and restart the server.",
      status: 503,
      retryable: false,
      code: "MISSING_API_KEY",
      details:
        "Required environment variable GEMINI_API_KEY is missing or empty.",
    });
  }
  return apiKey;
}

/**
 * Returns a configured GoogleGenAI client initialized from `process.env.GEMINI_API_KEY`.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export function getTextModel(): string {
  return process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-2.5-flash";
}

export function getImageModel(): string {
  return process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-2.5-flash-image";
}

export function getVideoModel(): string {
  return process.env.VEO_VIDEO_MODEL?.trim() || "veo-3.0-generate-001";
}

function getNumericStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as Record<string, unknown>;
  for (const key of ["status", "statusCode", "httpStatusCode", "code"]) {
    const val = record[key];
    if (typeof val === "number" && val >= 100 && val < 600) {
      return val;
    }
  }
  if (record.response && typeof record.response === "object") {
    const resp = record.response as Record<string, unknown>;
    if (typeof resp.status === "number") return resp.status;
  }
  return undefined;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message || err.name;
  }
  if (typeof err === "string") {
    return err;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return "Unknown error";
  }
}

export function isRetryableError(err: unknown): boolean {
  if (err instanceof GeminiApiError) {
    return err.retryable;
  }
  if (err instanceof ZodError) {
    return false;
  }

  const status = getNumericStatus(err);
  if (status === 429 || status === 503 || status === 502 || status === 504) {
    return true;
  }
  if (status && status >= 400 && status < 500) {
    return false;
  }

  const msg = extractErrorMessage(err).toUpperCase();
  return (
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("RATE_LIMIT") ||
    msg.includes("TOO MANY REQUESTS") ||
    msg.includes("OVERLOADED") ||
    msg.includes("429") ||
    msg.includes("503") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("FETCH FAILED") ||
    msg.includes("SOCKET HANG UP")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retries an async operation using exponential backoff with full jitter
 * for transient rate-limit and availability errors (429, 503, RESOURCE_EXHAUSTED, UNAVAILABLE).
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 1200;
  const maxDelayMs = options.maxDelayMs ?? 15000;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isRetryableError(err)) {
        throw err;
      }

      const expDelay = Math.min(
        maxDelayMs,
        baseDelayMs * Math.pow(2, attempt - 1)
      );
      const jitter = Math.floor(Math.random() * Math.max(250, expDelay * 0.35));
      const delayMs = expDelay + jitter;
      await sleep(delayMs);
    }
  }

  throw lastError;
}

/**
 * Extracts and parses JSON from an LLM response, stripping markdown code fences
 * or surrounding prose when present.
 */
export function extractJson<T>(text: string): T {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new GeminiApiError({
      message: "AI model returned an empty response while JSON was expected.",
      status: 500,
      retryable: true,
      code: "EMPTY_JSON_RESPONSE",
    });
  }

  // Strip ```json ... ``` or ``` ... ``` fences if present.
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    // Attempt balanced object/array extraction from surrounding commentary.
    const firstObj = candidate.indexOf("{");
    const lastObj = candidate.lastIndexOf("}");
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(candidate.slice(firstObj, lastObj + 1)) as T;
      } catch {
        // Fall through to array extraction
      }
    }

    const firstArr = candidate.indexOf("[");
    const lastArr = candidate.lastIndexOf("]");
    if (firstArr !== -1 && lastArr > firstArr) {
      try {
        return JSON.parse(candidate.slice(firstArr, lastArr + 1)) as T;
      } catch {
        // Fall through to structured error
      }
    }

    throw new GeminiApiError({
      message: "Failed to parse structured JSON from AI response.",
      status: 500,
      retryable: true,
      code: "INVALID_JSON_RESPONSE",
      details: candidate.slice(0, 400),
    });
  }
}

/**
 * Extracts text content from a GenerateContentResponse.
 */
export function extractTextFromResponse(
  response: GenerateContentResponse
): string {
  if (typeof response.text === "string" && response.text.trim().length > 0) {
    return response.text;
  }
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const textParts = parts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .filter(Boolean);
  return textParts.join("\n").trim();
}

/**
 * Extracts the first generated inline image from a GenerateContentResponse.
 */
export function extractImageFromResponse(response: GenerateContentResponse): {
  buffer: Buffer;
  mimeType: string;
  textNote?: string;
} {
  const candidate = response.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  let textNote = "";

  for (const part of parts) {
    if (part.inlineData?.data) {
      return {
        buffer: Buffer.from(part.inlineData.data, "base64"),
        mimeType: part.inlineData.mimeType || "image/png",
      };
    }
    if (typeof part.text === "string" && part.text.trim()) {
      textNote = textNote ? `${textNote}\n${part.text.trim()}` : part.text.trim();
    }
  }

  const finishReason = candidate?.finishReason;
  const blockReason = response.promptFeedback?.blockReason;
  const detailPieces = [
    blockReason ? `promptFeedback.blockReason=${blockReason}` : null,
    finishReason ? `finishReason=${finishReason}` : null,
    textNote ? `modelText=${textNote.slice(0, 300)}` : null,
  ].filter(Boolean);

  throw new GeminiApiError({
    message:
      "The image generation model did not return an image. Please adjust the prompt or try again.",
    status: 500,
    retryable: true,
    code: "NO_IMAGE_GENERATED",
    details: detailPieces.join(" | ") || undefined,
  });
}

/**
 * Converts a Web File from FormData into a Gemini inlineData part.
 */
export async function fileToInlineData(
  file: File,
  fieldName = "image"
): Promise<{
  inlineData: { data: string; mimeType: string };
  buffer: Buffer;
  mimeType: string;
}> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new GeminiApiError({
      message: `Missing required image file "${fieldName}".`,
      status: 400,
      retryable: false,
      code: "MISSING_FILE",
    });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length === 0) {
    throw new GeminiApiError({
      message: `Uploaded file "${fieldName}" is empty.`,
      status: 400,
      retryable: false,
      code: "EMPTY_FILE",
    });
  }

  const mimeType = detectImageMimeType(buffer, file.type);

  return {
    inlineData: {
      data: buffer.toString("base64"),
      mimeType,
    },
    buffer,
    mimeType,
  };
}

function detectImageMimeType(buffer: Buffer, declaredType?: string): string {
  const normalized = declaredType?.trim().toLowerCase();
  if (
    normalized === "image/png" ||
    normalized === "image/jpeg" ||
    normalized === "image/webp" ||
    normalized === "image/gif"
  ) {
    return normalized;
  }

  // Magic-byte sniffing fallback when browsers omit or mislabel MIME type.
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return "image/png";
}

/**
 * Checks if a string contains non-ASCII characters (e.g. Traditional Chinese)
 * that should be translated into pure English before calling image/video models.
 */
export function containsNonAscii(text: string): boolean {
  return /[^\x00-\x7F]/.test(text);
}

/**
 * Maps any thrown error (GeminiApiError, ZodError, @google/genai SDK errors,
 * rate limits, network errors) into a structured NextResponse<ApiErrorPayload>.
 */
export function errorToApiResponse(
  err: unknown
): NextResponse<ApiErrorPayload> {
  if (err instanceof GeminiApiError) {
    return NextResponse.json<ApiErrorPayload>(
      {
        error: err.message,
        ...(err.details ? { details: err.details } : {}),
        retryable: err.retryable,
        code: err.code,
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    const details = err.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    return NextResponse.json<ApiErrorPayload>(
      {
        error: "Invalid request parameters.",
        details,
        retryable: false,
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  const rawMessage = extractErrorMessage(err);
  const upper = rawMessage.toUpperCase();
  const numericStatus = getNumericStatus(err);

  // Rate limit / quota exhaustion -> 429
  if (
    numericStatus === 429 ||
    upper.includes("RESOURCE_EXHAUSTED") ||
    upper.includes("TOO MANY REQUESTS") ||
    upper.includes("RATE_LIMIT")
  ) {
    return NextResponse.json<ApiErrorPayload>(
      {
        error:
          "Google AI rate limit or quota reached. Please wait a moment and retry.",
        details: rawMessage,
        retryable: true,
        code: "RATE_LIMITED",
      },
      { status: 429 }
    );
  }

  // Service unavailable / transient upstream outage -> 503
  if (
    numericStatus === 503 ||
    numericStatus === 502 ||
    numericStatus === 504 ||
    upper.includes("UNAVAILABLE") ||
    upper.includes("OVERLOADED") ||
    upper.includes("ECONNRESET") ||
    upper.includes("ETIMEDOUT") ||
    upper.includes("FETCH FAILED")
  ) {
    return NextResponse.json<ApiErrorPayload>(
      {
        error:
          "Google AI service is temporarily unavailable. Please retry shortly.",
        details: rawMessage,
        retryable: true,
        code: "SERVICE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  // Invalid API key / auth failure -> 503 actionable configuration error
  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    upper.includes("API_KEY_INVALID") ||
    upper.includes("API KEY NOT VALID") ||
    upper.includes("PERMISSION_DENIED")
  ) {
    return NextResponse.json<ApiErrorPayload>(
      {
        error:
          "Google AI authentication failed. Please verify your GEMINI_API_KEY and enabled API permissions.",
        details: rawMessage,
        retryable: false,
        code: "AUTH_ERROR",
      },
      { status: 503 }
    );
  }

  // Bad request / invalid argument -> 400
  if (numericStatus === 400 || upper.includes("INVALID_ARGUMENT")) {
    return NextResponse.json<ApiErrorPayload>(
      {
        error: "The request could not be processed by Google AI.",
        details: rawMessage,
        retryable: false,
        code: "BAD_REQUEST",
      },
      { status: 400 }
    );
  }

  // Default internal error -> 500
  return NextResponse.json<ApiErrorPayload>(
    {
      error: "An unexpected error occurred while calling Google AI.",
      details: rawMessage,
      retryable: false,
      code: "INTERNAL_ERROR",
    },
    { status: 500 }
  );
}
