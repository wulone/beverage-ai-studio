import type { AnnouncementIllustrationTheme } from "@/types/announcement";
import type { TrilingualPosterFields } from "./language-utils";

export interface HolidayTemplateOverride extends TrilingualPosterFields {
  customScene: string;
}

export interface QuickHolidaySuggestion extends HolidayTemplateOverride {
  id: "valentines" | "mothers-day" | "july-4" | "mid-autumn";
  labelZh: string;
  labelEn: string;
  dateLabel: string;
  themeId: AnnouncementIllustrationTheme;
}

export interface HolidayCalendarRecommendation {
  themeId: AnnouncementIllustrationTheme;
  holidayNameZh: string;
  holidayNameEn: string;
  badgeText: string;
  currentDateStr: string;
  /** Optional scene & trilingual copy preset override for special custom holidays like New Year or July 4th */
  presetOverride?: HolidayTemplateOverride | null;
  quickHolidayChip: QuickHolidaySuggestion | null;
}

// Accurate Gregorian dates for Mid-Autumn Festival (中秋節, 8th Lunar Month Day 15)
const MID_AUTUMN_DATES: Record<number, [number, number]> = {
  2025: [10, 6],
  2026: [9, 25],
  2027: [9, 15],
  2028: [10, 3],
  2029: [9, 22],
  2030: [9, 12],
  2031: [10, 1],
  2032: [9, 19],
  2033: [9, 8],
  2034: [9, 27],
  2035: [9, 16],
};

const NEW_YEAR_TEMPLATE: HolidayTemplateOverride = {
  headlineEn: "Happy New Year!",
  headlineEs: "¡Feliz Año Nuevo!",
  headlineZhTW: "跨年元旦快樂！",
  ribbonEn: "NEW YEAR HOURS",
  ribbonEs: "HORARIO DE AÑO NUEVO",
  ribbonZhTW: "跨年元旦營業時間",
  detailsEn:
    "Dec 31 (New Year's Eve): Open until 6:00 PM\nJan 1 (New Year's Day): 12:00 PM – 9:00 PM\nThank you for an amazing year!",
  detailsEs:
    "31 de dic (Víspera de Año Nuevo): Abierto hasta las 6:00 PM\n1 de ene (Año Nuevo): 12:00 PM – 9:00 PM\n¡Gracias por un año increíble!",
  detailsZhTW:
    "12/31 (跨年夜) 營業至 18:00\n1/1 (元旦) 12:00 – 21:00 歡慶新年\n感謝一年來的支持，祝您新年快樂！",
  footerEn: "GOTCHA Drinks & Dessert · Cheers To A Sweet New Year",
  footerEs: "GOTCHA Drinks & Dessert · ¡Brindemos por un Dulce Año Nuevo!",
  footerZhTW: "GOTCHA 嗑茶 · 敬祝新年快樂",
  customScene:
    "午夜燦爛煙火在天空角落綻放、飄落金色拉炮彩帶、戴著派對帽微笑舉杯的可愛珍奶杯與珍珠角色、精緻倒數時鐘與溫暖派對金光",
};

const JULY_4_TEMPLATE: HolidayTemplateOverride = {
  headlineEn: "Happy 4th of July!",
  headlineEs: "¡Feliz 4 de Julio!",
  headlineZhTW: "美國國慶日快樂！",
  ribbonEn: "HOLIDAY HOURS",
  ribbonEs: "HORARIO FESTIVO",
  ribbonZhTW: "國慶日營業時間",
  detailsEn:
    "July 4 (Independence Day): 11:00 AM – 6:00 PM\nCelebrate summer with refreshing iced fruit tea & craft boba!",
  detailsEs:
    "4 de julio (Día de la Independencia): 11:00 AM – 6:00 PM\n¡Celebra el verano con té helado de frutas y boba artesanal!",
  detailsZhTW:
    "7/4 國慶日特別營業時間：11:00 – 18:00\n來杯清涼現泡水果茶與手作珍奶歡度夏日！",
  footerEn: "GOTCHA Drinks & Dessert · Wishing You A Sparkling 4th",
  footerEs: "GOTCHA Drinks & Dessert · ¡Feliz Día de la Independencia!",
  footerZhTW: "GOTCHA 嗑茶 · 祝您有個璀璨假期",
  customScene:
    "夏夜燦爛紅白藍與金色煙火在左右上角天空綻放、清爽微笑的冰水果茶與珍奶杯、開心珍珠角色在溫暖星光微粒與夏日微風下慶祝",
};

export const EXTRA_DEFAULT_SCENE_PROMPTS: readonly string[] = [
  NEW_YEAR_TEMPLATE.customScene,
  JULY_4_TEMPLATE.customScene,
];

function getMothersDayDate(year: number): Date {
  const mayFirst = new Date(year, 4, 1);
  const firstDow = mayFirst.getDay();
  const firstSundayDay = firstDow === 0 ? 1 : 8 - firstDow;
  return new Date(year, 4, firstSundayDay + 7);
}

function daysBetweenLocalDates(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

function formatYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function findWithin14DaysQuickHoliday(now: Date): QuickHolidaySuggestion | null {
  const year = now.getFullYear();

  const valentines = new Date(year, 1, 14);
  const dVal = daysBetweenLocalDates(now, valentines);
  if (dVal >= 0 && dVal <= 14) {
    return {
      id: "valentines",
      labelZh: "情人節",
      labelEn: "Valentine's Day",
      dateLabel: "2/14",
      themeId: "lunar-custom",
      headlineEn: "Happy Valentine's Day!",
      headlineEs: "¡Feliz Día de San Valentín!",
      headlineZhTW: "情人節快樂！",
      ribbonEn: "SWEET FOR TWO",
      ribbonEs: "DULCE PARA DOS",
      ribbonZhTW: "情人節甜蜜限定",
      detailsEn:
        "Feb 14 Special: Buy 1 Get 1 50% Off Select Drinks\nLimited strawberry & rose milk tea available all day!",
      detailsEs:
        "Especial 14 de feb: 2da bebida al 50% en bebidas seleccionadas\n¡Té con leche de fresa y rosa disponible todo el día!",
      detailsZhTW:
        "2/14 情人節限定：指定飲品第二杯半價\n粉紅草莓與玫瑰手搖限定供應中，歡迎攜手品嚐！",
      footerEn: "GOTCHA Drinks & Dessert · Sip Something Sweet Together",
      footerEs: "GOTCHA Drinks & Dessert · Comparte Algo Dulce Hoy",
      footerZhTW: "GOTCHA 嗑茶 · 與摯愛共享甜蜜好茶",
      customScene:
        "可愛微笑的粉紅草莓珍奶杯與玫瑰花瓣、漂浮愛心氣球、開心珍珠小角色在柔和粉金星光下慶祝",
    };
  }

  const mothersDay = getMothersDayDate(year);
  const dMom = daysBetweenLocalDates(now, mothersDay);
  if (dMom >= 0 && dMom <= 14) {
    const mdLabel = `${mothersDay.getMonth() + 1}/${mothersDay.getDate()}`;
    return {
      id: "mothers-day",
      labelZh: "母親節",
      labelEn: "Mother's Day",
      dateLabel: mdLabel,
      themeId: "lunar-custom",
      headlineEn: "Happy Mother's Day!",
      headlineEs: "¡Feliz Día de las Madres!",
      headlineZhTW: "母親節快樂！",
      ribbonEn: "THANK YOU MOM",
      ribbonEs: "¡GRACIAS MAMÁ!",
      ribbonZhTW: "母親節感恩優惠",
      detailsEn: `Mother's Day Weekend (${mdLabel}): 12% Off with Mom\nThank you for your endless love and warmth!`,
      detailsEs: `Fin de semana del Día de las Madres (${mdLabel}): 12% de descuento con Mamá\n¡Gracias por tu amor y calidez infinita!`,
      detailsZhTW: `${mdLabel} 母親節週末帶媽媽來店消費享飲品 88 折\n感謝每一位溫柔閃耀的媽媽，祝母親節快樂！`,
      footerEn: "GOTCHA Drinks & Dessert · Warm Wishes To Every Mom",
      footerEs: "GOTCHA Drinks & Dessert · Con Cariño Para Mamá",
      footerZhTW: "GOTCHA 嗑茶 · 敬祝母親節愉快",
      customScene:
        "溫馨綻放的粉紅康乃馨花束、微笑可愛的手搖珍奶杯與開心珍珠吉祥物在柔和晨光下獻花慶祝",
    };
  }

  const midAutumnTuple = MID_AUTUMN_DATES[year] ?? [9, 25];
  const midAutumn = new Date(year, midAutumnTuple[0] - 1, midAutumnTuple[1]);
  const dMid = daysBetweenLocalDates(now, midAutumn);
  if (dMid >= 0 && dMid <= 14) {
    const maLabel = `${midAutumnTuple[0]}/${midAutumnTuple[1]}`;
    return {
      id: "mid-autumn",
      labelZh: "中秋節",
      labelEn: "Mid-Autumn Festival",
      dateLabel: maLabel,
      themeId: "lunar-custom",
      headlineEn: "Happy Mid-Autumn Festival!",
      headlineEs: "¡Feliz Festival de Medio Otoño!",
      headlineZhTW: "中秋節快樂！",
      ribbonEn: "MOON FESTIVAL HOURS",
      ribbonEs: "HORARIO FESTIVO",
      ribbonZhTW: "中秋團圓營業時間",
      detailsEn: `Special Hours (${maLabel}): 11:00 AM – 6:00 PM\nWishing you and your family a bright full moon!`,
      detailsEs: `Horario especial (${maLabel}): 11:00 AM – 6:00 PM\n¡Les deseamos una brillante luna llena en familia!`,
      detailsZhTW: `${maLabel} 中秋佳節營業調整 11:00 - 18:00\n賞月配好茶，祝您與家人花好月圓、中秋快樂！`,
      footerEn: "GOTCHA Drinks & Dessert · Wishing You A Bright Full Moon",
      footerEs: "GOTCHA Drinks & Dessert · ¡Feliz Luna Llena!",
      footerZhTW: "GOTCHA 嗑茶 · 祝您中秋佳節愉快",
      customScene:
        "皎潔金黃滿月與可愛玉兔在夜空角落、溫暖發光燈籠與桂花飄落、微笑珍奶杯與珍珠角色在角落開心舉杯賞月",
    };
  }

  return null;
}

export function detectUpcomingHoliday(
  now: Date = new Date()
): HolidayCalendarRecommendation {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const currentDateStr = formatYYYYMMDD(now);
  const quickHolidayChip = findWithin14DaysQuickHoliday(now);

  if (month === 12 && day >= 1 && day <= 25) {
    return {
      themeId: "christmas-winter",
      holidayNameZh: "聖誕節",
      holidayNameEn: "Christmas",
      badgeText: "📅 近期節日偵測：聖誕節 Christmas",
      currentDateStr,
      presetOverride: null,
      quickHolidayChip: null,
    };
  }

  if ((month === 12 && day >= 26) || (month === 1 && day <= 3)) {
    return {
      themeId: "lunar-custom",
      holidayNameZh: "跨年元旦",
      holidayNameEn: "Happy New Year",
      badgeText: "📅 近期節日偵測：跨年元旦 Happy New Year",
      currentDateStr,
      presetOverride: NEW_YEAR_TEMPLATE,
      quickHolidayChip: null,
    };
  }

  if ((month === 1 && day >= 4) || (month === 2 && day <= 20)) {
    return {
      themeId: "lunar-custom",
      holidayNameZh: "農曆新年",
      holidayNameEn: "Lunar New Year",
      badgeText: "📅 近期節日偵測：農曆新年 Lunar New Year",
      currentDateStr,
      presetOverride: null,
      quickHolidayChip,
    };
  }

  if ((month === 6 && day >= 20) || (month === 7 && day <= 5)) {
    return {
      themeId: "lunar-custom",
      holidayNameZh: "美國國慶日",
      holidayNameEn: "4th of July",
      badgeText: "📅 近期節日偵測：美國國慶 4th of July",
      currentDateStr,
      presetOverride: JULY_4_TEMPLATE,
      quickHolidayChip: null,
    };
  }

  if (month === 10) {
    return {
      themeId: "halloween-spooky",
      holidayNameZh: "萬聖節",
      holidayNameEn: "Halloween",
      badgeText: "📅 近期節日偵測：萬聖節 Halloween",
      currentDateStr,
      presetOverride: null,
      quickHolidayChip: null,
    };
  }

  if (month === 11) {
    return {
      themeId: "thanksgiving-harvest",
      holidayNameZh: "感恩節",
      holidayNameEn: "Thanksgiving",
      badgeText: "📅 近期節日偵測：感恩節 Thanksgiving",
      currentDateStr,
      presetOverride: null,
      quickHolidayChip: null,
    };
  }

  return {
    themeId: "classic-boba",
    holidayNameZh: "日常手搖主題",
    holidayNameEn: "Classic Boba",
    badgeText: quickHolidayChip
      ? `📅 近期節日偵測：${quickHolidayChip.labelZh} ${quickHolidayChip.labelEn} (${quickHolidayChip.dateLabel})`
      : "📅 日常主題偵測：經典手搖插畫 Classic Boba",
    currentDateStr,
    presetOverride: null,
    quickHolidayChip,
  };
}
