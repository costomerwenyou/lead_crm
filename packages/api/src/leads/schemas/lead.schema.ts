import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Lead extends Document {
  @Prop({ type: Types.ObjectId, ref: 'School', required: true })
  schoolId!: Types.ObjectId;

  /** Display / contact name. For imports this is the student name. */
  @Prop({ required: true, trim: true })
  name!: string;

  /** Parent/guardian primary phone — used for call logging. */
  @Prop({ trim: true })
  phone?: string;

  @Prop({ lowercase: true, trim: true })
  email?: string;

  @Prop({ trim: true })
  designation?: string;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: false })
  isDemo!: boolean;

  // ── Import-only fields (optional, all backward-compatible) ───────────────────

  /** Parent/guardian secondary phone (from import column Phone No. 2). */
  @Prop({ trim: true })
  phone2?: string;

  /** Student home address. */
  @Prop({ trim: true })
  address?: string;

  /** Original date of enquiry entry from the spreadsheet. */
  @Prop()
  enquiryDate?: Date;

  /** Name of the student who referred this enquiry. */
  @Prop({ trim: true })
  referralName?: string;

  /** Class and section from the spreadsheet (e.g., "10 A"). */
  @Prop({ trim: true })
  classSection?: string;

  /** District name from spreadsheet import. */
  @Prop({ trim: true })
  district?: string;

  /** Father / guardian name from spreadsheet import. */
  @Prop({ trim: true })
  fatherName?: string;

  /** Remarks / notes from spreadsheet import. */
  @Prop({ trim: true })
  remarks?: string;

  /** Reference to the LeadImport that created this record (null for manual leads). */
  @Prop({ type: Types.ObjectId, ref: 'LeadImport' })
  importId?: Types.ObjectId;
}

export const LeadSchema = SchemaFactory.createForClass(Lead);

LeadSchema.index({ schoolId: 1 });
LeadSchema.index({ name: 'text', phone: 'text', email: 'text', designation: 'text' });
LeadSchema.index({ isActive: 1 });
// Composite student enquiry uniqueness (schoolId + normalizedName + primary phone)
// is enforced at the database level via GuardianPhone ({ schoolId: 1, normalizedName: 1, phone: 1 }, { unique: true }).
// Shared guardian phone numbers across different students are allowed.
