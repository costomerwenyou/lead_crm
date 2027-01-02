import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FollowUp, FollowUpSchema } from './schemas/follow-up.schema';
import { FollowUpsService } from './follow-ups.service';
import { FollowUpsController } from './follow-ups.controller';
import { AuthModule } from '../auth/auth.module';
import { Meeting, MeetingSchema } from '../meetings/schemas/meeting.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FollowUp.name, schema: FollowUpSchema },
      { name: Meeting.name, schema: MeetingSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
    ]),
    AuthModule,
  ],
  controllers: [FollowUpsController],
  providers: [FollowUpsService],
  exports: [FollowUpsService, MongooseModule],
})
export class FollowUpsModule {}
