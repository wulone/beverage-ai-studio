import { detectUpcomingHoliday } from "@/lib/announcement/holiday-calendar";
import type { AnnouncementIllustrationTheme } from "@/types/announcement";
import type {
  BuiltInGotchaMotifId,
  CustomFeaturedMotif,
  GotchaIllustrationMotifId,
  GotchaMotifCategory,
} from "@/types/studio";

export type {
  BuiltInGotchaMotifId,
  CustomFeaturedMotif,
  GotchaIllustrationMotifId,
  GotchaMotifCategory,
};

export const VALID_GOTCHA_MOTIF_IDS: readonly BuiltInGotchaMotifId[] = [
  "pearls-tea-mascots",
  "boba-cup-doodles",
  "bunny-cat-chefs",
  "shiba-bear-barista",
  "taro-pudding-buddies",
  "egg-waffle-tart-friends",
  "dimsum-bamboo-steamer",
  "fresh-fruit-splashes",
  "ice-cubes-milk-swirl",
  "orlando-landmarks",
  "sakura-botanicals",
  "cozy-cafe-awning",
  "seasonal-holiday",
  "hearts-sparkles-bubbles",
  "fireworks-ribbons-confetti",
] as const;

export interface GotchaIllustrationMotifSpec {
  id: BuiltInGotchaMotifId;
  category: Exclude<GotchaMotifCategory, "custom">;
  labelZh: string;
  labelEn: string;
  shortDescZh: string;
  shortDescEn: string;
  emoji: string;
  promptFragmentEn: string;
}

export interface GotchaFeaturedMotifPack {
  id: string;
  emoji: string;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
  motifIds: readonly BuiltInGotchaMotifId[];
}

export const GOTCHA_MOTIF_CATEGORIES: ReadonlyArray<{
  id: "all" | GotchaMotifCategory;
  labelZh: string;
  labelEn: string;
  emoji: string;
}> = [
  { id: "all", labelZh: "全部元素", labelEn: "All", emoji: "✨" },
  { id: "mascots", labelZh: "萌系公仔", labelEn: "Mascots", emoji: "🧋" },
  { id: "food-drinks", labelZh: "點心與鮮果", labelEn: "Food & Fruit", emoji: "🧇" },
  { id: "scenic", labelZh: "奧蘭多與場景", labelEn: "Orlando & Scenic", emoji: "🌴" },
  { id: "festive", labelZh: "節慶與塗鴉", labelEn: "Festive & Accents", emoji: "🎉" },
  { id: "custom", labelZh: "我的精選庫", labelEn: "My Featured", emoji: "⭐" },
];

export const GOTCHA_ILLUSTRATION_MOTIFS: readonly GotchaIllustrationMotifSpec[] = [
  // --- Mascots & Characters ---
  {
    id: "pearls-tea-mascots",
    category: "mascots",
    labelZh: "珍珠與茶葉精靈",
    labelEn: "Smiling Tapioca Pearls & Tea Leaf Mascots",
    shortDescZh: "微笑珍珠與揮手茶葉公仔圍繞互動",
    shortDescEn: "Cheering brown tapioca pearls & waving tea leaf spirits",
    emoji: "🧋",
    promptFragmentEn:
      "adorable smiling glossy brown tapioca pearl mascot characters and cheerful waving green tea leaf spirit mascots joyfully peeking, cheering, and interacting around the outer framing edges or hero product",
  },
  {
    id: "boba-cup-doodles",
    category: "mascots",
    labelZh: "手搖珍奶杯塗鴉",
    labelEn: "Cute Boba Cup & Straw Doodles",
    shortDescZh: "可愛微笑手搖珍奶杯舉杯歡呼塗鴉",
    shortDescEn: "Happy iced boba milk tea cups clinking straws",
    emoji: "🥤",
    promptFragmentEn:
      "cheerful hand-drawn smiling iced boba milk tea cups with thick straws clinking glasses and celebrating playfully (keep every doodle cup 100% blank of any brand text or distorted logo)",
  },
  {
    id: "bunny-cat-chefs",
    category: "mascots",
    labelZh: "兔兔與貓咪茶師",
    labelEn: "Kawaii Bunny & Cat Tea Chefs",
    shortDescZh: "戴小廚師帽與圍裙的日系兔兔與貓咪公仔",
    shortDescEn: "Cute Japanese bunny & cat characters wearing tea aprons",
    emoji: "🐰",
    promptFragmentEn:
      "charming kawaii Japanese storybook bunny and calico cat mini chef mascots wearing tiny sage-green (#4E8D7C) aprons and chef hats, joyfully cheering, waving, and presenting the drink or snack around the corners",
  },
  {
    id: "shiba-bear-barista",
    category: "mascots",
    labelZh: "柴犬與小熊店員",
    labelEn: "Chibi Shiba Inu & Bear Baristas",
    shortDescZh: "微笑柴犬與呆萌泰迪小熊手搖店員角色",
    shortDescEn: "Cheerful chibi Shiba Inu & teddy bear cafe baristas",
    emoji: "🧸",
    promptFragmentEn:
      "adorable chibi Shiba Inu puppy and fluffy brown teddy bear barista characters wearing cozy cafe visors and smiling warmly while holding tiny unbranded teacups along the outer framing edges",
  },
  {
    id: "taro-pudding-buddies",
    category: "mascots",
    labelZh: "芋圓、布丁與仙草公仔",
    labelEn: "Cute Taro Ball, Pudding & Grass Jelly Buddies",
    shortDescZh: "Q 彈芋圓、焦糖布丁與嫩仙草擬人小公仔",
    shortDescEn: "Bouncy kawaii taro balls, caramel pudding & jelly sprites",
    emoji: "🍮",
    promptFragmentEn:
      "playful kawaii dessert topping characters — bouncy lilac taro ball sprites, a wobbly smiling caramel custard pudding buddy, and glossy grass jelly cube characters celebrating cheerfully around the margins",
  },

  // --- Snacks, Fruits & Drinks ---
  {
    id: "egg-waffle-tart-friends",
    category: "food-drinks",
    labelZh: "雞蛋仔與蛋塔小精靈",
    labelEn: "Happy Egg Waffle & Egg Tart Characters",
    shortDescZh: "金黃脆皮雞蛋仔與葡式千層蛋塔可愛小角色",
    shortDescEn: "Golden puff egg waffle & flaky Portuguese egg tart mascots",
    emoji: "🧇",
    promptFragmentEn:
      "cute smiling golden bubble egg waffle and flaky caramelized egg tart mini cartoon characters waving warmly with cozy bakery sparkle accents around the corners",
  },
  {
    id: "dimsum-bamboo-steamer",
    category: "food-drinks",
    labelZh: "蒸籠港點與小蝦餃",
    labelEn: "Smiling Dim Sum & Bamboo Steamer Friends",
    shortDescZh: "熱騰騰竹蒸籠、微笑水晶蝦餃與小籠包角色",
    shortDescEn: "Steaming bamboo baskets with smiling har gow & buns",
    emoji: "🥟",
    promptFragmentEn:
      "adorable hand-illustrated smiling dim sum dumpling characters (translucent shrimp har gow and fluffy custard buns) peeking happily out of warm miniature bamboo steamer baskets with delicate curling steam wisps",
  },
  {
    id: "fresh-fruit-splashes",
    category: "food-drinks",
    labelZh: "鮮果切片與水花",
    labelEn: "Fresh Strawberry, Mango & Citrus Slices",
    shortDescZh: "多汁草莓、金黃芒果、葡萄柚切片與清新水花",
    shortDescEn: "Juicy berries, mango cubes, citrus wheels & crisp splashes",
    emoji: "🍓",
    promptFragmentEn:
      "vibrant fresh fruit illustration accents — glossy sliced strawberries, golden mango cubes, ruby grapefruit wheels, fresh mint sprigs, and crisp translucent water splash droplets framing the composition",
  },
  {
    id: "ice-cubes-milk-swirl",
    category: "food-drinks",
    labelZh: "晶透冰塊與黑糖奶蓋浪花",
    labelEn: "Crystal Ice Cubes & Brown Sugar Milk Swirls",
    shortDescZh: "冰涼透光碎冰塊與絲滑黑糖鮮奶波浪線條",
    shortDescEn: "Glistening crystal ice cubes & velvety tiger-sugar milk ribbons",
    emoji: "🧊",
    promptFragmentEn:
      "refreshing translucent glistening ice cubes with sparkling rim light and dynamic velvety cream-milk and golden caramelized brown-sugar wave ribbons sweeping gracefully around the edges",
  },

  // --- Local & Scenic ---
  {
    id: "orlando-landmarks",
    category: "scenic",
    labelZh: "奧蘭多在地元素",
    labelEn: "Orlando Landmarks (Ferris Wheel, Fountain & Palms)",
    shortDescZh: "伊奧拉湖噴泉、ICON Park 摩天輪與棕櫚樹",
    shortDescEn: "Lake Eola fountain, ICON Park Ferris wheel & palm trees",
    emoji: "🌴",
    promptFragmentEn:
      "subtle charming retro line-art or soft watercolor silhouettes of Orlando, Florida local landmarks — Lake Eola's tiered fountain, the ICON Park Ferris wheel, swaying Florida palm trees, and sunny downtown skyline charm (strictly NO garbled AI text on signs)",
  },
  {
    id: "sakura-botanicals",
    category: "scenic",
    labelZh: "櫻花花瓣與綠茶葉藤蔓",
    labelEn: "Cherry Blossoms & Botanical Tea Leaf Vines",
    shortDescZh: "飄落粉櫻花瓣、嫩綠茶葉藤蔓與柔和日系花框",
    shortDescEn: "Drifting pink sakura petals & delicate sage-green tea vines",
    emoji: "🌸",
    promptFragmentEn:
      "delicate drifting pastel pink Japanese cherry blossom petals intertwined with hand-painted sage-green (#4E8D7C) tea leaf vines and soft botanical watercolor flourishes along the outer margins",
  },
  {
    id: "cozy-cafe-awning",
    category: "scenic",
    labelZh: "日系茶屋燈籠與咖啡廳雨棚",
    labelEn: "Cozy Tea House Lanterns & Cafe Awning",
    shortDescZh: "暖光手繪茶屋小燈籠、條紋遮雨棚與街角氛圍",
    shortDescEn: "Warm glowing tea house lanterns & striped cafe corners",
    emoji: "🏮",
    promptFragmentEn:
      "cozy artisan tea shop architectural accents — warm glowing miniature paper lanterns, charming sage-and-cream striped cafe awning corners, and soft golden streetlamp bokeh along the outer borders (NO text on lanterns or awnings)",
  },

  // --- Festive & Accents ---
  {
    id: "seasonal-holiday",
    category: "festive",
    labelZh: "當季節慶元素",
    labelEn: "Seasonal Holiday Motifs",
    shortDescZh: "依目前日期自動融入應景節慶圖騰",
    shortDescEn: "Auto-synced to the nearest upcoming holiday",
    emoji: "🎉",
    promptFragmentEn: "", // Dynamically resolved from current date / active holiday!
  },
  {
    id: "hearts-sparkles-bubbles",
    category: "festive",
    labelZh: "愛心、星芒與對話框",
    labelEn: "Hand-Drawn Hearts, Sparkles & Speech Bubbles",
    shortDescZh: "手繪暖橘愛心、四芒星與可愛空白對話框",
    shortDescEn: "Terracotta hearts, 4-point sparkles & blank speech bubbles",
    emoji: "✨",
    promptFragmentEn:
      "playful hand-drawn fine-ink warm terracotta (#D97A4A) hearts, delicate 4-point golden sparkles, and cute tiny rounded speech bubbles (keep speech bubbles blank or with a simple tiny heart/star icon — NO garbled AI letters)",
  },
  {
    id: "fireworks-ribbons-confetti",
    category: "festive",
    labelZh: "煙火、彩帶與慶典氣球",
    labelEn: "Festive Fireworks, Golden Confetti & Balloons",
    shortDescZh: "燦爛金色煙火、飄落慶典彩帶與微笑派對氣球",
    shortDescEn: "Golden fireworks bursts, confetti ribbons & party balloons",
    emoji: "🎊",
    promptFragmentEn:
      "joyful celebratory accents — shimmering champagne-gold fireworks bursts in the upper corners, swirling festive confetti ribbons, and pastel-teal and cream floating party balloons framing the outer edges",
  },
] as const;

export const GOTCHA_FEATURED_MOTIF_PACKS: readonly GotchaFeaturedMotifPack[] = [
  {
    id: "gotcha-signature",
    emoji: "🧋",
    labelZh: "GOTCHA 招牌萌系組",
    labelEn: "GOTCHA Signature Cute",
    descZh: "珍珠茶葉精靈 + 珍奶杯塗鴉 + 愛心星芒",
    descEn: "Pearls & Tea Mascots + Boba Doodles + Hearts & Sparkles",
    motifIds: ["pearls-tea-mascots", "boba-cup-doodles", "hearts-sparkles-bubbles"],
  },
  {
    id: "orlando-local",
    emoji: "🌴",
    labelZh: "奧蘭多在地風情組",
    labelEn: "Orlando Local Charm",
    descZh: "奧蘭多地標 + 珍奶杯塗鴉 + 鮮果水花",
    descEn: "Orlando Landmarks + Boba Doodles + Fresh Fruit Splashes",
    motifIds: ["orlando-landmarks", "boba-cup-doodles", "fresh-fruit-splashes"],
  },
  {
    id: "kawaii-cafe",
    emoji: "🐰",
    labelZh: "日系萌寵茶屋組",
    labelEn: "Kawaii Cafe Crew",
    descZh: "兔兔貓咪茶師 + 櫻花茶葉藤蔓 + 珍珠精靈",
    descEn: "Bunny & Cat Chefs + Sakura Botanicals + Pearls & Tea Mascots",
    motifIds: ["bunny-cat-chefs", "sakura-botanicals", "pearls-tea-mascots"],
  },
  {
    id: "dimsum-bakery",
    emoji: "🥟",
    labelZh: "港點甜點午茶組",
    labelEn: "Dim Sum & Bakery",
    descZh: "蒸籠港點 + 雞蛋仔蛋塔小精靈 + 日系茶屋燈籠",
    descEn: "Dim Sum Steamer + Egg Waffle & Tart + Cozy Cafe Awning",
    motifIds: ["dimsum-bamboo-steamer", "egg-waffle-tart-friends", "cozy-cafe-awning"],
  },
  {
    id: "holiday-party",
    emoji: "🎉",
    labelZh: "節慶派對狂歡組",
    labelEn: "Holiday Celebration",
    descZh: "當季節慶元素 + 煙火彩帶氣球 + 珍珠精靈",
    descEn: "Seasonal Holiday + Fireworks & Confetti + Pearls & Tea Mascots",
    motifIds: ["seasonal-holiday", "fireworks-ribbons-confetti", "pearls-tea-mascots"],
  },
];

const FEATURED_ID_RE = /^featured:[a-zA-Z0-9_-]{3,64}$/;

export function isBuiltInMotifId(id: string): id is BuiltInGotchaMotifId {
  return VALID_GOTCHA_MOTIF_IDS.includes(id as BuiltInGotchaMotifId);
}

export function isFeaturedMotifId(id: string): id is `featured:${string}` {
  return FEATURED_ID_RE.test(id);
}

export function isInlineCustomMotifId(id: string): id is `custom:${string}` {
  return id.startsWith("custom:") && id.slice("custom:".length).trim().length > 0;
}

export function createInlineCustomMotifId(label: string): `custom:${string}` {
  const cleaned = label.replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  return `custom:${cleaned}`;
}

export function extractInlineCustomMotifText(id: `custom:${string}`): string {
  return id.slice("custom:".length).trim();
}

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
    if (unique.size >= 20) break;
    if (isBuiltInMotifId(item)) {
      unique.add(item);
    } else if (isFeaturedMotifId(item)) {
      unique.add(item);
    } else if (isInlineCustomMotifId(item)) {
      const cleaned = createInlineCustomMotifId(
        extractInlineCustomMotifText(item)
      );
      if (extractInlineCustomMotifText(cleaned).length > 0) {
        unique.add(cleaned);
      }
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
 * GOTCHA brand illustration motifs (built-in, VPS pre-built featured elements,
 * and inline typed custom elements) cleanly into either an Announcement poster
 * or a Beverage & Snack Product Promo graphic.
 */
export function buildBrandMotifsPromptBlock(
  motifIds: readonly GotchaIllustrationMotifId[],
  options: {
    context: "announcement" | "promo";
    styleHint?:
      | "editorial-cream"
      | "storybook-3d"
      | "kawaii-hybrid"
      | "editorial-photo";
    activeTheme?: AnnouncementIllustrationTheme;
    now?: Date;
    customMotifs?: readonly CustomFeaturedMotif[];
  }
): string {
  if (!motifIds || motifIds.length === 0) return "";

  const seasonal = resolveSeasonalMotifDescriptor(
    options.now ?? new Date(),
    options.activeTheme
  );

  const customMap = new Map<string, CustomFeaturedMotif>();
  for (const cm of options.customMotifs ?? []) {
    customMap.set(cm.id, cm);
  }

  const descriptors = motifIds
    .map((id) => {
      if (id === "seasonal-holiday") {
        return `- Seasonal Holiday Motifs (${seasonal.labelEn}): ${seasonal.promptFragmentEn}.`;
      }
      if (isBuiltInMotifId(id)) {
        const spec = GOTCHA_ILLUSTRATION_MOTIFS.find((m) => m.id === id);
        if (!spec) return "";
        return `- ${spec.labelEn}: ${spec.promptFragmentEn}.`;
      }
      if (isFeaturedMotifId(id)) {
        const saved = customMap.get(id);
        if (!saved) return "";
        return `- Featured Brand Element (${saved.labelEn || saved.labelZh}): ${saved.promptFragmentEn}.`;
      }
      if (isInlineCustomMotifId(id)) {
        const text = extractInlineCustomMotifText(id);
        if (!text) return "";
        return `- Custom Illustrated Element requested by user: charming, cohesive commercial-poster illustration of "${text}" harmonized seamlessly with the active art style (keep completely free of garbled text or brand logos).`;
      }
      return "";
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
