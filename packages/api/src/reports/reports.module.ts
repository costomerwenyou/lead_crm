import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { CallActivity, CallActivitySchema } from '../leads/schemas/call-activity.schema';
import { FollowUp, FollowUpSchema } from '../follow-ups/schemas/follow-up.schema';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import { HomeVisit, HomeVisitSchema } from '../home-visits/schemas/home-visit.schema';
import { CollegeVisit, CollegeVisitSchema } from '../college-visits/schemas/college-visit.schema';
import { Application, ApplicationSchema } from '../applications/schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondApplicationRequestSchema,
} from '../applications/schemas/second-application-request.schema';
import { School, SchoolSchema } from '../schools/schemas/school.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CallActivity.name, schema: CallActivitySchema },
      { name: FollowUp.name, schema: FollowUpSchema },
      { name: Meeting.name, schema: MeetingSchema },
      { name: HomeVisit.name, schema: HomeVisitSchema },
      { name: CollegeVisit.name, schema: CollegeVisitSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: SecondApplicationRequest.name, schema: SecondApplicationRequestSchema },
      { name: School.name, schema: SchoolSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: User.name, schema: UserSchema },
    ]),
    AuthModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
