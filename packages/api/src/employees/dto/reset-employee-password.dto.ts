import { IsOptional, IsString, MinLength } from 'class-validator';

export class ResetEmployeePasswordDto {
  @IsString()
  @MinLength(6)
  @IsOptional()
  newPassword?: string;
}
