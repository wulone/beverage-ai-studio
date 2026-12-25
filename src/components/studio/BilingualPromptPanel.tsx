"use client";

import { useState } from "react";
import { Check, Copy, Languages, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import type { BilingualText } from "@/types/studio";

interface BilingualPromptPanelProps {
  title?: string;
  subtitle?: string;
  prompt: BilingualText;
  editableEnglish?: boolean;
  onEnglishChange?: (value: string) => void;
  englishPlaceholder?: string;
}

export function BilingualPromptPanel({
  title,
  subtitle,
  prompt,
  editableEnglish = false,
  onEnglishChange,
  englishPlaceholder,
}: BilingualPromptPanelProps) {
  const { tx } = useUiLocale();
  const [copied, setCopied] = useState(false);

  const resolvedTitle =
    title ?? tx("雙語提示詞透明檢視", "Bilingual Prompt Transparency");
  const resolvedSubtitle =
    subtitle ??
    tx(
      "左側繁體中文供創意審閱參考；實際送往 AI 繪圖與影音引擎的僅為右側純英文提示詞。",
      "Traditional Chinese is provided for creative review. Only the English payload is transmitted to the AI rendering engine."
    );
  const resolvedPlaceholder =
    englishPlaceholder ??
    tx(
      "在此輸入或微調要傳送給 AI 引擎的英文提示詞…",
      "Enter or refine the English prompt sent to the AI engine..."
    );

  const handleCopyEnglish = async () => {
    try {
      await navigator.clipboard.writeText(prompt.en);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <Card className="gap-4 border-border/80 bg-card/85 py-4 shadow-xs">
      <CardHeader className="px-5 pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Languages className="size-4 text-amber-500" />
            <CardTitle className="text-sm font-semibold">
              {resolvedTitle}
            </CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="border border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              <ShieldCheck className="size-3.5" />
              {tx(
                "嚴格規則：僅送出英文 → AI 引擎",
                "Strict Rule: English Only → AI Engine"
              )}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={handleCopyEnglish}
              disabled={!prompt.en}
            >
              {copied ? (
                <>
                  <Check className="size-3 text-emerald-500" />
                  {tx("已複製", "Copied")}
                </>
              ) : (
                <>
                  <Copy className="size-3" />
                  {tx("複製英文", "Copy EN")}
                </>
              )}
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{resolvedSubtitle}</p>
      </CardHeader>

      <CardContent className="grid gap-4 px-5 md:grid-cols-2">
        {/* Traditional Chinese Column */}
        <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/35 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground/90">
              {tx("繁體中文參考", "Traditional Chinese Reference")}
            </span>
            <Badge
              variant="outline"
              className="text-[10px] text-muted-foreground"
            >
              {tx("僅供介面檢視", "UI Reference Only")}
            </Badge>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
            {prompt.zhTW || "—"}
          </p>
          {prompt.reasoningZhTW && (
            <div className="mt-1 border-t border-border/60 pt-2 text-xs leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground/80">
                {tx("AI 策略說明：", "AI Strategy (zh-TW): ")}
              </span>
              {prompt.reasoningZhTW}
            </div>
          )}
        </div>

        {/* English AI Engine Payload Column */}
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/35 bg-amber-500/[0.04] p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              {tx("英文提示詞（送往 AI 引擎）", "English Prompt (Sent to AI Engine)")}
            </span>
            <Badge
              variant="secondary"
              className="bg-emerald-500/15 text-[10px] text-emerald-700 dark:text-emerald-300"
            >
              {tx("實際 AI 指令", "Active AI Payload")}
            </Badge>
          </div>

          {editableEnglish && onEnglishChange ? (
            <Textarea
              value={prompt.en}
              onChange={(e) => onEnglishChange(e.target.value)}
              placeholder={resolvedPlaceholder}
              className="min-h-24 resize-y bg-background/90 font-mono text-xs leading-relaxed"
            />
          ) : (
            <p className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground/95">
              {prompt.en || "—"}
            </p>
          )}

          {prompt.reasoningEn && (
            <div className="mt-1 border-t border-amber-500/20 pt-2 text-xs leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground/80">
                {tx("AI 英文說明：", "AI Rationale: ")}
              </span>
              {prompt.reasoningEn}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
