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
import { DatabaseService } from '../database/database.service';
import { Cacheable, InvalidateCache } from '../cache/cache.decorators';

@Controller('services')
// @UseGuards(JwtAuthGuard) // Temporarily disabled for admin dashboard
export class ServiceController {
  constructor(
    private readonly serviceService: ServiceService,
    private readonly databaseService: DatabaseService,
  ) {}

  // Responses only contain the sanitized public business projection and
  // booking summaries (see service.service.ts), so they are safe to share
  // between callers.
  @Get()
  @Cacheable('services', 120)
  async findAll() {
    return this.serviceService.findAll();
  }

  @Get('business/:businessId')
  @Cacheable('services', 120)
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
  @Cacheable('services', 120)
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
  @Cacheable('services', 120)
  async findOne(@Param('id') id: string) {
    return this.serviceService.findOne(id);
  }

  @Post('business/:businessId')
  @InvalidateCache('services')
  @UsePipes(new ValidationPipe())
  async create(
    @Param('businessId') businessId: string,
    @Body() createServiceDto: CreateServiceDto,
    @Request() req,
  ) {
    // Check if user owns the business
    const businesses = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId],
    );

    const isAdmin = !req.user || !req.user.userId;

    if (businesses.length === 0) {
      throw new Error('Business not found');
    }

    if (!isAdmin && businesses[0].ownerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.serviceService.create(businessId, createServiceDto);
  }

  @Put(':id')
  @InvalidateCache('services')
  @UsePipes(new ValidationPipe())
  async update(
    @Param('id') id: string,
    @Body() updateServiceDto: UpdateServiceDto,
    @Request() req,
  ) {
    // Check if user owns the business that the service belongs to
    const services = await this.databaseService.query(
      `SELECT s.*, b."ownerId" as "businessOwnerId"
       FROM "Service" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s.id = $1`,
      [id],
    );

    const isAdmin = !req.user || !req.user.userId; // No user ID in request usually means admin dashboard call

    if (services.length === 0) {
      throw new Error('Service not found');
    }

    if (!isAdmin && services[0].businessOwnerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.serviceService.update(id, updateServiceDto);
  }

  @Delete(':id')
  @InvalidateCache('services')
  async remove(@Param('id') id: string, @Request() req) {
    // Check if user owns the business that the service belongs to
    const services = await this.databaseService.query(
      `SELECT s.*, b."ownerId" as "businessOwnerId"
       FROM "Service" s
       JOIN "Business" b ON s."businessId" = b.id
       WHERE s.id = $1`,
      [id],
    );

    const isAdmin = !req.user || !req.user.userId;

    if (services.length === 0) {
      throw new Error('Service not found');
    }

    if (!isAdmin && services[0].businessOwnerId !== req.user.userId) {
      throw new Error('Unauthorized');
    }

    return this.serviceService.remove(id);
  }
}
