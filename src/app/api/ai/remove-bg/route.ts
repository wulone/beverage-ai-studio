import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { RemoveBgResponse } from "@/types/studio";
import {
  GeminiApiError,
  containsNonAscii,
  errorToApiResponse,
  extractImageFromResponse,
  extractJson,
  extractTextFromResponse,
  fileToInlineData,
  getGeminiClient,
  getImageModelCandidates,
  getTextModelCandidates,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import { removeChromaBackgroundTo4kPng } from "@/lib/ai/image-utils";
import {
  buildCutoutPrompt,
  buildCutoutRevisionTranslationPrompt,
} from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const CutoutRevisionTranslationSchema = z.object({
  translatedRevisionEn: z.string().default(""),
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const imageEntry = formData.get("image");
    const previousCutoutEntry = formData.get("previousCutout");
    const revisionInstruction = String(
      formData.get("revisionInstruction") ?? ""
    ).trim();
    const revisionNonce = String(formData.get("revisionNonce") ?? "").trim();

    if (!(imageEntry instanceof File)) {
      throw new GeminiApiError({
        message: 'Missing required "image" file in multipart/form-data.',
        status: 400,
        retryable: false,
        code: "MISSING_IMAGE",
      });
    }

    const ai = getGeminiClient();

    // Auto-translate Traditional Chinese (or non-ASCII) cutout revision instructions
    // into crisp English before passing them to the image cutout model.
    let translatedRevisionEn: string | undefined;
    if (revisionInstruction.length > 0) {
      if (containsNonAscii(revisionInstruction)) {
        const { result: translationResponse } = await withModelFallback(
          getTextModelCandidates(),
          (model) =>
            ai.models.generateContent({
              model,
              contents: buildCutoutRevisionTranslationPrompt(revisionInstruction),
              config: {
                responseMimeType: "application/json",
                temperature: 0.2,
              },
            }),
          { operationName: "translate-cutout-revision" }
        );

        const parsed = CutoutRevisionTranslationSchema.parse(
          extractJson<unknown>(extractTextFromResponse(translationResponse))
        );
        translatedRevisionEn =
          parsed.translatedRevisionEn.trim() || revisionInstruction;
      } else {
        translatedRevisionEn = revisionInstruction;
      }
    }

    const { inlineData: rawInlineData } = await fileToInlineData(
      imageEntry,
      "image"
    );

    const hasPreviousCutout =
      previousCutoutEntry instanceof File && previousCutoutEntry.size > 0;
    const previousCutoutData =
      hasPreviousCutout && previousCutoutEntry instanceof File
        ? await fileToInlineData(previousCutoutEntry, "previousCutout")
        : null;

    const isRevisionRun = Boolean(
      translatedRevisionEn || previousCutoutData || revisionNonce
    );

    const promptUsedEn = buildCutoutPrompt({
      revisionInstructionEn: translatedRevisionEn,
      hasPreviousCutout: Boolean(previousCutoutData),
      revisionNonce:
        revisionNonce || (isRevisionRun ? Date.now().toString(36) : undefined),
    });

    const parts: Array<
      { inlineData: { data: string; mimeType: string } } | { text: string }
    > = [{ inlineData: rawInlineData }];

    if (previousCutoutData) {
      parts.push({ inlineData: previousCutoutData.inlineData });
    }
    parts.push({ text: promptUsedEn });

    const { result: response } = await withModelFallback(
      getImageModelCandidates(),
      (model) =>
        ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            responseModalities: ["IMAGE", "TEXT"],
            ...(isRevisionRun ? { temperature: 0.45 } : {}),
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
      ...(translatedRevisionEn ? { translatedRevisionEn } : {}),
    };

    return NextResponse.json<RemoveBgResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
