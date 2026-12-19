import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/schemas/user.schema';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { UpdateApplicationDto } from './dto/update-application.dto';
import { CreateSecondRequestDto } from './dto/create-second-request.dto';
import { ReviewSecondRequestDto } from './dto/review-second-request.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { ApplicationStatus } from './schemas/application.schema';
import { SecondRequestStatus } from './schemas/second-application-request.schema';

@Controller('applications')
@UseGuards(JwtAuthGuard)
export class ApplicationsController {
  constructor(private readonly service: ApplicationsService) {}

  @Post()
  create(@Body() dto: CreateApplicationDto, @CurrentUser() user: User) {
    return this.service.create(dto, user);
  }

  @Get('summary')
  summary(@CurrentUser() user: User) {
    return this.service.summary(user);
  }

  @Get('by-lead/:leadId')
  byLead(@Param('leadId') leadId: string, @CurrentUser() user: User) {
    return this.service.findByLead(leadId, user);
  }

  @Get()
  findAll(
    @CurrentUser() user: User,
    @Query('status') status?: ApplicationStatus,
    @Query('employeeId') employeeId?: string,
    @Query('leadId') leadId?: string,
    @Query('schoolId') schoolId?: string,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
  ) {
    return this.service.findAll(user, {
      status,
      employeeId,
      leadId,
      schoolId,
      skip: parseInt(skip, 10),
      limit: parseInt(limit, 10),
    });
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.findById(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateApplicationDto, @CurrentUser() user: User) {
    return this.service.update(id, dto, user);
  }

  @Post(':id/payments')
  recordPayment(
    @Param('id') id: string,
    @Body() dto: RecordPaymentDto,
    @CurrentUser() user: User,
  ) {
    return this.service.recordPayment(id, dto, user);
  }

  // ── Second application requests ──────────────────────────────────────────

  @Post('second-requests')
  submitRequest(@Body() dto: CreateSecondRequestDto, @CurrentUser() user: User) {
    return this.service.submitSecondRequest(dto, user);
  }

  @Get('second-requests')
  listRequests(
    @CurrentUser() user: User,
    @Query('status') status?: SecondRequestStatus,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
  ) {
    return this.service.listRequests(user, {
      status,
      skip: parseInt(skip, 10),
      limit: parseInt(limit, 10),
    });
  }

  @Get('second-requests/:id')
  getRequest(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.getRequestById(id, user);
  }

  @Post('second-requests/:id/approve')
  approveRequest(
    @Param('id') id: string,
    @Body() dto: ReviewSecondRequestDto,
    @CurrentUser() user: User,
  ) {
    return this.service.approveRequest(id, dto, user);
  }

  @Post('second-requests/:id/reject')
  rejectRequest(
    @Param('id') id: string,
    @Body() dto: ReviewSecondRequestDto,
    @CurrentUser() user: User,
  ) {
    return this.service.rejectRequest(id, dto, user);
  }
}
