import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsObject,
} from 'class-validator';

export class CreateContentItemDto {
  @IsOptional()
  @IsString()
  siteId?: string;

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
