import { BadRequestException } from '@nestjs/common';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { CallOutcome } from '../schemas/call-activity.schema';

export class CreateCallDto {
  @IsEnum(CallOutcome)
  @IsNotEmpty()
  outcome!: CallOutcome;

  // Required when outcome is NOT_INTERESTED
  @IsString()
  @IsOptional()
  reason?: string;

  @IsString()
  @IsOptional()
  note?: string;

  // Required when outcome is INTERESTED (ISO date string or parseable datetime)
  @IsString()
  @IsOptional()
  followUpDate?: string;

  @IsString()
  @IsOptional()
  followUpNote?: string;

  /**
   * Cross-field validation enforcing business rules:
   * - NOT_INTERESTED requires non-empty reason and note
   * - INTERESTED requires a valid followUpDate
   * - NOT_RECEIVED has no extra mandatory fields
   */
  static validateOutcomeFields(dto: CreateCallDto): void {
    if (dto.outcome === CallOutcome.NOT_INTERESTED) {
      if (!dto.reason?.trim()) {
        throw new BadRequestException('reason is required when outcome is NOT_INTERESTED');
      }
      if (!dto.note?.trim()) {
        throw new BadRequestException('note is required when outcome is NOT_INTERESTED');
      }
    }

    if (dto.outcome === CallOutcome.INTERESTED) {
      if (!dto.followUpDate?.trim()) {
        throw new BadRequestException('followUpDate is required when outcome is INTERESTED');
      }
      const parsed = new Date(dto.followUpDate);
      if (isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid followUpDate');
      }
    }
  }
}
