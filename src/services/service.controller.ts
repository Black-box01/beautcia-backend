import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  Request,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ServiceService } from './service.service';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('services')
@UseGuards(JwtAuthGuard)
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @Get()
  async findAll() {
    return this.serviceService.findAll();
  }

  @Get('business/:businessId')
  async findByBusiness(@Param('businessId') businessId: string) {
    return this.serviceService.findByBusiness(businessId);
  }

  @Get('business/:businessId/search')
  async searchByBusiness(
    @Param('businessId') businessId: string,
    @Query('q') query: string,
  ) {
    if (!query) {
      return [];
    }
    return this.serviceService.searchByBusiness(businessId, query);
  }

  @Get('filter')
  async filterServices(
    @Query('businessId') businessId?: string,
    @Query('category') category?: string,
    @Query('q') query?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const filterOptions: any = {};
    
    if (businessId) filterOptions.businessId = businessId;
    if (category) filterOptions.category = category;
    if (query) filterOptions.query = query;
    if (minPrice) filterOptions.minPrice = parseFloat(minPrice);
    if (maxPrice) filterOptions.maxPrice = parseFloat(maxPrice);
    if (limit) filterOptions.limit = parseInt(limit, 10);
    if (offset) filterOptions.offset = parseInt(offset, 10);
    
    return this.serviceService.filterServices(filterOptions);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.serviceService.findOne(id);
  }

  @Post('business/:businessId')
  @UsePipes(new ValidationPipe())
  async create(
    @Param('businessId') businessId: string,
    @Body() createServiceDto: CreateServiceDto,
    @Request() req,
  ) {
    // Check if user owns the business
    const business = await this.serviceService['prisma'].business.findUnique({
      where: { id: businessId },
    });

    if (!business || business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.serviceService.create(businessId, createServiceDto);
  }

  @Put(':id')
  @UsePipes(new ValidationPipe())
  async update(
    @Param('id') id: string,
    @Body() updateServiceDto: UpdateServiceDto,
    @Request() req,
  ) {
    // Check if user owns the business that the service belongs to
    const service = await this.serviceService['prisma'].service.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!service || service.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.serviceService.update(id, updateServiceDto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req) {
    // Check if user owns the business that the service belongs to
    const service = await this.serviceService['prisma'].service.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!service || service.business.ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.serviceService.remove(id);
  }
}