import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class GuardianPhone extends Document {
  @Prop({ type: Types.ObjectId, ref: 'School', required: true })
  schoolId!: Types.ObjectId;

  /** Normalized student name (trimmed, lowercased). */
  @Prop({ required: true, trim: true, lowercase: true })
  normalizedName!: string;

  /** Normalized 10-digit primary guardian phone number. */
  @Prop({ required: true, trim: true })
  phone!: string;

  @Prop({ type: Types.ObjectId, ref: 'Lead', required: true })
  leadId!: Types.ObjectId;
}

export const GuardianPhoneSchema = SchemaFactory.createForClass(GuardianPhone);

// Composite unique constraint:
// A student enquiry duplicate requires matching School + Normalized Student Name + Normalized Primary Guardian Phone.
// Siblings or distinct students sharing a guardian phone number are permitted.
// Phone No. 2 is an additional contact and does not independently form a duplicate identity.
GuardianPhoneSchema.index({ schoolId: 1, normalizedName: 1, phone: 1 }, { unique: true });
GuardianPhoneSchema.index({ leadId: 1 });
