import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const AI_ACTIONS = [
  'write',
  'improve',
  'shorten',
  'expand',
  'fix',
  'tone',
  'headline',
  'hashtags',
  'translate',
  'custom',
] as const;
export const AI_TONES = [
  'friendly',
  'business',
  'selling',
  'humorous',
] as const;
export const AI_LANGUAGES = ['ru', 'en'] as const;
export const AI_TEXT_MAX = 10_000;

export class AiTextDto {
  @IsIn(AI_ACTIONS)
  action: (typeof AI_ACTIONS)[number];

  // the text of the post, or the topic for "write"
  @IsOptional()
  @IsString()
  @MaxLength(AI_TEXT_MAX)
  text?: string;

  // for "custom"
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instruction?: string;

  @IsOptional()
  @IsIn(AI_TONES)
  tone?: (typeof AI_TONES)[number];

  // target of "translate"
  @IsOptional()
  @IsIn(AI_LANGUAGES)
  language?: (typeof AI_LANGUAGES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(12)
  interfaceLanguage?: string;

  // the channel's network, empty for all of them
  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  platform?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxLength?: number;
}
