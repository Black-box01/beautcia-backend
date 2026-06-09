import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { ReceiptService } from './receipt.service';

@Module({
  providers: [EmailService, ReceiptService],
  exports: [EmailService, ReceiptService],
})
export class EmailModule {}
