import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { FollowUp, FollowUpSchema } from '../follow-ups/schemas/follow-up.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { School, SchoolSchema } from '../schools/schemas/school.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { CollegeVisit, CollegeVisitSchema } from './schemas/college-visit.schema';
import { CollegeVisitsController } from './college-visits.controller';
import { CollegeVisitsService } from './college-visits.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CollegeVisit.name, schema: CollegeVisitSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: School.name, schema: SchoolSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: User.name, schema: UserSchema },
      { name: FollowUp.name, schema: FollowUpSchema },
    ]),
    AuthModule,
  ],
  controllers: [CollegeVisitsController],
  providers: [CollegeVisitsService],
})
export class CollegeVisitsModule {}
