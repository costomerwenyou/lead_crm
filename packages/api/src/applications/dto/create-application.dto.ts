import { IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateApplicationDto {
  @IsMongoId()
  leadId!: string;

  @IsNotEmpty()
  @IsString()
  course!: string;

  @IsOptional()
  @IsString()
  institution?: string;

  @IsOptional()
  @IsMongoId()
  employeeId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalFee?: number;

  @IsOptional()
  @IsString()
  academicYear?: string;
}
