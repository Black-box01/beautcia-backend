import { Module } from '@nestjs/common';
import { BlogService } from './blog.service';
import { BlogWebhookService } from './blog-webhook.service';
import { SeoScoringService } from './seo-scoring.service';
import { BlogController } from './blog.controller';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [BlogController],
  providers: [BlogService, BlogWebhookService, SeoScoringService],
  exports: [BlogService, BlogWebhookService, SeoScoringService],
})
export class BlogModule {}
