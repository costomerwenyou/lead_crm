import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { FollowUpStatus } from '../schemas/follow-up.schema';

export class UpdateFollowUpDto {
  @IsEnum(FollowUpStatus)
  @IsOptional()
  status?: FollowUpStatus;

  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  @IsString()
  @IsOptional()
  note?: string;
}
