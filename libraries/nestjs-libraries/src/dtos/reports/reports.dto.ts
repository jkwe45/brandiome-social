import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export const MAX_BRAND_NAME = 80;

export class ReportBrandingDto {
  // null or empty: the organization's name is used
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || null : value
  )
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(MAX_BRAND_NAME)
  // no control characters, and none that reorder or hide text
  @Matches(/^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u)
  name: string | null;
}

export class ReportPdfDto {
  @Type(() => Number)
  @IsIn([7, 30, 90])
  date: 7 | 30 | 90;

  @IsIn(['ru', 'en'])
  lang: 'ru' | 'en';

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  customer?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  integration?: string;
}
