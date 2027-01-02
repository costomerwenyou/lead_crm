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

export enum FeeStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  WAIVED = 'WAIVED',
}

export enum PaymentMethod {
  CASH = 'CASH',
  UPI = 'UPI',
  CARD = 'CARD',
  BANK_TRANSFER = 'BANK_TRANSFER',
  CHEQUE = 'CHEQUE',
}

export interface FeePayment {
  amount: number;
  paidAt: Date;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  recordedBy: Types.ObjectId;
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

  @Prop({ type: [{ type: Types.ObjectId, ref: 'User' }], default: [] })
  previousEmployeeIds!: Types.ObjectId[];

  @Prop({ default: 0, min: 0 })
  totalFee!: number;

  @Prop({ default: 0, min: 0 })
  paidAmount!: number;

  @Prop({ enum: Object.values(FeeStatus), default: FeeStatus.UNPAID })
  feeStatus!: FeeStatus;

  @Prop({ trim: true })
  admissionNumber?: string;

  @Prop({ type: Date })
  admissionDate?: Date;

  @Prop({ trim: true })
  academicYear?: string;

  @Prop({
    type: [
      {
        amount: { type: Number, required: true, min: 1 },
        paidAt: { type: Date, required: true },
        method: { type: String, enum: Object.values(PaymentMethod), required: true },
        reference: { type: String, trim: true },
        note: { type: String, trim: true },
        recordedBy: { type: Types.ObjectId, ref: 'User', required: true },
      },
    ],
    default: [],
  })
  payments!: FeePayment[];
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
