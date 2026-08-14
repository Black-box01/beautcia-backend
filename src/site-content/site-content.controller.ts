import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { SiteContentService } from './site-content.service';
import { BulkUpdateSettingsDto } from './dto/bulk-update-settings.dto';
import { CreateContentItemDto } from './dto/create-content-item.dto';
import { UpdateContentItemDto } from './dto/update-content-item.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('site-content')
export class SiteContentController {
  constructor(private readonly siteContentService: SiteContentService) {}

  // ─── Public Endpoints ────────────────────────────────────────────

  @Get()
  async findAllGrouped() {
    const data = await this.siteContentService.findAllGrouped();
    return { success: true, data };
  }

  @Get('settings/:group')
  async findSettingsByGroup(@Param('group') group: string) {
    const settings = await this.siteContentService.findSettingsByGroup(group);
    return { success: true, data: settings };
  }

  @Get('items/:section')
  async findItemsBySection(@Param('section') section: string) {
    const items = await this.siteContentService.findItemsBySection(section);
    return { success: true, data: items };
  }

  // ─── Protected Endpoints (Admin Only) ────────────────────────────

  @Put('settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async updateSettings(@Body() bulkDto: BulkUpdateSettingsDto) {
    const results = await this.siteContentService.updateSettings(bulkDto.settings);
    return { success: true, data: results };
  }

  @Post('items')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async createItem(@Body() createDto: CreateContentItemDto) {
    const item = await this.siteContentService.createItem(createDto);
    return { success: true, data: item };
  }

  @Put('items/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async updateItem(
    @Param('id') id: string,
    @Body() updateDto: UpdateContentItemDto,
  ) {
    const item = await this.siteContentService.updateItem(id, updateDto);
    return { success: true, data: item };
  }

  @Delete('items/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async deleteItem(@Param('id') id: string) {
    await this.siteContentService.deleteItem(id);
    return { success: true, message: 'Content item deleted successfully' };
  }

  @Post('seed')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  async seedDefaultContent() {
    const result = await this.siteContentService.seedDefaultContent();
    return { success: true, data: result };
  }
}
