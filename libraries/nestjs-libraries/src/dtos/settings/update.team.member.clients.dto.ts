import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsString,
} from 'class-validator';

export class UpdateTeamMemberClientsDto {
  @IsDefined()
  @IsBoolean()
  limited: boolean;

  @IsDefined()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  clientIds: string[];
}
