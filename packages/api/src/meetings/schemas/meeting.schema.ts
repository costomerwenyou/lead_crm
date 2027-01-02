import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum MeetingType {
  ONLINE = 'ONLINE',
  OFFICE = 'OFFICE',
  COLLEGE = 'COLLEGE',
  OTHER = 'OTHER',
}

export enum MeetingStatus {
  SCHEDULED = 'SCHEDULED',
  COMPLETED = 'COMPLETED',
  POSTPONED = 'POSTPONED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
}

@Schema({ timestamps: true })
export class Meeting extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  scheduledAt!: Date;

  @Prop({ required: true, trim: true })
  location!: string;

  @Prop({ type: String, enum: MeetingType, required: true })
  meetingType!: MeetingType;

  @Prop({ trim: true })
  purpose?: string;

  @Prop({ trim: true })
  notes?: string;

  @Prop({ type: String, enum: MeetingStatus, default: MeetingStatus.SCHEDULED })
  status!: MeetingStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  previousEmployeeIds!: Types.ObjectId[];

  @Prop({ type: Date })
  completedAt?: Date;

  @Prop({ trim: true })
  cancellationReason?: string;
}

export const MeetingSchema = SchemaFactory.createForClass(Meeting);
MeetingSchema.index({ employeeId: 1, scheduledAt: 1 });
MeetingSchema.index({ previousEmployeeIds: 1 });
MeetingSchema.index({ leadId: 1, scheduledAt: -1 });
MeetingSchema.index({ status: 1, scheduledAt: 1 });
