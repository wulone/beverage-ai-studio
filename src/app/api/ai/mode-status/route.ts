import { NextResponse } from "next/server";
import { getApiModeConfigStatus } from "@/lib/ai/gemini-client";

export const runtime = "nodejs";

/**
 * GET /api/ai/mode-status
 * Reports whether GEMINI_API_KEY_FREE and GEMINI_API_KEY_PAID are configured
 * on the server (booleans only — never exposes secret values).
 */
export async function GET() {
  const status = getApiModeConfigStatus();
  return NextResponse.json(status, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
