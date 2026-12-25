// An access grant this far ahead was given without an end
const FAR_YEARS = 20;

export const isOpenEnded = (expiresAt: string, now = new Date()): boolean =>
  new Date(expiresAt).getFullYear() - now.getFullYear() > FAR_YEARS;
