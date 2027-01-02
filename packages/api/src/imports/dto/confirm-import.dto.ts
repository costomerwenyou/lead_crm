import {
  IsObject,
  IsOptional,
  IsString,
  IsMongoId,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Map of spreadsheet school name → CRM schoolId */
export class SchoolMappingDto {
  [key: string]: string;
}

export class ConfirmImportDto {
  /** The importId returned by the preview endpoint. */
  @IsMongoId()
  importId!: string;

  /**
   * School name → CRM school ObjectId mapping.
   * Keys are the exact school name strings from the spreadsheet.
   */
  @IsObject()
  schoolMapping!: Record<string, string>;

  /** Optional: assign all imported leads to this active employee. */
  @IsMongoId()
  @IsOptional()
  assignedEmployeeId?: string;
}

export class ColumnMappingDto {
  @IsString()
  @IsOptional()
  studentName?: string;

  @IsString()
  @IsOptional()
  dateOfEntry?: string;

  @IsString()
  @IsOptional()
  schoolName?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  phone1?: string;

  @IsString()
  @IsOptional()
  phone2?: string;

  @IsString()
  @IsOptional()
  referralName?: string;

  @IsString()
  @IsOptional()
  classSection?: string;

  @IsString()
  @IsOptional()
  district?: string;

  @IsString()
  @IsOptional()
  fatherName?: string;

  @IsString()
  @IsOptional()
  remarks?: string;
}
