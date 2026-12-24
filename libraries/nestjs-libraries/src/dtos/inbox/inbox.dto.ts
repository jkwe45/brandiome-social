import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class InboxListDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  integrationId?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  unread?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  unanswered?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  cursor?: string;
}

export const INBOX_BRAND_VOICE_MAX = 500;

export class InboxSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(INBOX_BRAND_VOICE_MAX)
  brandVoice?: string;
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
