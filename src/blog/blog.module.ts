import { Module } from '@nestjs/common';
import { BlogService } from './blog.service';
import { SeoScoringService } from './seo-scoring.service';
import { BlogController } from './blog.controller';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [BlogController],
  providers: [BlogService, SeoScoringService],
  exports: [BlogService, SeoScoringService],
})
export class BlogModule {}
