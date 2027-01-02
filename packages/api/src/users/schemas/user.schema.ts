import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export enum Role {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  EMPLOYEE = 'EMPLOYEE',
}

@Schema({ timestamps: true })
export class User extends Document {
  @Prop({ unique: true, sparse: true, uppercase: true, trim: true })
  employeeId?: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ unique: true, sparse: true, lowercase: true, trim: true })
  email?: string;

  @Prop({ trim: true })
  phone?: string;

  @Prop({ trim: true })
  designation?: string;

  // select: false ensures the hash is never accidentally returned in queries
  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ type: String, enum: Role, default: Role.EMPLOYEE })
  role!: Role;

  @Prop({ default: true })
  isActive!: boolean;
}

export const UserSchema = SchemaFactory.createForClass(User);
