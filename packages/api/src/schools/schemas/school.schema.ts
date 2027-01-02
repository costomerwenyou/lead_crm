import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export interface SchoolContactPerson {
  name: string;
  phone: string;
}

@Schema({ timestamps: true })
export class School extends Document {
  @Prop({ required: true, trim: true })
  name!: string;

  /** UDISE Code */
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ trim: true })
  taluk?: string;

  @Prop({ trim: true })
  address?: string;

  @Prop({ trim: true })
  city?: string;

  @Prop({ trim: true })
  state?: string;

  @Prop({ default: 'India', trim: true })
  country?: string;

  @Prop({ trim: true })
  pincode?: string;

  @Prop({
    type: [
      {
        _id: false,
        name: { type: String, required: true, trim: true },
        phone: { type: String, required: true, trim: true },
      },
    ],
    default: [],
  })
  contactPersons!: SchoolContactPerson[];

  @Prop({ trim: true })
  contactPerson?: string;

  @Prop({ trim: true })
  contactPhone?: string;

  @Prop({ lowercase: true, trim: true })
  contactEmail?: string;

  @Prop({ trim: true })
  website?: string;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: false })
  isDemo!: boolean;
}

export const SchoolSchema = SchemaFactory.createForClass(School);

// Indexes for efficient search
SchoolSchema.index({ name: 'text', code: 'text', taluk: 'text', city: 'text', contactPerson: 'text' });
SchoolSchema.index({ taluk: 1 });
SchoolSchema.index({ city: 1 });
SchoolSchema.index({ isActive: 1 });
