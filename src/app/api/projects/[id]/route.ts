import { NextRequest, NextResponse } from "next/server";
import type {
  ApiErrorResponse,
  DeleteProjectResponse,
  SavedProjectDetailResponse,
} from "@/types/studio";
import {
  deleteSavedProject,
  getSavedProjectDetail,
  isValidProjectId,
} from "@/lib/projects/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/projects/[id]
 * Returns full saved metadata and asset URLs for restoring a project into IndexedDB.
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Invalid project ID." },
        { status: 400 }
      );
    }

    const detail = await getSavedProjectDetail(id);
    if (!detail) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Saved project not found." },
        { status: 404 }
      );
    }

    return NextResponse.json<SavedProjectDetailResponse>(detail, {
      status: 200,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load project.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to load saved project.", details: message },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/projects/[id]
 * Recursively deletes data/saved-projects/[id]/ from disk.
 */
export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Invalid project ID." },
        { status: 400 }
      );
    }

    const deleted = await deleteSavedProject(id);
    if (!deleted) {
      return NextResponse.json<ApiErrorResponse>(
        { error: "Saved project not found." },
        { status: 404 }
      );
    }

    return NextResponse.json<DeleteProjectResponse>(
      { deleted: true, id },
      { status: 200 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete project.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to delete saved project.", details: message },
      { status: 500 }
    );
  }
}
