import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  COPY_BANK_FIELDS,
  buildTrilingualSyncPrompt,
  getTargetCopyLangs,
  type CopyBankField,
  type CopyBankLang,
  type PartialCopyFieldMap,
  type SyncAnnouncementCopyResponse,
} from "@/lib/announcement/sync-copy-prompt";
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

export const runtime = "nodejs";
export const maxDuration = 45;

const PartialFieldsSchema = z.object({
  headline: z.string().optional(),
  ribbon: z.string().optional(),
  details: z.string().optional(),
  footer: z.string().optional(),
});

const SyncCopyRequestSchema = z.object({
  apiMode: z.enum(["free", "paid"]).optional(),
  sourceLang: z.enum(["en", "es", "zh-TW"]),
  fields: PartialFieldsSchema,
  context: PartialFieldsSchema.optional(),
});

const SyncCopyModelOutputSchema = z.object({
  translations: z.record(z.string(), PartialFieldsSchema),
});

/**
 * POST /api/announcement/sync-copy
 * Uses Gemini (free or paid tier based on `apiMode`) to translate edited
 * Trilingual Poster Copy Bank fields from one source language (`en`, `es`, or `zh-TW`)
 * into the other two languages with natural US-hospitality storefront phrasing.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsedReq = SyncCopyRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      throw new GeminiApiError({
        message:
          parsedReq.error.issues[0]?.message ||
          "Invalid trilingual copy sync request payload.",
        status: 400,
        retryable: false,
        code: "INVALID_REQUEST",
      });
    }

    const { sourceLang, fields, context } = parsedReq.data;
    const apiMode = resolveApiModeFromRequest(req, parsedReq.data.apiMode);

    const syncedFields: CopyBankField[] = COPY_BANK_FIELDS.filter(
      (key) => typeof fields[key] === "string"
    );

    if (syncedFields.length === 0) {
      throw new GeminiApiError({
        message: "At least one edited field must be provided for translation sync.",
        status: 400,
        retryable: false,
        code: "EMPTY_FIELDS",
      });
    }

    const targetLangs = getTargetCopyLangs(sourceLang);
    const nonEmptyFields: PartialCopyFieldMap = {};
    for (const key of syncedFields) {
      const val = (fields[key] ?? "").trim();
      if (val.length > 0) {
        nonEmptyFields[key] = fields[key] as string;
      }
    }

    // Fast path: if all edited fields were cleared to empty strings, clear targets directly without calling Gemini
    if (Object.keys(nonEmptyFields).length === 0) {
      const emptyTranslations: Partial<Record<CopyBankLang, PartialCopyFieldMap>> = {};
      for (const tl of targetLangs) {
        const map: PartialCopyFieldMap = {};
        for (const key of syncedFields) {
          map[key] = "";
        }
        emptyTranslations[tl] = map;
      }
      return NextResponse.json<SyncAnnouncementCopyResponse>(
        {
          sourceLang,
          syncedFields,
          translations: emptyTranslations,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const prompt = buildTrilingualSyncPrompt({
      sourceLang,
      fields: nonEmptyFields,
      context,
    });

    const ai = getGeminiClient(apiMode);
    const { result: response } = await withModelFallback(
      getTextModelCandidates(apiMode),
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        }),
      { operationName: "announcement-sync-copy" }
    );

    const parsedModel = SyncCopyModelOutputSchema.parse(
      extractJson<unknown>(extractTextFromResponse(response))
    );

    const normalizedTranslations: Partial<
      Record<CopyBankLang, PartialCopyFieldMap>
    > = {};

    for (const tl of targetLangs) {
      const rawLangObj =
        parsedModel.translations[tl] ??
        (tl === "zh-TW" ? parsedModel.translations["zhTW"] : undefined) ??
        {};
      const fieldMap: PartialCopyFieldMap = {};
      for (const key of syncedFields) {
        if ((fields[key] ?? "").trim().length === 0) {
          fieldMap[key] = "";
        } else if (typeof rawLangObj[key] === "string") {
          fieldMap[key] = (rawLangObj[key] as string).trim();
        }
      }
      normalizedTranslations[tl] = fieldMap;
    }

    const payload: SyncAnnouncementCopyResponse = {
      sourceLang,
      syncedFields,
      translations: normalizedTranslations,
    };

    return NextResponse.json<SyncAnnouncementCopyResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
