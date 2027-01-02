import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role, User } from '../users/schemas/user.schema';
import { CreateHomeVisitDto } from './dto/create-home-visit.dto';
import { UpdateHomeVisitDto } from './dto/update-home-visit.dto';
import { HomeVisitStatus } from './schemas/home-visit.schema';
import { FindHomeVisitsParams, HomeVisitsService } from './home-visits.service';

@Controller('home-visits')
@UseGuards(JwtAuthGuard)
export class HomeVisitsController {
  constructor(private readonly homeVisitsService: HomeVisitsService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  create(@Body() dto: CreateHomeVisitDto, @CurrentUser() user: User) {
    return this.homeVisitsService.create(dto, user);
  }

  @Get('summary')
  summary(@CurrentUser() user: User) {
    return this.homeVisitsService.summary(user);
  }

  @Get()
  findAll(
    @CurrentUser() user: User,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('employeeId') employeeId?: string,
    @Query('schoolId') schoolId?: string,
    @Query('leadId') leadId?: string,
    @Query('status') status?: HomeVisitStatus,
    @Query('search') search?: string,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
  ) {
    const params: FindHomeVisitsParams = {
      startDate,
      endDate,
      employeeId,
      schoolId,
      leadId,
      status,
      search,
      skip: parseInt(skip, 10),
      limit: parseInt(limit, 10),
    };
    return this.homeVisitsService.findAll(params, user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.homeVisitsService.findById(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateHomeVisitDto, @CurrentUser() user: User) {
    return this.homeVisitsService.update(id, dto, user);
  }
}
