import { Controller, Get, Header, Param, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/schemas/user.schema';
import { ReportsService } from './reports.service';
import { ReportFilterDto } from './dto/report-filter.dto';

@Controller('reports')
@UseGuards(JwtAuthGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('daily-calling')
  getDailyCallingReport(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getDailyCallingReport(filters, user);
  }

  @Get('employee-performance')
  getEmployeePerformanceReport(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getEmployeePerformanceReport(filters, user);
  }

  @Get('school-wise')
  getSchoolWiseReport(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getSchoolWiseReport(filters, user);
  }

  @Get('call-outcomes')
  getCallOutcomeAnalytics(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getCallOutcomeAnalytics(filters, user);
  }

  @Get('follow-ups')
  getFollowUpReport(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getFollowUpReport(filters, user);
  }

  @Get('meetings-visits')
  getMeetingsAndVisitsReport(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getMeetingsAndVisitsReport(filters, user);
  }

  @Get('applications')
  getApplicationReport(@Query() filters: ReportFilterDto, @CurrentUser() user: User) {
    return this.reportsService.getApplicationReport(filters, user);
  }

  @Get('export/:type')
  @Header('Content-Type', 'text/csv')
  async exportCsv(
    @Param('type') type: string,
    @Query() filters: ReportFilterDto,
    @CurrentUser() user: User,
    @Res() res: Response,
  ) {
    const csvData = await this.reportsService.exportCsv(type, filters, user);
    res.setHeader('Content-Disposition', `attachment; filename="${type}-report-${Date.now()}.csv"`);
    res.send(csvData);
  }
}
