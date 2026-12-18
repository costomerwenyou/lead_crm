import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class SchoolAllocation extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  employeeId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'School', required: true })
  schoolId!: Types.ObjectId;

  @Prop({ required: true })
  allocatedDate!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  allocatedBy!: Types.ObjectId;

  // soft-deactivate rather than delete — preserves history
  @Prop({ default: true })
  isActive!: boolean;
}

export const SchoolAllocationSchema = SchemaFactory.createForClass(SchoolAllocation);

// Compound index: one active allocation per employee-school pair
SchoolAllocationSchema.index({ employeeId: 1, schoolId: 1, isActive: 1 });
SchoolAllocationSchema.index({ schoolId: 1 });
SchoolAllocationSchema.index({ employeeId: 1 });
