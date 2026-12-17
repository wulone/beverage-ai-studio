import { NextResponse } from "next/server";
import { getDriveAuthStatus, type DriveAuthStatus } from "@/lib/drive/client";

export const runtime = "nodejs";

/**
 * GET /api/auth/google/status
 * Reports whether Personal Google Drive OAuth 2.0 is connected (never exposes secrets).
 */
export async function GET() {
  const status: DriveAuthStatus = getDriveAuthStatus();
  return NextResponse.json<DriveAuthStatus>(status, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
