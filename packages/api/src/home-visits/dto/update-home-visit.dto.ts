import { IsDateString, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { HomeVisitStatus } from '../schemas/home-visit.schema';

export class UpdateHomeVisitDto {
  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  @IsString()
  @IsOptional()
  @MinLength(1)
  address?: string;

  @IsString()
  @IsOptional()
  purpose?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsEnum(HomeVisitStatus)
  @IsOptional()
  status?: HomeVisitStatus;

  /** Optional: if provided when status=COMPLETED, creates a linked follow-up */
  @IsDateString()
  @IsOptional()
  followUpDate?: string;

  @IsString()
  @IsOptional()
  followUpNote?: string;
}
