import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CollegeVisitStatus } from '../schemas/college-visit.schema';

export class UpdateCollegeVisitDto {
  @IsDateString() @IsOptional() scheduledAt?: string;
  @IsString() @IsOptional() @MinLength(2) @MaxLength(160) @Matches(/\S/) collegeName?: string;
  @IsString() @IsOptional() @MinLength(3) @MaxLength(300) @Matches(/\S/) collegeAddress?: string;
  @IsString() @IsOptional() @MaxLength(500) @Matches(/\S/) purpose?: string;
  @IsString() @IsOptional() @MaxLength(5000) notes?: string;
  @IsEnum(CollegeVisitStatus) @IsOptional() status?: CollegeVisitStatus;
  // employeeId intentionally omitted: ownership cannot be changed after creation.

  /** Optional: if provided when status=COMPLETED, creates a linked follow-up */
  @IsDateString() @IsOptional() followUpDate?: string;
  @IsString() @IsOptional() followUpNote?: string;
}
