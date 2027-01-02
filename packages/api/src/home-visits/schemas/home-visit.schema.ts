import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum HomeVisitStatus {
  SCHEDULED = 'SCHEDULED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Schema({ timestamps: true })
export class HomeVisit extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId!: Types.ObjectId;

  @Prop({ required: true })
  scheduledAt!: Date;

  @Prop({ required: true, trim: true })
  address!: string;

  @Prop({ trim: true })
  purpose?: string;

  @Prop({ trim: true })
  notes?: string;

  @Prop({ type: String, enum: HomeVisitStatus, default: HomeVisitStatus.SCHEDULED })
  status!: HomeVisitStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  previousEmployeeIds!: Types.ObjectId[];

  @Prop({ type: Date })
  completedAt?: Date;
}

export const HomeVisitSchema = SchemaFactory.createForClass(HomeVisit);
HomeVisitSchema.index({ employeeId: 1, scheduledAt: 1 });
HomeVisitSchema.index({ previousEmployeeIds: 1 });
HomeVisitSchema.index({ leadId: 1, scheduledAt: -1 });
HomeVisitSchema.index({ status: 1, scheduledAt: 1 });
