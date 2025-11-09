import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { BusinessService } from './business.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('businesses')
@UseGuards(JwtAuthGuard)
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Get()
  async findAll() {
    return this.businessService.findAll();
  }

  @Get('top-rated')
  async getTopRated(@Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.businessService.getTopRated(limitNumber);
  }

  @Get('search')
  async search(@Query('q') query: string) {
    if (!query) {
      return [];
    }
    return this.businessService.search({ query });
  }

  @Get('filter')
  async filterAndSearch(
    @Query('q') query?: string,
    @Query('category') category?: string,
    @Query('location') location?: string,
    @Query('minRating') minRating?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const filterOptions: any = {};
    
    if (query) filterOptions.query = query;
    if (category) filterOptions.category = category;
    if (location) filterOptions.location = location;
    if (minRating) filterOptions.minRating = parseFloat(minRating);
    if (limit) filterOptions.limit = parseInt(limit, 10);
    if (offset) filterOptions.offset = parseInt(offset, 10);
    
    return this.businessService.filterAndSearch(filterOptions);
  }

  @Get('category/:category')
  async getByCategory(
    @Param('category') category: string,
    @Query('limit') limit?: string,
  ) {
    const limitNumber = limit ? parseInt(limit, 10) : 20;
    return this.businessService.getByCategory(category, limitNumber);
  }

  @Get('my-business')
  async getMyBusiness(@Request() req) {
    console.log('Get my business request received');
    console.log('User from request:', req.user);
    
    if (!req.user || !req.user.userId) {
      console.log('No user or userId in request');
      return null;
    }
    
    const result = await this.businessService.findByOwner(req.user.userId);
    console.log('Business service result:', JSON.stringify(result, null, 2));
    return result;
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.businessService.findOne(id);
  }
}