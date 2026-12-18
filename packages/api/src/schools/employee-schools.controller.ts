import {
  Controller,
  Get,
  Param,
  UseGuards,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { SchoolsService } from './schools.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role, User } from '../users/schemas/user.schema';

@Controller('employees')
@UseGuards(JwtAuthGuard)
export class EmployeeSchoolsController {
  constructor(private readonly schoolsService: SchoolsService) {}

  // GET /api/employees/:employeeId/schools — all roles can view own allocations
  @Get(':employeeId/schools')
  getEmployeeSchools(@Param('employeeId') employeeId: string, @CurrentUser() currentUser: User) {
    if (!Types.ObjectId.isValid(employeeId)) throw new BadRequestException('Invalid employee ID');

    if (currentUser.role === Role.EMPLOYEE && (currentUser as any)._id.toString() !== employeeId) {
      throw new ForbiddenException('Cannot view assignments of another employee');
    }

    return this.schoolsService.getEmployeeSchools(employeeId);
  }
}
