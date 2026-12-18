import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { School, SchoolSchema } from './schemas/school.schema';
import { SchoolAllocation, SchoolAllocationSchema } from './schemas/school-allocation.schema';
import { SchoolsService } from './schools.service';
import { SchoolsController } from './schools.controller';
import { UsersModule } from '../users/users.module';
import { AuthModule } from '../auth/auth.module';

// Also expose an /api/employees/:id/schools route via a sub-controller
import { EmployeeSchoolsController } from './employee-schools.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: School.name, schema: SchoolSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
    ]),
    UsersModule,
    AuthModule,
  ],
  controllers: [SchoolsController, EmployeeSchoolsController],
  providers: [SchoolsService],
  exports: [SchoolsService],
})
export class SchoolsModule {}
