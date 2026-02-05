import { IsString, IsNumber, IsOptional, IsUUID } from 'class-validator';

export class CreateServiceDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  category: string;

  @IsNumber()
  price: number;

  @IsNumber()
  @IsOptional()
  duration?: number;

  @IsString()
  @IsOptional()
  imageUrl?: string;

  @IsNumber()
  @IsOptional()
  onSitePrice?: number;

  @IsNumber()
  @IsOptional()
  homeServicePrice?: number;

  @IsUUID()
  @IsOptional()
  businessId?: string;
}
