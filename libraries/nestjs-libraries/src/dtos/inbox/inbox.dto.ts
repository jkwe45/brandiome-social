import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { LANGUAGE_NAMES } from '@gitroom/nestjs-libraries/ai/ai.prompts';

export class InboxPostsDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  integrationId?: string;

  @IsOptional()
  @IsIn(['all', 'waiting', 'answered', 'done', 'leads'])
  state?: string;

  @IsOptional()
  @IsIn(['waiting', 'newest', 'oldest'])
  sort?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  cursor?: string;
}

export class InboxPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  integrationId: string;

  // the platform's id of the post
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  postId: string;
}

export const INBOX_BRAND_VOICE_MAX = 500;

export class InboxSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(INBOX_BRAND_VOICE_MAX)
  brandVoice?: string;

  @IsOptional()
  @IsBoolean()
  leadEmails?: boolean;
}

export class InboxDraftDto {
  // the language to translate the options into; old open pages send nothing
  @IsOptional()
  @IsIn(Object.keys(LANGUAGE_NAMES))
  interfaceLanguage?: string;
}

export class InboxTranslateDto extends InboxPostDto {
  @IsOptional()
  @IsIn(Object.keys(LANGUAGE_NAMES))
  interfaceLanguage?: string;
}

export class InboxReplyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  message: string;

  // one id per written reply, so a repeated request is not sent twice
  @IsString()
  @Length(8, 64)
  requestId: string;

  @IsOptional()
  @IsBoolean()
  again?: boolean;
}
