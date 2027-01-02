import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum PasswordResetStatus {
  PENDING = 'PENDING',
  CODE_ISSUED = 'CODE_ISSUED',
  COMPLETED = 'COMPLETED',
  DISMISSED = 'DISMISSED',
}

@Schema({ timestamps: true })
export class PasswordResetRequest extends Document {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ uppercase: true, trim: true })
  employeeId?: string;

  @Prop({ lowercase: true, trim: true })
  email?: string;

  @Prop({ trim: true, maxlength: 300 })
  note?: string;

  @Prop({ enum: Object.values(PasswordResetStatus), default: PasswordResetStatus.PENDING })
  status!: PasswordResetStatus;

  /** SHA-256 hash of the one-time reset code issued by an administrator */
  @Prop({ select: false })
  resetCodeHash?: string;

  @Prop()
  codeExpiresAt?: Date;

  @Prop({ default: 0 })
  attempts!: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  issuedBy?: Types.ObjectId;

  @Prop()
  completedAt?: Date;
}

export const PasswordResetRequestSchema = SchemaFactory.createForClass(PasswordResetRequest);

PasswordResetRequestSchema.index({ userId: 1, status: 1 });
PasswordResetRequestSchema.index({ email: 1, status: 1 });
PasswordResetRequestSchema.index({ createdAt: -1 });
