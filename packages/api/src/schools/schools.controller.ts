import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { SchoolsService } from './schools.service';
import { UsersService } from '../users/users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role, User } from '../users/schemas/user.schema';
import { CreateSchoolDto } from './dto/create-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';

function isValidObjectId(id: string): boolean {
  return Types.ObjectId.isValid(id);
}

@Controller('schools')
@UseGuards(JwtAuthGuard)
export class SchoolsController {
  constructor(
    private readonly schoolsService: SchoolsService,
    private readonly usersService: UsersService,
  ) {}

  // ── School CRUD ─────────────────────────────────────────────────────────────

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  create(@Body() dto: CreateSchoolDto) {
    return this.schoolsService.create(dto);
  }

  @Get()
  // All authenticated users may list schools (employees see all for context)
  async findAll(
    @CurrentUser() currentUser: User,
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
    @Query('search') search?: string,
  ) {
    if (currentUser.role === Role.EMPLOYEE) {
      const allocations = await this.schoolsService.getEmployeeSchools(
        (currentUser as any)._id.toString(),
      );
      const schoolIds = allocations.map((a) => (a.schoolId as any)._id.toString());
      return this.schoolsService.findAll(
        parseInt(skip, 10),
        parseInt(limit, 10),
        search,
        schoolIds,
      );
    }
    return this.schoolsService.findAll(parseInt(skip, 10), parseInt(limit, 10), search);
  }

  @Get(':id/details')
  getDetails(@Param('id') id: string) {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid school ID');
    return this.schoolsService.getDetails(id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid school ID');
    return this.schoolsService.findById(id);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateSchoolDto) {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid school ID');
    return this.schoolsService.update(id, dto);
  }

  // ── Allocation ──────────────────────────────────────────────────────────────

  @Post(':schoolId/assign-all')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async allocateAll(@Param('schoolId') schoolId: string, @CurrentUser() currentUser: User) {
    if (!isValidObjectId(schoolId)) throw new BadRequestException('Invalid school ID');

    const school = await this.schoolsService.findById(schoolId);
    if (!school.isActive) throw new ForbiddenException('Cannot allocate to an inactive school');

    const activeEmployees =
      typeof (this.usersService as any).findAllActiveEmployees === 'function'
        ? await this.usersService.findAllActiveEmployees()
        : (await this.usersService.findAll(0, 500)).data.filter(
            (u) => u.isActive && u.role === Role.EMPLOYEE,
          );

    const employeeIds = activeEmployees.map((e) => (e as any)._id.toString());
    return this.schoolsService.allocateAll(
      schoolId,
      employeeIds,
      (currentUser as any)._id.toString(),
    );
  }

  @Post(':schoolId/reassign')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async reassign(
    @Param('schoolId') schoolId: string,
    @Body() body: { fromEmployeeId: string; toEmployeeId: string },
    @CurrentUser() currentUser: User,
  ) {
    if (!isValidObjectId(schoolId)) throw new BadRequestException('Invalid school ID');
    if (!isValidObjectId(body?.fromEmployeeId) || !isValidObjectId(body?.toEmployeeId)) {
      throw new BadRequestException('Invalid employee ID');
    }

    const [school, targetEmp] = await Promise.all([
      this.schoolsService.findById(schoolId),
      this.usersService.findById(body.toEmployeeId),
    ]);
    if (!school.isActive) throw new ForbiddenException('Cannot allocate to an inactive school');
    if (!targetEmp) throw new BadRequestException('Target employee not found');
    if (!targetEmp.isActive) throw new ForbiddenException('Cannot allocate an inactive employee');

    return this.schoolsService.reassignEmployee(
      schoolId,
      body.fromEmployeeId,
      body.toEmployeeId,
      (currentUser as any)._id.toString(),
    );
  }

  @Post(':schoolId/employees/:employeeId')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async allocate(
    @Param('schoolId') schoolId: string,
    @Param('employeeId') employeeId: string,
    @CurrentUser() currentUser: User,
  ) {
    if (!isValidObjectId(schoolId)) throw new BadRequestException('Invalid school ID');
    if (!isValidObjectId(employeeId)) throw new BadRequestException('Invalid employee ID');

    // Verify school and employee exist and are active — backend is authoritative
    const [school, employee] = await Promise.all([
      this.schoolsService.findById(schoolId),
      this.usersService.findById(employeeId),
    ]);

    if (!school.isActive) throw new ForbiddenException('Cannot allocate to an inactive school');
    if (!employee) throw new BadRequestException('Employee not found');
    if (!employee.isActive) throw new ForbiddenException('Cannot allocate an inactive employee');

    // ponytail: allocatedBy is derived server-side, never trusted from client
    return this.schoolsService.allocate(schoolId, employeeId, (currentUser as any)._id.toString());
  }

  @Delete(':schoolId/employees/:employeeId')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  async removeAllocation(
    @Param('schoolId') schoolId: string,
    @Param('employeeId') employeeId: string,
  ) {
    if (!isValidObjectId(schoolId)) throw new BadRequestException('Invalid school ID');
    if (!isValidObjectId(employeeId)) throw new BadRequestException('Invalid employee ID');
    await this.schoolsService.removeAllocation(schoolId, employeeId);
    return { message: 'Allocation removed' };
  }

  @Get(':schoolId/employees')
  getSchoolEmployees(@Param('schoolId') schoolId: string) {
    if (!isValidObjectId(schoolId)) throw new BadRequestException('Invalid school ID');
    return this.schoolsService.getSchoolEmployees(schoolId);
  }
}
