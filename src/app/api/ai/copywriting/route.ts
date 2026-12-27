import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { CopywritingRequest, CopywritingResponse } from "@/types/studio";
import {
  GeminiApiError,
  errorToApiResponse,
  extractJson,
  extractTextFromResponse,
  getGeminiClient,
  getTextModelCandidates,
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import { buildCopywritingPrompt } from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const CopywritingRequestSchema = z
  .object({
    apiMode: z.enum(["free", "paid"]).optional(),
    mode: z.enum(["translate", "generate"]),
    drinkName: z.string().default(""),
    ingredients: z.string().default(""),
    atmosphereEn: z.string().default(""),
    copyInputZhTW: z.string().optional(),
    productCategory: z.enum(["auto", "beverage", "snack"]).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.mode === "translate" &&
      (!data.copyInputZhTW || data.copyInputZhTW.trim().length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["copyInputZhTW"],
        message: "copyInputZhTW is required when mode is 'translate'.",
      });
    }
  });

const CopywritingOutputSchema = z.object({
  bilingualCopy: z.object({
    en: z.string().min(1),
    es: z.string().min(1),
    zhTW: z.string().min(1),
    reasoningEn: z.string().optional(),
    reasoningEs: z.string().optional(),
    reasoningZhTW: z.string().optional(),
    socialCaptionEn: z.string().optional(),
    socialCaptionEs: z.string().optional(),
    socialCaptionZhTW: z.string().optional(),
  }),
});

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new GeminiApiError({
        message: "Request body must be valid JSON.",
        status: 400,
        retryable: false,
        code: "INVALID_JSON_BODY",
      });
    }

    const parsedInput = CopywritingRequestSchema.parse(rawBody);
    const apiMode = resolveApiModeFromRequest(req, parsedInput.apiMode);
    const validated: CopywritingRequest = parsedInput;
    const promptText = buildCopywritingPrompt(validated);

    const ai = getGeminiClient(apiMode);

    const { result: response } = await withModelFallback(
      getTextModelCandidates(apiMode),
      (model) =>
        ai.models.generateContent({
          model,
          contents: promptText,
          config: {
            responseMimeType: "application/json",
            temperature: validated.mode === "translate" ? 0.45 : 0.75,
          },
        }),
      { operationName: "copywriting" }
    );

    const rawText = extractTextFromResponse(response);
    const parsed = CopywritingOutputSchema.parse(extractJson<unknown>(rawText));

    const payload: CopywritingResponse = {
      bilingualCopy: parsed.bilingualCopy,
    };

    return NextResponse.json<CopywritingResponse>(payload, { status: 200 });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
