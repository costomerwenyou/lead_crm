import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role, User } from '../users/schemas/user.schema';
import { CreateCollegeVisitDto } from './dto/create-college-visit.dto';
import { UpdateCollegeVisitDto } from './dto/update-college-visit.dto';
import { CollegeVisitStatus } from './schemas/college-visit.schema';
import { CollegeVisitFilters, CollegeVisitsService } from './college-visits.service';

@Controller('college-visits')
@UseGuards(JwtAuthGuard)
export class CollegeVisitsController {
  constructor(private readonly service: CollegeVisitsService) {}
  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  create(@Body() dto: CreateCollegeVisitDto, @CurrentUser() user: User) {
    return this.service.create(dto, user);
  }
  @Get('summary') summary(@CurrentUser() user: User) {
    return this.service.summary(user);
  }
  @Get() findAll(
    @CurrentUser() user: User,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('employeeId') employeeId?: string,
    @Query('schoolId') schoolId?: string,
    @Query('leadId') leadId?: string,
    @Query('collegeName') collegeName?: string,
    @Query('status') status?: CollegeVisitStatus,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
  ) {
    const filters: CollegeVisitFilters = {
      startDate,
      endDate,
      employeeId,
      schoolId,
      leadId,
      collegeName,
      status,
      skip: parseInt(skip, 10),
      limit: parseInt(limit, 10),
    };
    return this.service.findAll(filters, user);
  }
  @Get(':id') findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.findById(id, user);
  }
  @Patch(':id') update(
    @Param('id') id: string,
    @Body() dto: UpdateCollegeVisitDto,
    @CurrentUser() user: User,
  ) {
    return this.service.update(id, dto, user);
  }
}
