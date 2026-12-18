import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import {
  SchoolAllocation,
  SchoolAllocationSchema,
} from '../schools/schemas/school-allocation.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Application, ApplicationSchema } from './schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondApplicationRequestSchema,
} from './schemas/second-application-request.schema';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Application.name, schema: ApplicationSchema },
      { name: SecondApplicationRequest.name, schema: SecondApplicationRequestSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: SchoolAllocation.name, schema: SchoolAllocationSchema },
      { name: User.name, schema: UserSchema },
    ]),
    AuthModule,
  ],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
})
export class ApplicationsModule {}
