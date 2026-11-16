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
import { FaqService } from './faq.service';
import { CreateFaqDto } from './dto/create-faq.dto';
import { UpdateFaqDto } from './dto/update-faq.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Cacheable, InvalidateCache } from '../cache/cache.decorators';

@Controller('faqs')
export class FaqController {
  constructor(private readonly faqService: FaqService) {}

  @Get()
  @Cacheable('faqs', 300)
  async findAll(@Query('siteId') siteId: string = 'main_website') {
    const faqs = await this.faqService.findAll(siteId);
    return { success: true, data: faqs };
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const faq = await this.faqService.findOne(id);
    return { success: true, data: faq };
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('faqs')
  async create(@Body() createFaqDto: CreateFaqDto) {
    const faq = await this.faqService.create(createFaqDto);
    return { success: true, data: faq };
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('faqs')
  async update(@Param('id') id: string, @Body() updateFaqDto: UpdateFaqDto) {
    const faq = await this.faqService.update(id, updateFaqDto);
    return { success: true, data: faq };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('faqs')
  async remove(@Param('id') id: string) {
    await this.faqService.remove(id);
    return { success: true, message: 'FAQ deleted successfully' };
  }
}
