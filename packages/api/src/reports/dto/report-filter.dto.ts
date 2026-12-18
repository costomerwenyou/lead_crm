import { IsDateString, IsEnum, IsMongoId, IsOptional } from 'class-validator';
import { ReportPeriod } from '../../common/ist-date.util';

export class ReportFilterDto {
  @IsOptional()
  @IsEnum(['today', 'yesterday', 'week', 'last7days', 'month', 'last30days', 'prev_month'])
  period?: ReportPeriod;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsMongoId()
  employeeId?: string;

  @IsOptional()
  @IsMongoId()
  schoolId?: string;
}
