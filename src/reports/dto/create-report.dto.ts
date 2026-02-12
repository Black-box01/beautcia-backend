import { IsNotEmpty, IsString, IsOptional, IsUUID } from 'class-validator';

export class CreateReportDto {
  @IsNotEmpty()
  @IsUUID()
  bookingId: string;

  @IsNotEmpty()
  @IsString()
  reason: string;

  @IsOptional()
  @IsString()
  description?: string;
}
