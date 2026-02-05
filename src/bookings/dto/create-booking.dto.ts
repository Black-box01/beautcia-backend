import { IsString, IsDateString, IsOptional, IsEnum } from 'class-validator';

export enum PaymentMethod {
  BALANCE = 'balance',
  FLUTTERWAVE = 'flutterwave',
}

export class CreateBookingDto {
  @IsString()
  serviceId: string;

  @IsDateString()
  date: string;

  @IsOptional()
  @IsString()
  staffId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;
}
