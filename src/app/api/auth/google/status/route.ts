import { NextResponse } from "next/server";
import {
  getVerifiedDriveAuthStatus,
  type DriveAuthStatus,
} from "@/lib/drive/client";

export const runtime = "nodejs";

/**
 * GET /api/auth/google/status
 * Reports whether Personal Google Drive OAuth 2.0 is connected and live-verifies
 * that the stored refresh token has not expired/revoked (`invalid_grant`).
 */
export async function GET() {
  const status: DriveAuthStatus = await getVerifiedDriveAuthStatus();
  return NextResponse.json<DriveAuthStatus>(status, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
