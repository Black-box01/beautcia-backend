import { IsString, IsOptional, IsBoolean, IsNumber, IsObject } from 'class-validator';

export class CreateContentItemDto {
  @IsString()
  section: string;

  @IsOptional()
  @IsNumber()
  order?: number;

  @IsObject()
  data: Record<string, any>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
