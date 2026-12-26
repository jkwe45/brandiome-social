import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateApprovalLinkDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  postIds: string[];
}

export class ApprovalCandidatesDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  customer?: string;
}

export class ApprovalBadgesDto {
  // up to 200 ids separated by commas
  @IsString()
  @Matches(/^[^,]{1,64}(,[^,]{1,64}){0,199}$/)
  ids: string;
}

export class ApprovalDecisionDto {
  @IsIn(['APPROVED', 'CHANGES'])
  decision: 'APPROVED' | 'CHANGES';

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  displayName: string;

  // empty is the same as not sent, asking for changes needs a text
  @Transform(({ value }) => trim({ value }) || undefined)
  @ValidateIf((o) => o.decision === 'CHANGES' || o.comment !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  comment?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  version: string;
}
