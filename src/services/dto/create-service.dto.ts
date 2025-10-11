import { IsString, IsNumber, IsOptional, IsUUID } from 'class-validator';

export class CreateServiceDto {
  @IsString()
  name: string;

  @IsString()
  category: string;

  @IsNumber()
  price: number;

  @IsUUID()
  businessId: string;
}