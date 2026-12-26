import { IsIn } from 'class-validator';

export class TelegramLinkDto {
  @IsIn(['ru', 'en'])
  language: 'ru' | 'en';
}
