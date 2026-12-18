import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { FollowUp, FollowUpSchema } from '../follow-ups/schemas/follow-up.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Meeting, MeetingSchema } from './schemas/meeting.schema';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Meeting.name, schema: MeetingSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: User.name, schema: UserSchema },
      { name: FollowUp.name, schema: FollowUpSchema },
    ]),
    AuthModule,
  ],
  controllers: [MeetingsController],
  providers: [MeetingsService],
})
export class MeetingsModule {}
