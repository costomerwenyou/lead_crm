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
import { HomeVisit, HomeVisitSchema } from './schemas/home-visit.schema';
import { HomeVisitsController } from './home-visits.controller';
import { HomeVisitsService } from './home-visits.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: HomeVisit.name, schema: HomeVisitSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: School.name, schema: SchoolSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: User.name, schema: UserSchema },
      { name: FollowUp.name, schema: FollowUpSchema },
    ]),
    AuthModule,
  ],
  controllers: [HomeVisitsController],
  providers: [HomeVisitsService],
})
export class HomeVisitsModule {}
