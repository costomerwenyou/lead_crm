import { IsDateString, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateHomeVisitDto {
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
  address!: string;

  @IsString()
  @IsOptional()
  purpose?: string;
}
