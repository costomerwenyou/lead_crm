import { IsMongoId, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateSecondRequestDto {
  @IsMongoId()
  leadId!: string;

  @IsMongoId()
  existingApplicationId!: string;

  @IsNotEmpty()
  @IsString()
  requestedCourse!: string;

  @IsOptional()
  @IsString()
  requestedInstitution?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  reason!: string;
}
