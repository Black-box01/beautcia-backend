import { Module } from '@nestjs/common';
import { WithdrawalService } from './withdrawal.service';
import { WithdrawalController } from './withdrawal.controller';
import { DatabaseService } from '../database/database.service';

@Module({
  controllers: [WithdrawalController],
  providers: [WithdrawalService, DatabaseService],
  exports: [WithdrawalService],
})
export class WithdrawalModule {}
