import { Module } from '@nestjs/common';
import { MessagingGateway } from './messaging.gateway';
import { MessagingService } from './messaging.service';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  providers: [MessagingGateway, MessagingService],
  exports: [MessagingGateway, MessagingService],
})
export class MessagingModule {}