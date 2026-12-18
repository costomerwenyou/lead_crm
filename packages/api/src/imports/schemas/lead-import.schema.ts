import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum ImportStatus {
  PENDING = 'PENDING', // preview generated, not yet confirmed
  PROCESSING = 'PROCESSING', // confirm accepted, batch running
  COMPLETED = 'COMPLETED', // all done (may have partial failures)
  FAILED = 'FAILED', // fatal error; nothing was imported
}

/** Minimal per-row error record — no raw data stored server-side. */
export interface RowError {
  row: number;
  studentName: string;
  errors: string[];
}

@Schema({ timestamps: true })
export class LeadImport extends Document {
  /** Sanitized filename (no path traversal, truncated). */
  @Prop({ required: true, trim: true })
  filename!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  initiatedBy!: Types.ObjectId;

  @Prop({ type: String, enum: ImportStatus, default: ImportStatus.PENDING })
  status!: ImportStatus;

  @Prop({ default: 0 })
  totalRows!: number;

  @Prop({ default: 0 })
  importedRows!: number;

  @Prop({ default: 0 })
  duplicateRows!: number;

  @Prop({ default: 0 })
  invalidRows!: number;

  @Prop({ default: 0 })
  failedRows!: number;

  /** Row-level errors — stored as JSON string to avoid nested-doc indexing. */
  @Prop({ type: String })
  errorSummaryJson?: string;

  /** School mapping used: { spreadsheetName: schoolId } serialized. */
  @Prop({ type: String })
  schoolMappingJson?: string;

  /** Serialized preview rows — ensures persistent preview across server restarts. */
  @Prop({ type: String })
  previewRowsJson?: string;

  /** Employee assigned (optional). */
  @Prop({ type: Types.ObjectId, ref: 'User' })
  assignedEmployeeId?: Types.ObjectId;

  /** ISO timestamp when import batch completed. */
  @Prop()
  completedAt?: Date;

  /**
   * Dedicated TTL field for unconfirmed PENDING preview sessions (e.g. now + 30 mins).
   * Unset upon confirmation so completed and failed history records are permanently retained.
   */
  @Prop({ type: Date })
  expiresAt?: Date;
}

export const LeadImportSchema = SchemaFactory.createForClass(LeadImport);

// TTL: Only documents with an active expiresAt field are purged by MongoDB.
// Completed and failed history records omit expiresAt and are permanently retained.
LeadImportSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
LeadImportSchema.index({ initiatedBy: 1 });
LeadImportSchema.index({ status: 1 });
