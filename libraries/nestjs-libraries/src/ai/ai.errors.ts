import { HttpException } from '@nestjs/common';

// The frontend words these by their code, the message is for the logs and the
// API. 402 is left alone: the app answers it with a dialog of its own
const REFUSALS = {
  AI_OFF: [403, 'AI is not available'],
  AI_LIMIT: [403, 'The monthly AI limit of your plan is used up'],
  AI_BUSY: [429, 'Too many AI requests, try again in a minute'],
  AI_UNAVAILABLE: [503, 'AI is temporarily unavailable'],
  AI_REJECTED: [422, 'The AI service did not accept this request'],
} as const;

export type AiRefusal = keyof typeof REFUSALS;

export const aiRefused = (code: AiRefusal) => {
  const [statusCode, message] = REFUSALS[code];
  return new HttpException({ statusCode, code, message }, statusCode);
};
