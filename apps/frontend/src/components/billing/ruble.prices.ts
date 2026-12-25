// Prices shown to Russian readers while payments are off, the same as on the
// landing page (landing/content/ru.json). Nothing charges by this table
const RUBLES: Record<string, { month: number; year: number }> = {
  FREE: { month: 0, year: 0 },
  STANDARD: { month: 690, year: 6900 },
  PRO: { month: 1290, year: 12900 },
  ULTIMATE: { month: 2990, year: 29900 },
};

export const rublePrice = (tier: string, yearly: boolean): number | undefined =>
  RUBLES[tier]?.[yearly ? 'year' : 'month'];
