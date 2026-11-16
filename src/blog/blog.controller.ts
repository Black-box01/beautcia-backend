import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BlogService } from './blog.service';
import { SeoScoringService } from './seo-scoring.service';
import { CreateBlogDto } from './dto/create-blog.dto';
import { UpdateBlogDto } from './dto/update-blog.dto';
import { AnalyzeBlogDto } from './dto/analyze-blog.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Cacheable, InvalidateCache } from '../cache/cache.decorators';

@Controller('blog')
export class BlogController {
  constructor(
    private readonly blogService: BlogService,
    private readonly seoScoringService: SeoScoringService,
  ) {}

  @Get()
  @Cacheable('blog', 120)
  async findAll(
    @Query('status') status?: string,
    @Query('siteId') siteId: string = 'main_website',
  ) {
    const posts = await this.blogService.findAll(siteId, status);
    return { success: true, data: posts };
  }

  @Get('by-slug/:slug')
  @Cacheable('blog', 120)
  async findBySlug(@Param('slug') slug: string) {
    const post = await this.blogService.findBySlug(slug);
    return { success: true, data: post };
  }

  @Get(':id')
  @Cacheable('blog', 120)
  async findOne(@Param('id') id: string) {
    const post = await this.blogService.findOne(id);
    return { success: true, data: post };
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('blog')
  async create(@Body() createBlogDto: CreateBlogDto) {
    const post = await this.blogService.create(createBlogDto);
    return { success: true, data: post };
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('blog')
  async update(@Param('id') id: string, @Body() updateBlogDto: UpdateBlogDto) {
    const post = await this.blogService.update(id, updateBlogDto);
    return { success: true, data: post };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('blog')
  async remove(@Param('id') id: string) {
    await this.blogService.remove(id);
    return { success: true, message: 'Blog post deleted successfully' };
  }

  @Post(':id/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('blog')
  async publish(@Param('id') id: string) {
    const post = await this.blogService.publish(id);
    return { success: true, data: post };
  }

  @Post('analyze')
  async analyze(@Body() analyzeDto: AnalyzeBlogDto) {
    const result = this.seoScoringService.analyze(analyzeDto);
    return { success: true, data: result };
  }
}
