import type { AnnouncementIllustrationTheme } from "@/types/announcement";
import type { TrilingualPosterFields } from "./language-utils";

export interface HolidayTemplateOverride extends TrilingualPosterFields {
  customScene: string;
}

export type QuickHolidayId =
  | "new-year"
  | "lunar-new-year"
  | "valentines"
  | "mothers-day"
  | "july-4"
  | "mid-autumn"
  | "halloween"
  | "thanksgiving"
  | "christmas";

export interface QuickHolidaySuggestion extends HolidayTemplateOverride {
  id: QuickHolidayId;
  labelZh: string;
  labelEn: string;
  /** Exact upcoming Gregorian date formatted as MM/DD/YYYY (e.g. 01/01/2027) */
  dateLabel: string;
  daysUntil: number;
  themeId: AnnouncementIllustrationTheme;
}

export interface HolidayCalendarRecommendation {
  holidayId: QuickHolidayId | "classic-boba";
  themeId: AnnouncementIllustrationTheme;
  holidayNameZh: string;
  holidayNameEn: string;
  /** Exact upcoming holiday date formatted as MM/DD/YYYY (e.g. 01/01/2027), or null for everyday mode */
  holidayDateStr: string | null;
  /** Days remaining from today until the detected upcoming holiday (>= 0), or null for everyday mode */
  daysUntil: number | null;
  /** Localized Chinese badge text */
  badgeTextZh: string;
  /** Localized English badge text */
  badgeTextEn: string;
  /** Default badge text (Chinese) kept for backward compatibility */
  badgeText: string;
  currentDateStr: string;
  /** Optional scene & trilingual copy preset override (always populated for date-accurate templates like New Year 2027, Lunar New Year, Valentine's, July 4th, etc.) */
  presetOverride?: HolidayTemplateOverride | null;
  /** Secondary upcoming holiday quick-load chip (e.g. Lunar New Year right after New Year's Day, or Valentine's right after Lunar New Year) */
  quickHolidayChip: QuickHolidaySuggestion | null;
}

// Exact Gregorian dates for Lunar New Year Day 1 (農曆正月初一)
const LUNAR_NEW_YEAR_DATES: Record<number, [number, number]> = {
  2025: [1, 29],
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
  2030: [2, 3],
  2031: [1, 23],
  2032: [2, 11],
  2033: [1, 31],
  2034: [2, 19],
  2035: [2, 8],
};

// Exact Gregorian dates for Mid-Autumn Festival (中秋節, 8th Lunar Month Day 15)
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

function getMothersDayDate(year: number): Date {
  // 2nd Sunday of May
  const mayFirst = new Date(year, 4, 1);
  const firstDow = mayFirst.getDay();
  const firstSundayDay = firstDow === 0 ? 1 : 8 - firstDow;
  return new Date(year, 4, firstSundayDay + 7);
}

function getThanksgivingDate(year: number): Date {
  // 4th Thursday of November
  const novFirst = new Date(year, 10, 1);
  const firstDow = novFirst.getDay();
  const firstThursdayDay = 1 + ((4 - firstDow + 7) % 7);
  return new Date(year, 10, firstThursdayDay + 21);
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

export function formatMMDDYYYY(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const y = date.getFullYear();
  return `${m}/${d}/${y}`;
}

/**
 * Returns the upcoming New Year's Day year for a given date.
 * - On Jan 1 (New Year's Day itself): returns `now.getFullYear()` (e.g. 2027 on 2027-01-01).
 * - From Jan 2 through Dec 31: Jan 1 of the current year has already passed, so
 *   the upcoming New Year's Day is `now.getFullYear() + 1` (e.g. 2027 on 2026-12-26).
 */
export function getUpcomingNewYearYear(now: Date = new Date()): number {
  if (now.getMonth() === 0 && now.getDate() === 1) {
    return now.getFullYear();
  }
  return now.getFullYear() + 1;
}

export function buildNewYearTemplate(targetYear: number): HolidayTemplateOverride {
  const eveYear = targetYear - 1;
  return {
    headlineEn: `Happy New Year ${targetYear}!`,
    headlineEs: `¡Feliz Año Nuevo ${targetYear}!`,
    headlineZhTW: `${targetYear} 跨年元旦快樂！`,
    ribbonEn: `NEW YEAR HOURS · 01/01/${targetYear}`,
    ribbonEs: `HORARIO DE AÑO NUEVO · 01/01/${targetYear}`,
    ribbonZhTW: `${targetYear} 跨年元旦營業時間`,
    detailsEn: `Dec 31, ${eveYear} (New Year's Eve): Open until 6:00 PM\nJan 1, ${targetYear} (New Year's Day): 12:00 PM – 9:00 PM\nThank you for an amazing year!`,
    detailsEs: `31 de dic, ${eveYear} (Víspera de Año Nuevo): Abierto hasta las 6:00 PM\n1 de ene, ${targetYear} (Año Nuevo): 12:00 PM – 9:00 PM\n¡Gracias por un año increíble!`,
    detailsZhTW: `12/31 (跨年夜) 營業至 18:00\n01/01/${targetYear} (元旦) 12:00 – 21:00 歡慶新年\n感謝一年來的支持，祝您 ${targetYear} 新年快樂！`,
    footerEn: `GOTCHA Drinks & Dessert · Cheers To A Sweet ${targetYear}`,
    footerEs: `GOTCHA Drinks & Dessert · ¡Brindemos por un Dulce ${targetYear}!`,
    footerZhTW: `GOTCHA 嗑茶 · 敬祝 ${targetYear} 新年快樂`,
    customScene:
      "午夜燦爛煙火在天空角落綻放、飄落金色拉炮彩帶、戴著派對帽微笑舉杯的可愛珍奶杯與珍珠角色、精緻倒數時鐘與溫暖派對金光",
  };
}

function buildLunarNewYearTemplate(
  targetYear: number,
  date: Date
): HolidayTemplateOverride {
  const dateLabel = formatMMDDYYYY(date);
  const shortDate = `${date.getMonth() + 1}/${date.getDate()}`;
  const eveDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  const eveShort = `${eveDate.getMonth() + 1}/${eveDate.getDate()}`;
  const day3 = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 2);
  const day3Short = `${day3.getMonth() + 1}/${day3.getDate()}`;

  return {
    headlineEn: `Happy Lunar New Year ${targetYear}!`,
    headlineEs: `¡Feliz Año Nuevo Lunar ${targetYear}!`,
    headlineZhTW: `${targetYear} 農曆新年快樂！`,
    ribbonEn: `LUNAR NEW YEAR HOURS · ${dateLabel}`,
    ribbonEs: `HORARIO AÑO NUEVO LUNAR · ${dateLabel}`,
    ribbonZhTW: `春節營業時間公告 (${shortDate})`,
    detailsEn: `Lunar New Year's Eve (${eveShort}): 11:00 AM – 5:00 PM\nLunar New Year Day 1–2 (${shortDate}): Closed for Family Celebration\nReopening ${day3Short}: Normal Hours 11:00 AM – 9:00 PM`,
    detailsEs: `Víspera (${eveShort}): 11:00 AM – 5:00 PM\nAño Nuevo Lunar (${shortDate}): Cerrado por Celebración Familiar\nReabrimos ${day3Short}: Horario Regular 11:00 AM – 9:00 PM`,
    detailsZhTW: `除夕 (${eveShort}) 11:00 – 17:00 提前打烊\n初一至初二 (${shortDate} 起) 全店公休\n初三 (${day3Short}) 起恢復正常營業 11:00 – 21:00`,
    footerEn: "GOTCHA Drinks & Dessert · Wishing You Prosperity",
    footerEs: "GOTCHA Drinks & Dessert · ¡Próspero Año Nuevo Lunar!",
    footerZhTW: "GOTCHA 嗑茶 · 敬祝新春大吉",
    customScene:
      "喜慶紅金燈籠、祥雲、綻放梅花與拿著春聯的可愛微笑珍奶杯與珍珠吉祥物",
  };
}

function buildValentinesTemplate(date: Date): HolidayTemplateOverride {
  const dateLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Happy Valentine's Day!",
    headlineEs: "¡Feliz Día de San Valentín!",
    headlineZhTW: "情人節快樂！",
    ribbonEn: `SWEET FOR TWO · ${dateLabel}`,
    ribbonEs: `DULCE PARA DOS · ${dateLabel}`,
    ribbonZhTW: "情人節甜蜜限定 (2/14)",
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

function buildMothersDayTemplate(date: Date): HolidayTemplateOverride {
  const mdLabel = `${date.getMonth() + 1}/${date.getDate()}`;
  const fullLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Happy Mother's Day!",
    headlineEs: "¡Feliz Día de las Madres!",
    headlineZhTW: "母親節快樂！",
    ribbonEn: `THANK YOU MOM · ${fullLabel}`,
    ribbonEs: `¡GRACIAS MAMÁ! · ${fullLabel}`,
    ribbonZhTW: `母親節感恩優惠 (${mdLabel})`,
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

function buildJuly4Template(date: Date): HolidayTemplateOverride {
  const fullLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Happy 4th of July!",
    headlineEs: "¡Feliz 4 de Julio!",
    headlineZhTW: "美國國慶日快樂！",
    ribbonEn: `HOLIDAY HOURS · ${fullLabel}`,
    ribbonEs: `HORARIO FESTIVO · ${fullLabel}`,
    ribbonZhTW: "國慶日營業時間 (7/4)",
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
}

function buildMidAutumnTemplate(date: Date): HolidayTemplateOverride {
  const maLabel = `${date.getMonth() + 1}/${date.getDate()}`;
  const fullLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Happy Mid-Autumn Festival!",
    headlineEs: "¡Feliz Festival de Medio Otoño!",
    headlineZhTW: "中秋節快樂！",
    ribbonEn: `MOON FESTIVAL HOURS · ${fullLabel}`,
    ribbonEs: `HORARIO FESTIVO · ${fullLabel}`,
    ribbonZhTW: `中秋團圓營業時間 (${maLabel})`,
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

function buildHalloweenTemplate(date: Date): HolidayTemplateOverride {
  const fullLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Happy Halloween!",
    headlineEs: "¡Feliz Halloween!",
    headlineZhTW: "萬聖節快樂！",
    ribbonEn: `TRICK OR BOBA · ${fullLabel}`,
    ribbonEs: `DULCE O BOBA · ${fullLabel}`,
    ribbonZhTW: "萬聖節限定活動 (10/31)",
    detailsEn:
      "Oct 30 – Oct 31: Visit in Costume for 12% Off All Drinks\nPlus a free limited-edition Halloween sticker while supplies last!",
    detailsEs:
      "30 – 31 de oct: Ven disfrazado y obtén 12% de descuento en bebidas\n¡Más un sticker edición limitada de Halloween!",
    detailsZhTW:
      "10/30 – 10/31 變裝來店享飲品 88 折\n打卡再贈限定萬聖手繪貼紙乙張，送完為止！",
    footerEn: "GOTCHA Drinks & Dessert · Spooky Sweet Sips",
    footerEs: "GOTCHA Drinks & Dessert · Dulces Sorbos de Halloween",
    footerZhTW: "GOTCHA 嗑茶 · 萬聖甜蜜好茶",
    customScene:
      "可愛友善的小幽靈、騎掃帚的小女巫、發光南瓜燈、戴巫師帽的微笑珍珠角色與滿月下的快樂珍奶杯",
  };
}

function buildThanksgivingTemplate(date: Date): HolidayTemplateOverride {
  const thDay = date.getDate();
  const friDay = thDay + 1;
  const fullLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Happy Thanksgiving!",
    headlineEs: "¡Feliz Día de Acción de Gracias!",
    headlineZhTW: "感恩節快樂！",
    ribbonEn: `WE WILL BE CLOSED · ${fullLabel}`,
    ribbonEs: `ESTAREMOS CERRADOS · ${fullLabel}`,
    ribbonZhTW: `感恩節公休公告 (11/${thDay})`,
    detailsEn: `Closed Thursday, Nov ${thDay} for Thanksgiving\nReopening Friday, Nov ${friDay} at 11:00 AM\nThank you for your warm support!`,
    detailsEs: `Cerrado el jueves ${thDay} de nov por Acción de Gracias\nReabrimos el viernes ${friDay} de nov a las 11:00 AM\n¡Gracias por su cálido apoyo!`,
    detailsZhTW: `11/${thDay} (四) 感恩節全店公休一日\n11/${friDay} (五) 11:00 恢復正常營業\n感謝您一直以來的支持與喜愛！`,
    footerEn: "GOTCHA Drinks & Dessert · Grateful For You",
    footerEs: "GOTCHA Drinks & Dessert · Agradecidos Contigo",
    footerZhTW: "GOTCHA 嗑茶 · 感恩有您相伴",
    customScene:
      "開心微笑的清教徒火雞、秋日楓葉、南瓜、金色麥田與角落的冰珍珠奶茶杯",
  };
}

function buildChristmasTemplate(date: Date): HolidayTemplateOverride {
  const fullLabel = formatMMDDYYYY(date);
  return {
    headlineEn: "Merry Christmas!",
    headlineEs: "¡Feliz Navidad!",
    headlineZhTW: "聖誕快樂！",
    ribbonEn: `WE WILL BE CLOSED · ${fullLabel}`,
    ribbonEs: `ESTAREMOS CERRADOS · ${fullLabel}`,
    ribbonZhTW: "聖誕假期店休 (12/25)",
    detailsEn:
      "Dec 24 (Christmas Eve): 11:00 AM – 6:00 PM\nDec 25 (Christmas Day): Closed\nDec 26: Normal Hours Resume",
    detailsEs:
      "24 de dic (Nochebuena): 11:00 AM – 6:00 PM\n25 de dic (Navidad): Cerrado\n26 de dic: Horario Regular",
    detailsZhTW:
      "12/24 (平安夜) 11:00 – 18:00 提前打烊\n12/25 (聖誕節) 全店公休\n12/26 起恢復正常營業",
    footerEn: "GOTCHA Drinks & Dessert · Wishing You Warm Holidays",
    footerEs: "GOTCHA Drinks & Dessert · ¡Felices Fiestas!",
    footerZhTW: "GOTCHA 嗑茶 · 祝您佳節愉快",
    customScene:
      "慈祥歡樂的聖誕老人騎乘馴鹿雪橇在天空角落、雪白松樹、飄雪溫暖燈串與戴聖誕帽的微笑珍奶杯和珍珠角色",
  };
}

export const EXTRA_DEFAULT_SCENE_PROMPTS: readonly string[] = [
  buildNewYearTemplate(2027).customScene,
  buildLunarNewYearTemplate(2027, new Date(2027, 1, 6)).customScene,
  buildValentinesTemplate(new Date(2027, 1, 14)).customScene,
  buildMothersDayTemplate(new Date(2027, 4, 9)).customScene,
  buildJuly4Template(new Date(2027, 6, 4)).customScene,
  buildMidAutumnTemplate(new Date(2027, 8, 15)).customScene,
];

interface CalendarHolidayCandidate {
  id: QuickHolidayId;
  themeId: AnnouncementIllustrationTheme;
  labelZh: string;
  labelEn: string;
  date: Date;
  daysUntil: number;
  /** Number of days ahead of the holiday during which it becomes the primary recommended upcoming theme */
  leadDays: number;
  buildTemplate: () => HolidayTemplateOverride;
}

function buildHolidayCandidatesForYear(
  year: number,
  now: Date
): CalendarHolidayCandidate[] {
  const newYearDate = new Date(year, 0, 1);
  const lunarTuple = LUNAR_NEW_YEAR_DATES[year] ?? [2, 1];
  const lunarDate = new Date(year, lunarTuple[0] - 1, lunarTuple[1]);
  const valentinesDate = new Date(year, 1, 14);
  const mothersDate = getMothersDayDate(year);
  const july4Date = new Date(year, 6, 4);
  const midAutumnTuple = MID_AUTUMN_DATES[year] ?? [9, 25];
  const midAutumnDate = new Date(
    year,
    midAutumnTuple[0] - 1,
    midAutumnTuple[1]
  );
  const halloweenDate = new Date(year, 9, 31);
  const thanksgivingDate = getThanksgivingDate(year);
  const christmasDate = new Date(year, 11, 25);

  const items: Array<Omit<CalendarHolidayCandidate, "daysUntil">> = [
    {
      id: "new-year",
      themeId: "new-year",
      labelZh: `跨年元旦`,
      labelEn: `New Year's Day`,
      date: newYearDate,
      leadDays: 30,
      buildTemplate: () => buildNewYearTemplate(year),
    },
    {
      id: "lunar-new-year",
      themeId: "lunar-custom",
      labelZh: "農曆新年",
      labelEn: "Lunar New Year",
      date: lunarDate,
      leadDays: 38,
      buildTemplate: () => buildLunarNewYearTemplate(year, lunarDate),
    },
    {
      id: "valentines",
      themeId: "lunar-custom",
      labelZh: "情人節",
      labelEn: "Valentine's Day",
      date: valentinesDate,
      leadDays: 14,
      buildTemplate: () => buildValentinesTemplate(valentinesDate),
    },
    {
      id: "mothers-day",
      themeId: "lunar-custom",
      labelZh: "母親節",
      labelEn: "Mother's Day",
      date: mothersDate,
      leadDays: 21,
      buildTemplate: () => buildMothersDayTemplate(mothersDate),
    },
    {
      id: "july-4",
      themeId: "lunar-custom",
      labelZh: "美國國慶日",
      labelEn: "4th of July",
      date: july4Date,
      leadDays: 21,
      buildTemplate: () => buildJuly4Template(july4Date),
    },
    {
      id: "mid-autumn",
      themeId: "lunar-custom",
      labelZh: "中秋節",
      labelEn: "Mid-Autumn Festival",
      date: midAutumnDate,
      leadDays: 21,
      buildTemplate: () => buildMidAutumnTemplate(midAutumnDate),
    },
    {
      id: "halloween",
      themeId: "halloween-spooky",
      labelZh: "萬聖節",
      labelEn: "Halloween",
      date: halloweenDate,
      leadDays: 30,
      buildTemplate: () => buildHalloweenTemplate(halloweenDate),
    },
    {
      id: "thanksgiving",
      themeId: "thanksgiving-harvest",
      labelZh: "感恩節",
      labelEn: "Thanksgiving",
      date: thanksgivingDate,
      leadDays: 28,
      buildTemplate: () => buildThanksgivingTemplate(thanksgivingDate),
    },
    {
      id: "christmas",
      themeId: "christmas-winter",
      labelZh: "聖誕節",
      labelEn: "Christmas",
      date: christmasDate,
      leadDays: 30,
      buildTemplate: () => buildChristmasTemplate(christmasDate),
    },
  ];

  return items.map((item) => ({
    ...item,
    daysUntil: daysBetweenLocalDates(now, item.date),
  }));
}

function formatCountdownZh(daysUntil: number): string {
  if (daysUntil === 0) return "就是今天";
  if (daysUntil === 1) return "就是明天";
  return `還有 ${daysUntil} 天`;
}

function formatCountdownEn(daysUntil: number): string {
  if (daysUntil === 0) return "Today";
  if (daysUntil === 1) return "Tomorrow";
  return `in ${daysUntil} days`;
}

function candidateToQuickChip(
  c: CalendarHolidayCandidate
): QuickHolidaySuggestion {
  const tpl = c.buildTemplate();
  return {
    id: c.id,
    labelZh: c.labelZh,
    labelEn: c.labelEn,
    dateLabel: formatMMDDYYYY(c.date),
    daysUntil: c.daysUntil,
    themeId: c.themeId,
    ...tpl,
  };
}

/**
 * Precision Upcoming Holiday Detector (Strict `daysUntil >= 0` chronological ordering).
 *
 * - NEVER recommends a holiday whose exact Gregorian date has already passed
 *   (e.g., on Nov 27 after Thanksgiving, switches immediately to Christmas 12/25;
 *    on Dec 26 after Christmas, switches immediately to New Year's Day 01/01/2027;
 *    on Jan 2 after New Year's Day, switches immediately to Lunar New Year).
 * - Always picks the nearest upcoming holiday in chronological order across
 *   both the current year and next year (`year` & `year + 1`).
 */
export function detectUpcomingHoliday(
  now: Date = new Date()
): HolidayCalendarRecommendation {
  const year = now.getFullYear();
  const currentDateStr = formatYYYYMMDD(now);

  // Collect all holidays in this year and next year, keeping ONLY strictly upcoming or today (`daysUntil >= 0`)
  const upcoming = [
    ...buildHolidayCandidatesForYear(year, now),
    ...buildHolidayCandidatesForYear(year + 1, now),
  ]
    .filter((c) => c.daysUntil >= 0)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  const nearest = upcoming[0];
  const secondNearest = upcoming[1];

  // If the nearest upcoming holiday is within its active lead window, recommend it directly
  if (nearest && nearest.daysUntil <= nearest.leadDays) {
    const dateStr = formatMMDDYYYY(nearest.date);
    const countdownZh = formatCountdownZh(nearest.daysUntil);
    const countdownEn = formatCountdownEn(nearest.daysUntil);
    const badgeTextZh = `📅 近期節日偵測：${nearest.labelZh} (${dateStr} · ${countdownZh})`;
    const badgeTextEn = `📅 Upcoming: ${nearest.labelEn} (${dateStr} · ${countdownEn})`;

    // Surface the next upcoming holiday as a 1-click quick chip when it is within 45 days
    // (e.g. on Dec 26, Primary = New Year 01/01/2027, Quick Chip = Lunar New Year 02/06/2027)
    const quickHolidayChip =
      secondNearest && secondNearest.daysUntil <= 45
        ? candidateToQuickChip(secondNearest)
        : null;

    return {
      holidayId: nearest.id,
      themeId: nearest.themeId,
      holidayNameZh: nearest.labelZh,
      holidayNameEn: nearest.labelEn,
      holidayDateStr: dateStr,
      daysUntil: nearest.daysUntil,
      badgeTextZh,
      badgeTextEn,
      badgeText: badgeTextZh,
      currentDateStr,
      presetOverride: nearest.buildTemplate(),
      quickHolidayChip,
    };
  }

  // Outside any major holiday lead window -> default to Classic Boba everyday theme,
  // while still displaying the next upcoming holiday chip if within 45 days.
  const quickHolidayChip =
    nearest && nearest.daysUntil <= 45 ? candidateToQuickChip(nearest) : null;

  const badgeTextZh = quickHolidayChip
    ? `📅 日常主題 · 下一節日：${quickHolidayChip.labelZh} (${quickHolidayChip.dateLabel})`
    : "📅 日常主題偵測：經典手搖插畫 Classic Boba";
  const badgeTextEn = quickHolidayChip
    ? `📅 Everyday Theme · Next: ${quickHolidayChip.labelEn} (${quickHolidayChip.dateLabel})`
    : "📅 Everyday Theme: Classic Boba Mascot";

  return {
    holidayId: "classic-boba",
    themeId: "classic-boba",
    holidayNameZh: "日常手搖主題",
    holidayNameEn: "Classic Boba",
    holidayDateStr: quickHolidayChip?.dateLabel ?? null,
    daysUntil: quickHolidayChip?.daysUntil ?? null,
    badgeTextZh,
    badgeTextEn,
    badgeText: badgeTextZh,
    currentDateStr,
    presetOverride: null,
    quickHolidayChip,
  };
}
