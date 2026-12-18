import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CallActivity, CallActivitySchema } from '../leads/schemas/call-activity.schema';
import { FollowUp, FollowUpSchema } from '../follow-ups/schemas/follow-up.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { CallsService } from './calls.service';
import { CallsController } from './calls.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CallActivity.name, schema: CallActivitySchema },
      { name: FollowUp.name, schema: FollowUpSchema },
      { name: User.name, schema: UserSchema },
    ]),
    AuthModule,
  ],
  controllers: [CallsController],
  providers: [CallsService],
  exports: [CallsService],
})
export class CallsModule {}
