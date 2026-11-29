import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DIRECT_PAYMENT_METHODS = [
  'cash',
  'bank_transfer',
  'card',
  'mobile_money',
  'other',
] as const;

export class RecordDirectPaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000000000)
  amount: number;

  @IsIn(DIRECT_PAYMENT_METHODS)
  method: (typeof DIRECT_PAYMENT_METHODS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;

  @IsUUID()
  idempotencyKey: string;
}

export class RecordDirectRefundDto {
  @IsIn(DIRECT_PAYMENT_METHODS)
  method: (typeof DIRECT_PAYMENT_METHODS)[number];

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reference: string;

  @IsUUID()
  idempotencyKey: string;
}
