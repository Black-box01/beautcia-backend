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
import { TestimonialsService } from './testimonials.service';
import { CreateTestimonialDto } from './dto/create-testimonial.dto';
import { UpdateTestimonialDto } from './dto/update-testimonial.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Cacheable, InvalidateCache } from '../cache/cache.decorators';

@Controller('testimonials')
export class TestimonialsController {
  constructor(private readonly testimonialsService: TestimonialsService) {}

  @Get()
  @Cacheable('testimonials', 300)
  async findAll(
    @Query('active') active?: string,
    @Query('siteId') siteId: string = 'main_website',
  ) {
    const activeOnly = active === 'true';
    const testimonials = await this.testimonialsService.findAll(
      siteId,
      activeOnly,
    );
    return { success: true, data: testimonials };
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const testimonial = await this.testimonialsService.findOne(id);
    return { success: true, data: testimonial };
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('testimonials')
  async create(@Body() createTestimonialDto: CreateTestimonialDto) {
    const testimonial =
      await this.testimonialsService.create(createTestimonialDto);
    return { success: true, data: testimonial };
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('testimonials')
  async update(
    @Param('id') id: string,
    @Body() updateTestimonialDto: UpdateTestimonialDto,
  ) {
    const testimonial = await this.testimonialsService.update(
      id,
      updateTestimonialDto,
    );
    return { success: true, data: testimonial };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('testimonials')
  async remove(@Param('id') id: string) {
    await this.testimonialsService.remove(id);
    return { success: true, message: 'Testimonial deleted successfully' };
  }
}
