import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateFollowUpDto {
  @IsString()
  @IsOptional()
  leadId?: string;

  @IsString()
  @IsOptional()
  callActivityId?: string;

  @IsString()
  @IsOptional()
  meetingId?: string;

  @IsString()
  @IsOptional()
  homeVisitId?: string;

  @IsString()
  @IsOptional()
  collegeVisitId?: string;

  @IsDateString()
  @IsNotEmpty()
  scheduledAt!: string;

  @IsString()
  @IsOptional()
  note?: string;
}
