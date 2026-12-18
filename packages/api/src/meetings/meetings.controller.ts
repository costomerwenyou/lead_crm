import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../users/schemas/user.schema';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import { MeetingStatus } from './schemas/meeting.schema';
import { MeetingsService } from './meetings.service';

@Controller('meetings')
@UseGuards(JwtAuthGuard)
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Post()
  create(@Body() dto: CreateMeetingDto, @CurrentUser() user: User) {
    return this.meetingsService.create(dto, user);
  }

  @Get('summary')
  summary(@CurrentUser() user: User) {
    return this.meetingsService.summary(user);
  }

  @Get()
  findAll(
    @CurrentUser() user: User,
    @Query('status') status?: MeetingStatus,
    @Query('employeeId') employeeId?: string,
    @Query('leadId') leadId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
  ) {
    return this.meetingsService.findAll(
      {
        status,
        employeeId,
        leadId,
        startDate,
        endDate,
        skip: parseInt(skip, 10),
        limit: parseInt(limit, 10),
      },
      user,
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.meetingsService.findById(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMeetingDto, @CurrentUser() user: User) {
    return this.meetingsService.update(id, dto, user);
  }
}
