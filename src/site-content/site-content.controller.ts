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
import { SiteContentService } from './site-content.service';
import { BulkUpdateSettingsDto } from './dto/bulk-update-settings.dto';
import { CreateContentItemDto } from './dto/create-content-item.dto';
import { UpdateContentItemDto } from './dto/update-content-item.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Cacheable, InvalidateCache } from '../cache/cache.decorators';

@Controller('site-content')
export class SiteContentController {
  constructor(private readonly siteContentService: SiteContentService) {}

  // ─── Public Endpoints ────────────────────────────────────────────

  @Get()
  @Cacheable('site-content', 300)
  async findAllGrouped(@Query('siteId') siteId: string = 'main_website') {
    const data = await this.siteContentService.findAllGrouped(siteId);
    return { success: true, data };
  }

  @Get('settings/:group')
  @Cacheable('site-content', 300)
  async findSettingsByGroup(
    @Param('group') group: string,
    @Query('siteId') siteId: string = 'main_website',
  ) {
    const settings = await this.siteContentService.findSettingsByGroup(
      siteId,
      group,
    );
    return { success: true, data: settings };
  }

  @Get('items/:section')
  @Cacheable('site-content', 300)
  async findItemsBySection(
    @Param('section') section: string,
    @Query('siteId') siteId: string = 'main_website',
  ) {
    const items = await this.siteContentService.findItemsBySection(
      siteId,
      section,
    );
    return { success: true, data: items };
  }

  // ─── Protected Endpoints (Admin Only) ────────────────────────────

  @Put('settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('site-content')
  async updateSettings(
    @Body() bulkDto: BulkUpdateSettingsDto,
    @Query('siteId') siteId: string = 'main_website',
  ) {
    const results = await this.siteContentService.updateSettings(
      siteId,
      bulkDto.settings,
    );
    return { success: true, data: results };
  }

  @Post('items')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('site-content')
  async createItem(
    @Body() createDto: CreateContentItemDto,
    @Query('siteId') siteId: string = 'main_website',
  ) {
    const item = await this.siteContentService.createItem(siteId, createDto);
    return { success: true, data: item };
  }

  @Put('items/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('site-content')
  async updateItem(
    @Param('id') id: string,
    @Body() updateDto: UpdateContentItemDto,
  ) {
    const item = await this.siteContentService.updateItem(id, updateDto);
    return { success: true, data: item };
  }

  @Delete('items/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('site-content')
  async deleteItem(@Param('id') id: string) {
    await this.siteContentService.deleteItem(id);
    return { success: true, message: 'Content item deleted successfully' };
  }

  @Post('seed')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  @InvalidateCache('site-content')
  async seedDefaultContent(@Query('siteId') siteId: string = 'main_website') {
    const result = await this.siteContentService.seedDefaultContent(siteId);
    return { success: true, data: result };
  }
}
