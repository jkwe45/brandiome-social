import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class AccessLimitsDto {
  @IsInt()
  @Min(0)
  @Max(1000)
  channels: number;

  // null is unlimited, it has to be said: a missing value is refused
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(1000000)
  postsPerMonth: number | null;

  @IsInt()
  @Min(0)
  @Max(10000)
  aiImages: number;

  @IsInt()
  @Min(0)
  @Max(10000)
  xPosts: number;

  @IsBoolean()
  teamMembers: boolean;
}

const isGrant = (dto: SetAccessDto) => dto.type === 'GRANT';

export class SetAccessDto {
  @IsIn(['GRANT', 'PLAN'])
  type: 'GRANT' | 'PLAN';

  @ValidateIf((dto: SetAccessDto) => dto.type === 'PLAN')
  @IsIn(['STANDARD', 'PRO', 'ULTIMATE'])
  plan?: 'STANDARD' | 'PRO' | 'ULTIMATE';

  @ValidateIf(isGrant)
  @IsInt()
  @Min(0)
  @Max(1000)
  channels?: number;

  @ValidateIf((dto, value) => isGrant(dto) && value !== null)
  @IsInt()
  @Min(0)
  @Max(1000000)
  postsPerMonth?: number | null;

  @ValidateIf(isGrant)
  @IsInt()
  @Min(0)
  @Max(10000)
  aiImages?: number;

  @ValidateIf(isGrant)
  @IsInt()
  @Min(0)
  @Max(10000)
  xPosts?: number;

  @ValidateIf(isGrant)
  @IsBoolean()
  teamMembers?: boolean;

  @ValidateIf(isGrant)
  @IsBoolean()
  textAi?: boolean;

  // a paid plan assigned by hand always ends
  @ValidateIf((dto: SetAccessDto, value) => dto.type === 'PLAN' || !!value)
  @IsDateString()
  expiresAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateInviteDto extends AccessLimitsDto {
  @IsBoolean()
  textAi: boolean;

  @IsOptional()
  @IsDateString()
  accessExpiresAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsInt()
  @Min(1)
  @Max(90)
  linkDays: number;
}

export class InviteTokenDto {
  @IsString()
  @Length(20, 100)
  @Matches(/^[A-Za-z0-9_-]+$/)
  token: string;
}
