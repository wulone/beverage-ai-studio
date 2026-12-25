import { NextRequest, NextResponse } from "next/server";
import {
  createGoogleOAuth2Client,
  invalidateDriveTokenHealthCache,
} from "@/lib/drive/client";
import { getRuntimeEnv, upsertEnvLocalValue } from "@/lib/drive/oauth-env";

export const runtime = "nodejs";

function resolveAppOrigin(req: NextRequest): string {
  const configuredRedirect = getRuntimeEnv("GOOGLE_REDIRECT_URI");
  if (configuredRedirect) {
    try {
      return new URL(configuredRedirect).origin;
    } catch {
      // Fall through to header/request origin
    }
  }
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
 * GET /api/auth/google/callback
 * Exchanges the Google OAuth 2.0 authorization code for tokens, writes
 * `GOOGLE_REFRESH_TOKEN` (and cached `GOOGLE_ACCESS_TOKEN` / expiry) to `.env.local`
 * AND updates `process.env` immediately in memory (zero restart needed), then
 * redirects back to the originating mode with `?drive_connected=true`.
 */
export async function GET(req: NextRequest) {
  const appOrigin = resolveAppOrigin(req);
  const errorParam = req.nextUrl.searchParams.get("error");
  const code = req.nextUrl.searchParams.get("code");
  const isAnnouncement = req.nextUrl.searchParams.get("state") === "announcement";

  const redirectWithError = (message: string) => {
    const target = new URL("/", appOrigin);
    if (isAnnouncement) {
      target.searchParams.set("mode", "announcement");
    } else {
      target.searchParams.set("step", "7");
    }
    target.searchParams.set("drive_error", message);
    return NextResponse.redirect(target);
  };

  if (errorParam) {
    return redirectWithError(`Google authorization declined: ${errorParam}`);
  }

  if (!code) {
    return redirectWithError("Missing OAuth authorization code from Google.");
  }

  try {
    const fallbackRedirectUri = `${appOrigin}/api/auth/google/callback`;
    const oauth2Client = createGoogleOAuth2Client(fallbackRedirectUri);
    const { tokens } = await oauth2Client.getToken(code);

    const newRefreshToken = tokens.refresh_token?.trim();
    const newAccessToken = tokens.access_token?.trim();
    const newExpiryDate =
      typeof tokens.expiry_date === "number" && Number.isFinite(tokens.expiry_date)
        ? tokens.expiry_date
        : Date.now() + 50 * 60_000;

    if (!newRefreshToken && !newAccessToken) {
      return redirectWithError(
        "Google did not return valid OAuth tokens. Please revoke app access in your Google Account permissions and reconnect."
      );
    }

    // Persist to .env.local AND update process.env immediately (no restart required).
    if (newRefreshToken) {
      upsertEnvLocalValue("GOOGLE_REFRESH_TOKEN", newRefreshToken);
    }
    if (newAccessToken) {
      upsertEnvLocalValue("GOOGLE_ACCESS_TOKEN", newAccessToken);
      upsertEnvLocalValue("GOOGLE_ACCESS_TOKEN_EXPIRY", String(newExpiryDate));
    }
    invalidateDriveTokenHealthCache();

    const successUrl = new URL("/", appOrigin);
    if (isAnnouncement) {
      successUrl.searchParams.set("mode", "announcement");
    } else {
      successUrl.searchParams.set("step", "7");
    }
    successUrl.searchParams.set("drive_connected", "true");
    return NextResponse.redirect(successUrl);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to exchange Google OAuth authorization code.";
    return redirectWithError(message);
  }
}
