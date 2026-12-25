import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_SCOPES,
  createGoogleOAuth2Client,
} from "@/lib/drive/client";

export const runtime = "nodejs";

function getPublicOrigin(req: NextRequest): string {
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return req.nextUrl.origin;
}

/**
 * GET /api/auth/google
 * Redirects the user to Google's OAuth 2.0 consent screen requesting offline
 * access (`access_type=offline`, `prompt=consent`) for personal Google Drive uploads.
 */
export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const fallbackRedirectUri = `${origin}/api/auth/google/callback`;
  const modeParam =
    req.nextUrl.searchParams.get("mode") === "announcement"
      ? "announcement"
      : "beverage";

  try {
    const oauth2Client = createGoogleOAuth2Client(fallbackRedirectUri);
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: "offline",
      prompt: "select_account consent",
      scope: GOOGLE_OAUTH_SCOPES,
      include_granted_scopes: true,
      state: modeParam,
    });

    return NextResponse.redirect(authUrl);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Google OAuth 2.0 is not configured.";
    const redirectBack = new URL("/", origin);
    if (modeParam === "announcement") {
      redirectBack.searchParams.set("mode", "announcement");
    } else {
      redirectBack.searchParams.set("step", "7");
    }
    redirectBack.searchParams.set("drive_error", message);
    return NextResponse.redirect(redirectBack);
  }
}
