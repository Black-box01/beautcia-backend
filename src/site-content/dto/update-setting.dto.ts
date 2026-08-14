import { IsString, IsOptional } from 'class-validator';

export class UpdateSettingDto {
  @IsString()
  group: string;

  @IsString()
  key: string;

  @IsOptional()
  @IsString()
  value?: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  type?: string;
}
