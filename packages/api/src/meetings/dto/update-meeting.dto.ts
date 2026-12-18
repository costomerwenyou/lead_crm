import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { MeetingStatus, MeetingType } from '../schemas/meeting.schema';

export class UpdateMeetingDto {
  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  @IsString()
  @IsOptional()
  location?: string;

  @IsEnum(MeetingType)
  @IsOptional()
  meetingType?: MeetingType;

  @IsString()
  @IsOptional()
  purpose?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsEnum(MeetingStatus)
  @IsOptional()
  status?: MeetingStatus;

  @IsString()
  @IsOptional()
  cancellationReason?: string;

  /** Optional: if provided when status=COMPLETED, creates a linked follow-up */
  @IsDateString()
  @IsOptional()
  followUpDate?: string;

  @IsString()
  @IsOptional()
  followUpNote?: string;
}
