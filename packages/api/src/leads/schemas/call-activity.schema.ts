import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum CallOutcome {
  NOT_RECEIVED = 'NOT_RECEIVED',
  NOT_INTERESTED = 'NOT_INTERESTED',
  INTERESTED = 'INTERESTED',
}

@Schema({ timestamps: true })
export class CallActivity extends Document {
  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId!: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  callNumber!: number;

  @Prop({ required: true })
  calledAt!: Date;

  @Prop({ type: String, enum: CallOutcome, required: true })
  outcome!: CallOutcome;

  // Only relevant for NOT_INTERESTED; free-text at this stage
  @Prop({ trim: true })
  reason?: string;

  @Prop({ trim: true })
  note?: string;
}

export const CallActivitySchema = SchemaFactory.createForClass(CallActivity);

// Queries: all calls for a lead, calls by employee, by date, by outcome
// unique: true is the SAFETY NET — concurrent inserts that race on count+1 will
// produce a MongoDB 11000 duplicate-key error; the service catches and retries.
CallActivitySchema.index({ leadId: 1, callNumber: 1 }, { unique: true });
CallActivitySchema.index({ employeeId: 1 });
CallActivitySchema.index({ calledAt: -1 });
CallActivitySchema.index({ outcome: 1 });
