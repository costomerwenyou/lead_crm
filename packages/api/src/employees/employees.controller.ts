import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  UseGuards,
  ForbiddenException,
  NotFoundException,
  Optional,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role, User } from '../users/schemas/user.schema';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { ResetEmployeePasswordDto } from './dto/reset-employee-password.dto';

@Controller('employees')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class EmployeesController {
  constructor(
    private readonly usersService: UsersService,
    @Optional() private readonly authService?: AuthService,
  ) {}

  @Post()
  async create(@Body() createEmployeeDto: CreateEmployeeDto, @CurrentUser() currentUser: User) {
    if (createEmployeeDto.role === Role.SUPER_ADMIN && currentUser.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a SUPER_ADMIN can create another SUPER_ADMIN');
    }

    const normalizedEmployeeId = createEmployeeDto.employeeId?.trim().toUpperCase() || undefined;
    const normalizedEmail = createEmployeeDto.email?.trim().toLowerCase() || undefined;
    if (!normalizedEmployeeId && !normalizedEmail) {
      throw new BadRequestException('Either Employee ID or Email must be provided');
    }

    const passwordHash = await bcrypt.hash(createEmployeeDto.password, 10);
    const { employeeId: _eid, email: _em, designation: _des, ...restDto } = createEmployeeDto;
    const userToCreate = {
      ...restDto,
      ...(normalizedEmployeeId ? { employeeId: normalizedEmployeeId } : {}),
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
      ...(createEmployeeDto.designation?.trim()
        ? { designation: createEmployeeDto.designation.trim() }
        : {}),
      passwordHash,
    };

    // Create does not include password due to schema rules
    return this.usersService.create(userToCreate);
  }

  @Get()
  async findAll(
    @Query('skip') skip = '0',
    @Query('limit') limit = '50',
    @Query('search') search?: string,
  ) {
    return this.usersService.findAll(parseInt(skip), parseInt(limit), search);
  }

  @Get('reset-requests')
  async listResetRequests(@CurrentUser() currentUser: User) {
    if (!this.authService) return [];
    return this.authService.listResetRequests(currentUser);
  }

  @Post('reset-requests/:requestId/dismiss')
  async dismissResetRequest(
    @Param('requestId') requestId: string,
    @CurrentUser() currentUser: User,
  ) {
    if (!this.authService) throw new BadRequestException('Auth service unavailable');
    return this.authService.dismissResetRequest(requestId, currentUser);
  }

  @Post(':id/reset-password')
  async resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetEmployeePasswordDto,
    @CurrentUser() currentUser: User,
  ) {
    if (!this.authService) throw new BadRequestException('Auth service unavailable');
    const targetUser = await this.usersService.findById(id);
    if (!targetUser) throw new NotFoundException('Employee not found');
    if (targetUser.role === Role.SUPER_ADMIN && currentUser.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('You do not have permission to reset a SUPER_ADMIN password');
    }

    if (dto.newPassword) {
      return this.authService.setTemporaryPassword(id, dto.newPassword);
    }
    return this.authService.issueResetCode(id, (currentUser as any)._id.toString());
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const user = await this.usersService.findById(id);
    if (!user) throw new NotFoundException('Employee not found');
    return user;
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updateEmployeeDto: UpdateEmployeeDto,
    @CurrentUser() currentUser: User,
  ) {
    const targetUser = await this.usersService.findById(id);
    if (!targetUser) throw new NotFoundException('Employee not found');

    // Prevent self-privilege escalation (cannot modify own role)
    if (
      id === currentUser.id &&
      updateEmployeeDto.role &&
      updateEmployeeDto.role !== targetUser.role
    ) {
      throw new ForbiddenException('You cannot modify your own role');
    }

    // Only SUPER_ADMIN can modify a SUPER_ADMIN
    if (targetUser.role === Role.SUPER_ADMIN && currentUser.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('You do not have permission to modify a SUPER_ADMIN');
    }

    // Only SUPER_ADMIN can assign the SUPER_ADMIN role
    if (updateEmployeeDto.role === Role.SUPER_ADMIN && currentUser.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('You do not have permission to grant SUPER_ADMIN privileges');
    }

    const updatePayload = {
      ...updateEmployeeDto,
      ...(updateEmployeeDto.employeeId !== undefined
        ? { employeeId: updateEmployeeDto.employeeId.trim().toUpperCase() || undefined }
        : {}),
      ...(updateEmployeeDto.email !== undefined
        ? { email: updateEmployeeDto.email.trim().toLowerCase() || undefined }
        : {}),
      ...(updateEmployeeDto.designation !== undefined
        ? { designation: updateEmployeeDto.designation.trim() || undefined }
        : {}),
    };

    return this.usersService.update(id, updatePayload);
  }
}
