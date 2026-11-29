import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
  Put,
} from '@nestjs/common';
import { ReportsService } from './reports.service';
import { CreateReportDto } from './dto/create-report.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Request() req, @Body() createReportDto: CreateReportDto) {
    return this.reportsService.create(req.user.userId, createReportDto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('my-reports')
  findMyReports(@Request() req) {
    return this.reportsService.findByUser(req.user.userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get()
  findAll() {
    return this.reportsService.findAll();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Put(':id/resolve')
  resolve(@Param('id') id: string) {
    return this.reportsService.resolve(id);
  }

  // Admin endpoint - create dispute/report on behalf of any user (bypasses participant & time checks)
  @Post('admin')
  async adminCreate(
    @Body()
    body: {
      bookingId: string;
      userId: string;
      reason: string;
      description?: string;
      status?: string;
      priority?: string;
    },
  ) {
    return this.reportsService.adminCreate(body);
  }
}
