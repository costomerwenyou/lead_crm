import { Controller, Get, Query, UseGuards, BadRequestException } from '@nestjs/common';
import { CallsService } from './calls.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/schemas/user.schema';

@Controller('calls')
@UseGuards(JwtAuthGuard)
export class CallsController {
  constructor(private readonly callsService: CallsService) {}

  @Get('stats')
  async getStats(
    @CurrentUser() currentUser: User,
    @Query('period') period?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    const validPeriods = ['today', 'week', 'month'];
    const p = (period ?? 'today') as 'today' | 'week' | 'month';
    if (!validPeriods.includes(p)) {
      throw new BadRequestException('period must be one of: today, week, month');
    }
    return this.callsService.getStats(p, employeeId, currentUser);
  }

  @Get('stats/daily')
  async getDailyStats(
    @CurrentUser() currentUser: User,
    @Query('days') days?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    const numDays = days ? parseInt(days, 10) : 14;
    return this.callsService.getDailyStats(numDays, employeeId, currentUser);
  }

  @Get('interested')
  async getInterestedCalls(
    @CurrentUser() currentUser: User,
    @Query('period') period?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    const validPeriods = ['today', 'week', 'month'];
    const p = (period ?? 'month') as 'today' | 'week' | 'month';
    if (!validPeriods.includes(p)) {
      throw new BadRequestException('period must be one of: today, week, month');
    }
    return this.callsService.getInterestedCalls(p, employeeId, currentUser);
  }
}
