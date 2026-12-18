import { Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role, User } from '../users/schemas/user.schema';
import { DemoDataService } from './demo-data.service';

@Controller('demo-data')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class DemoDataController {
  constructor(private readonly demoData: DemoDataService) {}

  @Post()
  seed(@Body('employeeId') employeeId: string, @CurrentUser() user: User) {
    return this.demoData.seed(employeeId, user);
  }

  @Delete()
  clear() {
    return this.demoData.clear();
  }
}
