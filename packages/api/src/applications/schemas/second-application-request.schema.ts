import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum SecondRequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Schema({ timestamps: true })
export class SecondApplicationRequest extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Application', required: true })
  existingApplicationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  requestedBy!: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  previousEmployeeIds!: Types.ObjectId[];

  @Prop({ required: true, trim: true })
  requestedCourse!: string;

  @Prop({ trim: true })
  requestedInstitution?: string;

  @Prop({ required: true, minlength: 10 })
  reason!: string;

  @Prop({ enum: Object.values(SecondRequestStatus), default: SecondRequestStatus.PENDING })
  status!: SecondRequestStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  reviewedBy?: Types.ObjectId;

  @Prop()
  reviewedAt?: Date;

  @Prop()
  decisionNote?: string;

  @Prop({ type: Types.ObjectId, ref: 'Application' })
  resultingApplicationId?: Types.ObjectId;
}

export const SecondApplicationRequestSchema =
  SchemaFactory.createForClass(SecondApplicationRequest);

SecondApplicationRequestSchema.index({ leadId: 1, status: 1 });
SecondApplicationRequestSchema.index({ requestedBy: 1, status: 1 });
SecondApplicationRequestSchema.index({ status: 1 });
