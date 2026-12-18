import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { FollowUpsService } from './follow-ups.service';
import { FollowUpStatus } from './schemas/follow-up.schema';
import { UpdateFollowUpDto } from './dto/update-follow-up.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/schemas/user.schema';
import { CreateFollowUpDto } from './dto/create-follow-up.dto';

@Controller('follow-ups')
@UseGuards(JwtAuthGuard)
export class FollowUpsController {
  constructor(private readonly followUpsService: FollowUpsService) {}

  @Post()
  create(@Body() dto: CreateFollowUpDto, @CurrentUser() currentUser: User) {
    return this.followUpsService.createForMeeting(dto, currentUser);
  }

  @Get()
  async findAll(
    @CurrentUser() currentUser: User,
    @Query('status') status?: FollowUpStatus,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('employeeId') employeeId?: string,
    @Query('leadId') leadId?: string,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
    @Query('meetingId') meetingId?: string,
    @Query('homeVisitId') homeVisitId?: string,
    @Query('collegeVisitId') collegeVisitId?: string,
    @Query('callActivityId') callActivityId?: string,
  ) {
    return this.followUpsService.findAll(
      {
        status,
        startDate,
        endDate,
        employeeId,
        leadId,
        skip: parseInt(skip, 10),
        limit: parseInt(limit, 10),
        meetingId,
        homeVisitId,
        collegeVisitId,
        callActivityId,
      },
      currentUser,
    );
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() currentUser: User) {
    return this.followUpsService.findById(id, currentUser);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateFollowUpDto,
    @CurrentUser() currentUser: User,
  ) {
    return this.followUpsService.update(id, dto, currentUser);
  }
}
