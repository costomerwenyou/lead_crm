import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LeadImport, LeadImportSchema } from './schemas/lead-import.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { GuardianPhone, GuardianPhoneSchema } from '../leads/schemas/guardian-phone.schema';
import { School, SchoolSchema } from '../schools/schemas/school.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { ImportsService } from './imports.service';
import { ImportsController } from './imports.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LeadImport.name, schema: LeadImportSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: GuardianPhone.name, schema: GuardianPhoneSchema },
      { name: School.name, schema: SchoolSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: User.name, schema: UserSchema },
    ]),
    AuthModule,
  ],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
