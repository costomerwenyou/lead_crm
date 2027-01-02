import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { School, SchoolSchema } from './schemas/school.schema';
import { SchoolAllocation, SchoolAllocationSchema } from './schemas/school-allocation.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { FollowUp, FollowUpSchema } from '../follow-ups/schemas/follow-up.schema';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import { HomeVisit, HomeVisitSchema } from '../home-visits/schemas/home-visit.schema';
import { CollegeVisit, CollegeVisitSchema } from '../college-visits/schemas/college-visit.schema';
import { Application, ApplicationSchema } from '../applications/schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondApplicationRequestSchema,
} from '../applications/schemas/second-application-request.schema';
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
      { name: Lead.name, schema: LeadSchema },
      { name: FollowUp.name, schema: FollowUpSchema },
      { name: Meeting.name, schema: MeetingSchema },
      { name: HomeVisit.name, schema: HomeVisitSchema },
      { name: CollegeVisit.name, schema: CollegeVisitSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: SecondApplicationRequest.name, schema: SecondApplicationRequestSchema },
    ]),
    UsersModule,
    AuthModule,
  ],
  controllers: [SchoolsController, EmployeeSchoolsController],
  providers: [SchoolsService],
  exports: [SchoolsService],
})
export class SchoolsModule {}
