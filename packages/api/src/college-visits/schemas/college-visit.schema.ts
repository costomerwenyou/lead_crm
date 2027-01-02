import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum CollegeVisitStatus {
  SCHEDULED = 'SCHEDULED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Schema({ timestamps: true })
export class CollegeVisit extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true }) leadId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) employeeId!: Types.ObjectId;
  @Prop({ required: true }) scheduledAt!: Date;
  @Prop({ required: true, trim: true, minlength: 2, maxlength: 160 }) collegeName!: string;
  @Prop({ required: true, trim: true, minlength: 3, maxlength: 300 }) collegeAddress!: string;
  @Prop({ required: true, trim: true, maxlength: 500 }) purpose!: string;
  @Prop({ trim: true, maxlength: 5000 }) notes?: string;
  @Prop({ type: String, enum: CollegeVisitStatus, default: CollegeVisitStatus.SCHEDULED })
  status!: CollegeVisitStatus;
  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  previousEmployeeIds!: Types.ObjectId[];
  @Prop({ type: Date }) completedAt?: Date;
}

export const CollegeVisitSchema = SchemaFactory.createForClass(CollegeVisit);
CollegeVisitSchema.index({ employeeId: 1, scheduledAt: 1 });
CollegeVisitSchema.index({ previousEmployeeIds: 1 });
CollegeVisitSchema.index({ leadId: 1, scheduledAt: -1 });
CollegeVisitSchema.index({ status: 1, scheduledAt: 1 });
CollegeVisitSchema.index({ collegeName: 1 });
