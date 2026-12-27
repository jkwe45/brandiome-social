// The one switch for AI, read by the frontend server and the backend. The only
// provider that can be used is OpenRouter: an OpenAI key alone turns nothing on
export type AiMode = 'off' | 'admin' | 'on';

export const aiMode = (): AiMode => {
  const mode = process.env.AI_MODE?.trim().toLowerCase();
  return mode === 'on' || mode === 'admin' ? mode : 'off';
};

export const aiConfigured = () =>
  !!process.env.OPENROUTER_API_KEY?.trim() && aiMode() !== 'off';

export const aiAllowed = (isSuperAdmin?: boolean | null) =>
  aiConfigured() && (aiMode() === 'on' || !!isSuperAdmin);
