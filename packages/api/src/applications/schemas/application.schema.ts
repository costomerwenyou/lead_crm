import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum ApplicationStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  WITHDRAWN = 'WITHDRAWN',
}

@Schema({ timestamps: true })
export class Application extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'School', required: true })
  schoolId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId!: Types.ObjectId;

  @Prop({ required: true, unique: true })
  applicationRef!: string;

  @Prop({ required: true, trim: true })
  course!: string;

  @Prop({ trim: true })
  institution?: string;

  @Prop({ enum: Object.values(ApplicationStatus), default: ApplicationStatus.DRAFT })
  status!: ApplicationStatus;

  @Prop()
  notes?: string;

  @Prop({ default: true })
  isInitial!: boolean;

  @Prop({ type: Types.ObjectId, ref: 'SecondApplicationRequest' })
  approvedRequestId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy!: Types.ObjectId;
}

export const ApplicationSchema = SchemaFactory.createForClass(Application);

// ponytail: partial unique index enforces one initial app per lead; concurrent races caught at DB level
ApplicationSchema.index(
  { leadId: 1, isInitial: 1 },
  { unique: true, partialFilterExpression: { isInitial: true } },
);
ApplicationSchema.index({ employeeId: 1, status: 1 });
ApplicationSchema.index({ schoolId: 1 });
ApplicationSchema.index({ status: 1 });
