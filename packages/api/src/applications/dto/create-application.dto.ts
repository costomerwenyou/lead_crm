import { IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';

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
}
