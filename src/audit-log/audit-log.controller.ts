import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { AuditLogService, AuditLogFilters } from './audit-log.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('audit-log')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'super_admin')
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Get()
  async getLogs(
    @Query('search') search?: string,
    @Query('action') action?: string,
    @Query('entity') entity?: string,
    @Query('userId') userId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const filters: AuditLogFilters = {
      search,
      action,
      entity,
      userId,
      startDate,
      endDate,
      page: page ? parseInt(page) : undefined,
      limit: limit ? parseInt(limit) : undefined,
    };

    const [logs, summary] = await Promise.all([
      this.auditLogService.getLogs(filters),
      this.auditLogService.getSummary(),
    ]);

    return {
      success: true,
      ...logs,
      summary,
    };
  }

  @Get('filters')
  async getFilterOptions() {
    const [actions, entities] = await Promise.all([
      this.auditLogService.getActionTypes(),
      this.auditLogService.getEntityTypes(),
    ]);

    return {
      success: true,
      data: { actions, entities },
    };
  }

  @Get('summary')
  async getSummary() {
    const summary = await this.auditLogService.getSummary();
    return {
      success: true,
      data: summary,
    };
  }
}
