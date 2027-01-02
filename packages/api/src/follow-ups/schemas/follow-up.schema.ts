import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum FollowUpStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Schema({ timestamps: true })
export class FollowUp extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'CallActivity' })
  callActivityId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Meeting' })
  meetingId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'HomeVisit' })
  homeVisitId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'CollegeVisit' })
  collegeVisitId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId!: Types.ObjectId;

  @Prop({ required: true })
  scheduledAt!: Date;

  @Prop({ trim: true })
  note?: string;

  @Prop({ type: String, enum: FollowUpStatus, default: FollowUpStatus.PENDING })
  status!: FollowUpStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  previousEmployeeIds!: Types.ObjectId[];
}

export const FollowUpSchema = SchemaFactory.createForClass(FollowUp);

// A follow-up must reference at least one activity source.
FollowUpSchema.pre('validate', function (next) {
  if (!this.callActivityId && !this.meetingId && !this.homeVisitId && !this.collegeVisitId) {
    next(
      new Error(
        'A follow-up must reference a call activity, meeting, home visit, or college visit',
      ),
    );
    return;
  }
  next();
});

FollowUpSchema.index({ employeeId: 1, status: 1 });
FollowUpSchema.index({ previousEmployeeIds: 1 });
FollowUpSchema.index({ scheduledAt: 1 });
FollowUpSchema.index({ callActivityId: 1 });
FollowUpSchema.index({ meetingId: 1 });
FollowUpSchema.index({ homeVisitId: 1 });
FollowUpSchema.index({ collegeVisitId: 1 });
FollowUpSchema.index({ leadId: 1 });
FollowUpSchema.index({ status: 1, scheduledAt: 1 });
