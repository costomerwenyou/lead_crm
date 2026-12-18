import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Lead, LeadSchema } from './schemas/lead.schema';
import { GuardianPhone, GuardianPhoneSchema } from './schemas/guardian-phone.schema';
import { CallActivity, CallActivitySchema } from './schemas/call-activity.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';
import { FollowUp, FollowUpSchema } from '../follow-ups/schemas/follow-up.schema';
import { LeadsService } from './leads.service';
import { LeadsController } from './leads.controller';
import { SchoolsModule } from '../schools/schools.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lead.name, schema: LeadSchema },
      { name: GuardianPhone.name, schema: GuardianPhoneSchema },
      { name: CallActivity.name, schema: CallActivitySchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: FollowUp.name, schema: FollowUpSchema },
    ]),
    SchoolsModule,
    AuthModule,
  ],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService],
})
export class LeadsModule {}
