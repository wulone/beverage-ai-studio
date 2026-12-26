import { detectUpcomingHoliday } from "@/lib/announcement/holiday-calendar";
import type { AnnouncementIllustrationTheme } from "@/types/announcement";
import type { GotchaIllustrationMotifId } from "@/types/studio";

export type { GotchaIllustrationMotifId };

export const VALID_GOTCHA_MOTIF_IDS: readonly GotchaIllustrationMotifId[] = [
  "pearls-tea-mascots",
  "boba-cup-doodles",
  "orlando-landmarks",
  "seasonal-holiday",
  "hearts-sparkles-bubbles",
] as const;

export interface GotchaIllustrationMotifSpec {
  id: GotchaIllustrationMotifId;
  labelZh: string;
  labelEn: string;
  shortDescZh: string;
  emoji: string;
  promptFragmentEn: string;
}

export const GOTCHA_ILLUSTRATION_MOTIFS: readonly GotchaIllustrationMotifSpec[] = [
  {
    id: "pearls-tea-mascots",
    labelZh: "珍珠與茶葉精靈",
    labelEn: "Smiling Tapioca Pearls & Tea Leaf Mascots",
    shortDescZh: "微笑珍珠與揮手茶葉公仔圍繞互動",
    emoji: "🧋",
    promptFragmentEn:
      "adorable smiling glossy brown tapioca pearl mascot characters and cheerful waving green tea leaf spirit mascots joyfully peeking, cheering, and interacting around the outer framing edges or hero product",
  },
  {
    id: "boba-cup-doodles",
    labelZh: "手搖珍奶杯塗鴉",
    labelEn: "Cute Boba Cup & Straw Doodles",
    shortDescZh: "可愛微笑手搖珍奶杯舉杯歡呼塗鴉",
    emoji: "🥤",
    promptFragmentEn:
      "cheerful hand-drawn smiling iced boba milk tea cups with thick straws clinking glasses and celebrating playfully (keep every doodle cup 100% blank of any brand text or distorted logo)",
  },
  {
    id: "orlando-landmarks",
    labelZh: "奧蘭多在地元素",
    labelEn: "Orlando Landmarks (Ferris Wheel, Fountain & Palms)",
    shortDescZh: "伊奧拉湖噴泉、ICON Park 摩天輪與棕櫚樹",
    emoji: "🌴",
    promptFragmentEn:
      "subtle charming retro line-art or soft watercolor silhouettes of Orlando, Florida local landmarks — Lake Eola's tiered fountain, the ICON Park Ferris wheel, swaying Florida palm trees, and sunny downtown skyline charm (strictly NO garbled AI text on signs)",
  },
  {
    id: "seasonal-holiday",
    labelZh: "當季節慶元素",
    labelEn: "Seasonal Holiday Motifs",
    shortDescZh: "依目前日期自動融入應景節慶圖騰",
    emoji: "🎉",
    promptFragmentEn: "", // Dynamically resolved from current date / active holiday!
  },
  {
    id: "hearts-sparkles-bubbles",
    labelZh: "愛心、星芒與對話框",
    labelEn: "Hand-Drawn Hearts, Sparkles & Speech Bubbles",
    shortDescZh: "手繪暖橘愛心、四芒星與可愛空白對話框",
    emoji: "✨",
    promptFragmentEn:
      "playful hand-drawn fine-ink warm terracotta (#D97A4A) hearts, delicate 4-point golden sparkles, and cute tiny rounded speech bubbles (keep speech bubbles blank or with a simple tiny heart/star icon — NO garbled AI letters)",
  },
] as const;

export function parseGotchaMotifs(raw: unknown): GotchaIllustrationMotifId[] {
  if (!raw) return [];
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((v) => String(v).trim());
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) {
          list = parsed.map((v) => String(v).trim());
        }
      } catch {
        list = trimmed.split(",").map((s) => s.trim());
      }
    } else {
      list = trimmed.split(",").map((s) => s.trim());
    }
  }
  const unique = new Set<GotchaIllustrationMotifId>();
  for (const item of list) {
    if (VALID_GOTCHA_MOTIF_IDS.includes(item as GotchaIllustrationMotifId)) {
      unique.add(item as GotchaIllustrationMotifId);
    }
  }
  return Array.from(unique);
}

/**
 * Resolves the seasonal holiday visual motif descriptor automatically based on
 * the current date (and optional active announcement holiday theme) so the
 * `當季節慶元素` mix-in always weaves relevant seasonal icons naturally.
 */
export function resolveSeasonalMotifDescriptor(
  now: Date = new Date(),
  activeTheme?: AnnouncementIllustrationTheme
): {
  labelZh: string;
  labelEn: string;
  promptFragmentEn: string;
} {
  // Respect an explicitly selected holiday theme first
  if (activeTheme === "new-year") {
    return {
      labelZh: "跨年煙火與金色慶典彩紙",
      labelEn: "New Year Fireworks & Golden Confetti",
      promptFragmentEn:
        "celebratory New Year's accents — sparkling golden midnight fireworks bursts, floating gold confetti ribbons, party hats on tiny mascots, and shimmering festive glow",
    };
  }
  if (activeTheme === "christmas-winter") {
    return {
      labelZh: "聖誕雪花、松樹與暖光燈串",
      labelEn: "Christmas Santa, Snowflakes & Fairy Lights",
      promptFragmentEn:
        "festive Christmas holiday accents — delicate falling snowflakes, tiny twinkling golden fairy lights, holly sprigs, snow-dusted evergreen pine accents, and a cheerful miniature Santa hat motif",
    };
  }
  if (activeTheme === "thanksgiving-harvest") {
    return {
      labelZh: "感恩節楓葉、南瓜與金麥",
      labelEn: "Thanksgiving Maple Leaves & Pumpkins",
      promptFragmentEn:
        "warm Thanksgiving autumn harvest accents — drifting crimson and golden maple leaves, tiny charming pumpkins, and delicate golden wheat sprigs",
    };
  }
  if (activeTheme === "halloween-spooky") {
    return {
      labelZh: "萬聖節可愛小幽靈、南瓜與滿月",
      labelEn: "Halloween Cute Ghosts & Pumpkins",
      promptFragmentEn:
        "playful spooky-cute Halloween accents — friendly blushing mini ghosts, tiny smiling pumpkins, whimsical little stars, and glowing autumn twilight sparkles",
    };
  }

  // Use the strict chronological upcoming holiday detector so passed holidays NEVER appear
  const cal = detectUpcomingHoliday(now);
  switch (cal.holidayId) {
    case "christmas":
      return {
        labelZh: "聖誕雪花、聖誕帽與暖光燈串",
        labelEn: "Christmas Snowflakes & Fairy Lights",
        promptFragmentEn:
          "festive Christmas winter accents — delicate falling snowflakes, warm twinkling golden fairy lights, holly berry sprigs, and cozy evergreen accents",
      };
    case "new-year":
      return {
        labelZh: "跨年煙火與金色慶典彩紙",
        labelEn: "New Year Fireworks & Golden Confetti",
        promptFragmentEn:
          "celebratory New Year's accents — sparkling golden midnight fireworks bursts, floating gold confetti ribbons, party hats on tiny mascots, and shimmering festive glow",
      };
    case "lunar-new-year":
      return {
        labelZh: "農曆新年紅金燈籠與梅花",
        labelEn: "Lunar New Year Lanterns & Plum Blossoms",
        promptFragmentEn:
          "auspicious Lunar New Year accents — miniature glowing red-and-gold lanterns, delicate blooming pink plum blossoms, and swirling lucky golden clouds",
      };
    case "valentines":
      return {
        labelZh: "情人節粉紅愛心與浪漫花瓣",
        labelEn: "Valentine's Hearts & Rose Petals",
        promptFragmentEn:
          "sweet Valentine's Day accents — floating blush-pink and warm coral hearts, delicate rose petals, and soft romantic golden sparkles",
      };
    case "mothers-day":
      return {
        labelZh: "母親節康乃馨與溫暖晨光",
        labelEn: "Mother's Day Carnations & Warm Glow",
        promptFragmentEn:
          "warm Mother's Day accents — blooming blush-pink carnations, soft golden morning petals, and gentle heartfelt sparkles",
      };
    case "july-4":
      return {
        labelZh: "美國國慶夏日煙火與星芒",
        labelEn: "4th of July Summer Fireworks & Stars",
        promptFragmentEn:
          "festive summer 4th of July accents — vibrant red, white, and blue celebratory fireworks sparkles, twinkling stars, and bright summer sunshine glow",
      };
    case "mid-autumn":
      return {
        labelZh: "中秋滿月、玉兔與發光燈籠",
        labelEn: "Mid-Autumn Full Moon & Lanterns",
        promptFragmentEn:
          "cozy Mid-Autumn Festival accents — glowing golden full moon, cute mini moon rabbit silhouette, warm paper lanterns, and drifting osmanthus blossoms",
      };
    case "halloween":
      return {
        labelZh: "萬聖節可愛小幽靈與南瓜燈",
        labelEn: "Halloween Cute Ghosts & Pumpkins",
        promptFragmentEn:
          "spooky-cute Halloween accents — friendly little ghosts, tiny glowing smiling jack-o'-lantern pumpkins, and whimsical twinkling autumn stars",
      };
    case "thanksgiving":
      return {
        labelZh: "感恩節秋日楓葉與小南瓜",
        labelEn: "Thanksgiving Autumn Leaves & Pumpkins",
        promptFragmentEn:
          "cozy Thanksgiving harvest accents — drifting golden-orange autumn maple leaves, tiny plump pumpkins, and warm golden sunlight sparkles",
      };
    default:
      break;
  }

  if (cal.quickHolidayChip) {
    return {
      labelZh: cal.quickHolidayChip.labelZh,
      labelEn: cal.quickHolidayChip.labelEn,
      promptFragmentEn: `seasonal ${cal.quickHolidayChip.labelEn} festive accents — soft celebratory petals, twinkling golden sparkles, and warm seasonal botanicals`,
    };
  }

  const month = now.getMonth() + 1;
  if (month >= 3 && month <= 5) {
    return {
      labelZh: "春日櫻花瓣與嫩綠茶芽",
      labelEn: "Spring Cherry Blossoms & Fresh Tea Leaves",
      promptFragmentEn:
        "fresh spring seasonal accents — drifting soft pink cherry blossom petals, tender bright green tea leaf sprouts, and airy warm spring sunbeams",
    };
  }

  return {
    labelZh: "夏日陽光柑橘與清涼水花",
    labelEn: "Sunny Summer Citrus & Sparkling Light",
    promptFragmentEn:
      "bright sunny summer accents — glistening sunlit citrus slices, refreshing shimmering bokeh droplets, and cheerful tropical botanical leaves",
  };
}

/**
 * Builds an art-style-harmonized English prompt block weaving all selected
 * GOTCHA brand illustration motifs cleanly into either an Announcement poster
 * or a Beverage & Snack Product Promo graphic.
 */
export function buildBrandMotifsPromptBlock(
  motifIds: readonly GotchaIllustrationMotifId[],
  options: {
    context: "announcement" | "promo";
    styleHint?: "editorial-cream" | "storybook-3d" | "kawaii-hybrid" | "editorial-photo";
    activeTheme?: AnnouncementIllustrationTheme;
    now?: Date;
  }
): string {
  if (!motifIds || motifIds.length === 0) return "";

  const seasonal = resolveSeasonalMotifDescriptor(
    options.now ?? new Date(),
    options.activeTheme
  );

  const descriptors = motifIds
    .map((id) => {
      if (id === "seasonal-holiday") {
        return `- Seasonal Holiday Motifs (${seasonal.labelEn}): ${seasonal.promptFragmentEn}.`;
      }
      const spec = GOTCHA_ILLUSTRATION_MOTIFS.find((m) => m.id === id);
      if (!spec) return "";
      return `- ${spec.labelEn}: ${spec.promptFragmentEn}.`;
    })
    .filter(Boolean);

  if (descriptors.length === 0) return "";

  const harmonyRule =
    options.styleHint === "editorial-cream"
      ? "Render these selected brand motifs in cohesive fine-ink vintage line-art and muted sage (#4E8D7C) / terracotta (#D97A4A) / forest green (#284B3E) editorial doodle style strictly along the outer margins and bottom 28%–30% band—leaving the top 65% cream canvas completely open for the official GOTCHA PNG logo and serif typography."
      : options.styleHint === "kawaii-hybrid"
        ? "Weave these selected brand motifs seamlessly into the bright hand-drawn Japanese watercolor & gouache storybook illustration background surrounding the 100% photo-realistic hero drink/snack."
        : options.context === "announcement"
          ? "Harmonize these selected brand motifs seamlessly with the active poster art style along the outer left/right edges, upper sky corners, and bottom corners—keeping the top-center logo header and center text canvas 100% clean and uncluttered."
          : "Harmonize these selected brand motifs tastefully with the scene's art direction around the hero product inside the central 60% safe zone (never covering the hero product or brand logo on the cup, and keeping the hero drink/snack 100% photo-realistic and appetizing).";

  return [
    "GOTCHA BRAND ILLUSTRATION MOTIF MIX-INS (USER-SELECTED — MUST INCORPORATE NATURALLY):",
    ...descriptors,
    `MOTIF INTEGRATION & BRAND PROTECTION RULE: ${harmonyRule} STRICTLY NEVER draw or hallucinate any GOTCHA brand logo text, Chinese characters ('嗑茶' / '嚐茶'), or garbled signage text inside these motifs — our lossless Sharp engine overlays the exact verified transparent GOTCHA PNG logo separately.`,
  ].join("\n");
}
