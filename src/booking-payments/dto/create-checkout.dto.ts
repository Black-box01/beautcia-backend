import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class CheckoutItemDto {
  @IsString()
  serviceId: string;

  @IsDateString()
  date: string;

  @IsOptional()
  @IsString()
  staffId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsString()
  recurrenceInterval?: string;

  @IsOptional()
  @IsDateString()
  recurrenceEndDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  recurrencePattern?: string;
}

export class CreateCheckoutDto {
  @IsIn([25, 50, 100])
  planPercentage: number;

  @IsUUID()
  idempotencyKey: string;

  @IsOptional()
  @IsIn(['flutterwave', 'wallet'])
  paymentMethod?: 'flutterwave' | 'wallet';

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items?: CheckoutItemDto[];

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  bookingIds?: string[];

  @IsOptional()
  @IsString()
  recurringRequestId?: string;
}
