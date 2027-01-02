import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { Role } from '../../users/schemas/user.schema';

export class UpdateEmployeeDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEnum(Role)
  @IsOptional()
  role?: Role;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
