import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

const RANGES = [7, 30, 90];

export class AnalyticsRangeDto {
  @Type(() => Number)
  @IsIn(RANGES)
  date: number;
}

export class AnalyticsPostsDto extends AnalyticsRangeDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  page?: number;

  @IsOptional()
  @IsIn(['date', 'channel'])
  sort?: 'date' | 'channel';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  dir?: 'asc' | 'desc';

  @IsOptional()
  @IsString()
  integration?: string;
}

export class AnalyticsPostMetricsDto extends AnalyticsRangeDto {
  // comma separated, never more than one page of the table
  @Transform(({ value }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value
  )
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  ids: string[];
}
