import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { MeetingType } from '../schemas/meeting.schema';

export class CreateMeetingDto {
  @IsString()
  @IsNotEmpty()
  leadId!: string;

  @IsString()
  @IsOptional()
  employeeId?: string;

  @IsDateString()
  scheduledAt!: string;

  @IsString()
  @IsNotEmpty()
  location!: string;

  @IsEnum(MeetingType)
  meetingType!: MeetingType;

  @IsString()
  @IsOptional()
  purpose?: string;
}
