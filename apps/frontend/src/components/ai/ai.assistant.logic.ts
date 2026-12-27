// The parts of the assistant that need no browser

export const AI_ACTIONS = [
  { key: 'write', label: ['ai_action_write', 'Write about a topic'] },
  { key: 'improve', label: ['ai_action_improve', 'Improve'] },
  { key: 'shorten', label: ['ai_action_shorten', 'Shorten'] },
  { key: 'expand', label: ['ai_action_expand', 'Expand'] },
  { key: 'fix', label: ['ai_action_fix', 'Fix mistakes'] },
  { key: 'tone', label: ['ai_action_tone', 'Change the tone'] },
  { key: 'headline', label: ['ai_action_headline', 'Suggest a first line'] },
  { key: 'hashtags', label: ['ai_action_hashtags', 'Add hashtags'] },
  { key: 'translate', label: ['ai_action_translate', 'Translate'] },
  { key: 'custom', label: ['ai_action_custom', 'My own instruction'] },
] as const;

export type AiAction = (typeof AI_ACTIONS)[number]['key'];

export const AI_TONE_OPTIONS = [
  { key: 'friendly', label: ['ai_tone_friendly', 'Friendly'] },
  { key: 'business', label: ['ai_tone_business', 'Business'] },
  { key: 'selling', label: ['ai_tone_selling', 'Selling'] },
  { key: 'humorous', label: ['ai_tone_humorous', 'Humorous'] },
] as const;

export const AI_TRANSLATE_OPTIONS = [
  { key: 'ru', label: ['ai_language_ru', 'Russian'] },
  { key: 'en', label: ['ai_language_en', 'English'] },
] as const;

// the networks whose post settings have the "made with AI" mark for pictures
export const AI_LABEL_PROVIDERS = [
  'facebook',
  'instagram',
  'instagram-standalone',
  'threads',
  'x',
];

export const hasAiLabel = (identifiers: string[]) =>
  identifiers.some((identifier) => AI_LABEL_PROVIDERS.includes(identifier));

// editor nodes, not HTML: what the model answered is only ever text
export const textToNodes = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) =>
      line
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph' }
    );

export const buildAiRequest = ({
  action,
  source,
  topic,
  instruction,
  tone,
  language,
  platform,
  maxLength,
  interfaceLanguage,
}: {
  action: AiAction;
  source: string;
  topic: string;
  instruction: string;
  tone: string;
  language: string;
  platform?: string;
  maxLength?: number;
  interfaceLanguage: string;
}) => ({
  action,
  text: action === 'write' ? topic : source,
  interfaceLanguage,
  ...(action === 'custom' ? { instruction } : {}),
  ...(action === 'tone' ? { tone } : {}),
  ...(action === 'translate' ? { language } : {}),
  ...(platform && platform !== 'global' ? { platform } : {}),
  ...(maxLength ? { maxLength } : {}),
});

export const aiErrorText = (code?: string): [string, string] => {
  switch (code) {
    case 'AI_LIMIT':
      return [
        'ai_error_limit',
        'The monthly AI limit of your plan is used up.',
      ];
    case 'AI_BUSY':
      return ['ai_error_busy', 'AI is busy, try again in a minute.'];
    case 'AI_UNAVAILABLE':
    case 'AI_OFF':
      return ['ai_error_unavailable', 'AI is temporarily unavailable.'];
    case 'AI_REJECTED':
      return [
        'ai_error_rejected',
        'The AI service did not accept this request, change it.',
      ];
    default:
      return ['ai_error_failed', 'Could not do it, try again.'];
  }
};
