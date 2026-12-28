// Models, spending limits and the cautious reservations. Only the server reads
// these: a client never chooses a model
// translations are not counted towards the texts of a plan
export type AiKind = 'text' | 'picture' | 'translation';

const MICROS = 1_000_000;

export const toMicros = (usd: number) => Math.round(usd * MICROS);
export const toUsd = (micros: number) => micros / MICROS;

// held for one call until the provider says what it cost
export const AI_RESERVATION_MICROS: Record<AiKind, number> = {
  text: toMicros(0.05),
  picture: toMicros(0.2),
  translation: toMicros(0.005),
};

export const AI_CALLS_PER_MINUTE = 20;

const usd = (value: string | undefined, fallback: number) => {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

export const aiDailyUsd = () => usd(process.env.AI_DAILY_USD, 3);
export const aiMonthlyUsd = () => usd(process.env.AI_MONTHLY_USD, 30);

export const aiTextModel = () =>
  process.env.AI_TEXT_MODEL?.trim() || 'anthropic/claude-sonnet-5.6';
export const aiTranslateModel = () =>
  process.env.AI_TRANSLATE_MODEL?.trim() || 'anthropic/claude-haiku-5.5';
export const aiImageModel = () =>
  process.env.AI_IMAGE_MODEL?.trim() || 'google/gemini-nano-banana-3';
