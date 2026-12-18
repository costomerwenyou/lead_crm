import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCollegeVisitDto {
  @IsString() @IsNotEmpty() leadId!: string;
  @IsString() @IsOptional() employeeId?: string;
  @IsDateString() scheduledAt!: string;
  @IsString() @MinLength(2) @MaxLength(160) @Matches(/\S/) collegeName!: string;
  @IsString() @MinLength(3) @MaxLength(300) @Matches(/\S/) collegeAddress!: string;
  @IsString() @IsNotEmpty() @MaxLength(500) @Matches(/\S/) purpose!: string;
  @IsString() @IsOptional() @MaxLength(5000) notes?: string;
}
