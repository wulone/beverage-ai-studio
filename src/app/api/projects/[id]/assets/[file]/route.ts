import fs from "fs";
import { Readable } from "stream";
import { NextRequest, NextResponse } from "next/server";
import type { ApiErrorResponse } from "@/types/studio";
import { resolveSavedProjectAssetPath } from "@/lib/projects/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

interface AssetRouteContext {
  params: Promise<{ id: string; file: string }>;
}

/**
 * GET /api/projects/[id]/assets/[file]
 * Streams saved binary assets (thumbnails, 4K PNGs, 5s HD MP4s) directly from
 * data/saved-projects/[id]/ with Range support for smooth MP4 playback.
 */
export async function GET(req: NextRequest, context: AssetRouteContext) {
  try {
    const { id, file } = await context.params;
    const resolved = await resolveSavedProjectAssetPath(id, file);

    if (!resolved) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Project asset not found." },
        { status: 404 }
      );
    }

    const { filePath, size, mimeType } = resolved;
    const rangeHeader = req.headers.get("range");

    if (rangeHeader && rangeHeader.startsWith("bytes=")) {
      const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
      const start = Number.parseInt(rawStart, 10);
      const end = rawEnd ? Number.parseInt(rawEnd, 10) : size - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= size ||
        start > end
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${size}` },
        });
      }

      const chunkSize = end - start + 1;
      const nodeStream = fs.createReadStream(filePath, { start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          "Content-Type": mimeType,
          "Content-Length": String(chunkSize),
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const nodeStream = fs.createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(size),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to stream project asset.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to read project asset.", details: message },
      { status: 500 }
    );
  }
}
