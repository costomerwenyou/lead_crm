import { IsOptional, IsString } from 'class-validator';

export class ReviewSecondRequestDto {
  @IsOptional()
  @IsString()
  decisionNote?: string;
}
