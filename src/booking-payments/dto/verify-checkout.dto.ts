import { IsString } from 'class-validator';

export class VerifyCheckoutDto {
  @IsString()
  transactionId: string;
}
