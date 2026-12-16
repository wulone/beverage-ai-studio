import { NextRequest, NextResponse } from "next/server";
import type { RemoveBgResponse } from "@/types/studio";
import {
  GeminiApiError,
  errorToApiResponse,
  extractImageFromResponse,
  fileToInlineData,
  getGeminiClient,
  getImageModel,
  withRetry,
} from "@/lib/ai/gemini-client";
import { removeChromaBackgroundTo4kPng } from "@/lib/ai/image-utils";
import { buildCutoutPrompt } from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const imageEntry = formData.get("image");

    if (!(imageEntry instanceof File)) {
      throw new GeminiApiError({
        message: 'Missing required "image" file in multipart/form-data.',
        status: 400,
        retryable: false,
        code: "MISSING_IMAGE",
      });
    }

    const { inlineData } = await fileToInlineData(imageEntry, "image");
    const promptUsedEn = buildCutoutPrompt();
    const ai = getGeminiClient();
    const model = getImageModel();

    const response = await withRetry(
      () =>
        ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [{ inlineData }, { text: promptUsedEn }],
            },
          ],
          config: {
            responseModalities: ["IMAGE", "TEXT"],
          },
        }),
      { operationName: "remove-bg" }
    );

    const extracted = extractImageFromResponse(response);
    const processed = await removeChromaBackgroundTo4kPng(extracted.buffer);

    const payload: RemoveBgResponse = {
      imageBase64: processed.buffer.toString("base64"),
      mimeType: processed.mimeType,
      width: processed.width,
      height: processed.height,
      promptUsedEn,
    };

    return NextResponse.json<RemoveBgResponse>(payload, { status: 200 });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
