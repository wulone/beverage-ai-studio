import { NextRequest, NextResponse } from "next/server";
import {
  deleteCustomBrandMotif,
  isValidCustomMotifId,
} from "@/lib/brand/custom-motifs-storage";
import type { ApiErrorResponse } from "@/types/studio";

export const runtime = "nodejs";

/**
 * DELETE /api/brand-motifs/[id]
 * Removes a user pre-built featured illustration element from the VPS library.
 */
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const decodedId = decodeURIComponent(rawId);

    if (!isValidCustomMotifId(decodedId)) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Invalid featured element ID." },
        { status: 400 }
      );
    }

    const deleted = await deleteCustomBrandMotif(decodedId);
    if (!deleted) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Featured element not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id: decodedId }, { status: 200 });
  } catch (err) {
    const details =
      err instanceof Error ? err.message : "Failed to delete featured element.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to delete featured element.", details },
      { status: 500 }
    );
  }
}
