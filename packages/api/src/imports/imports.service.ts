import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as XLSX from 'xlsx';
import { LeadImport, ImportStatus, RowError } from './schemas/lead-import.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { GuardianPhone } from '../leads/schemas/guardian-phone.schema';
import { School } from '../schools/schemas/school.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { User, Role } from '../users/schemas/user.schema';
import { normalizePhone, normalizeStudentName } from '../common/phone.util';
import { ColumnMappingDto } from './dto/confirm-import.dto';

/** Row as parsed from the spreadsheet (all strings). */
export interface ParsedRow {
  rowNumber: number;
  studentName: string;
  dateOfEntry?: string;
  schoolNameRaw: string;
  address?: string;
  phone1?: string;
  phone2?: string;
  referralName?: string;
  classSection?: string;
  district?: string;
  fatherName?: string;
  remarks?: string;
}

/** A validated row ready for DB insertion (duplicates already flagged). */
export interface PreviewRow extends ParsedRow {
  valid: boolean;
  duplicate: boolean;
  schoolId?: string; // resolved if school mapped
  errors: string[];
}

export interface ParseResult {
  rows: ParsedRow[];
  detectedColumns: string[];
  unmappedSchoolNames: string[];
}

export interface PreviewResult {
  importId: string;
  filename: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  detectedColumns: string[];
  unmappedSchoolNames: string[];
  rows: PreviewRow[];
}

// ── Column heading aliases ──────────────────────────────────────────────────

const HEADING_ALIASES: Record<keyof ColumnMappingDto, string[]> = {
  studentName: ['student name', 'name of student', 'student'],
  dateOfEntry: ['date of entry', 'entry date', 'date'],
  schoolName: ['school name', 'school'],
  address: ['home address', 'address', 'home addr'],
  phone1: [
    'mobile no',
    'mobile no.',
    'mobile number',
    'mobile',
    'phone no. 1',
    'phone no 1',
    'phone1',
    'primary phone',
    'phone no.1',
    'phone no',
    'phone',
    'contact no',
  ],
  phone2: [
    'phone no. 2',
    'phone no 2',
    'phone2',
    'alternate number',
    'secondary phone',
    'phone no.2',
    'alternate no',
    'alternate mobile',
  ],
  referralName: ['referred student name', 'reference student', 'referral', 'referred by'],
  classSection: ['class & section', 'class and section', 'class section', 'class', 'section'],
  district: ['district names', 'district name', 'district'],
  fatherName: ['father name', "father's name", 'father', 'guardian name', 'parent name'],
  remarks: ['remarks', 'remark', 'notes', 'note', 'comment', 'comments'],
};

const ALL_KNOWN_ALIASES = new Set<string>([
  'sl.no',
  'sl no',
  'sl. no.',
  'sl. no',
  's.no',
  ...Object.values(HEADING_ALIASES).flat(),
]);

function detectHeaderRowIndex(rows: any[][]): number {
  const limit = Math.min(rows.length, 15);
  let bestIdx = 0;
  let bestScore = 0;

  for (let i = 0; i < limit; i++) {
    const cells = rows[i].map((c: unknown) => String(c ?? '').toLowerCase().trim()).filter(Boolean);
    if (cells.length < 2) continue;
    let score = 0;
    for (const c of cells) {
      if (ALL_KNOWN_ALIASES.has(c)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore >= 2 ? bestIdx : 0;
}

function detectColumn(headers: string[], field: keyof ColumnMappingDto): string | undefined {
  const lowers = headers.map((h) => h.toLowerCase().trim());
  for (const alias of HEADING_ALIASES[field]) {
    const idx = lowers.indexOf(alias);
    if (idx !== -1) return headers[idx];
  }
  return undefined;
}

function autoMap(headers: string[]): ColumnMappingDto {
  const result: ColumnMappingDto = {};
  for (const field of Object.keys(HEADING_ALIASES) as (keyof ColumnMappingDto)[]) {
    const col = detectColumn(headers, field);
    if (col) result[field] = col;
  }
  return result;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_ROWS = 2000;

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    @InjectModel(LeadImport.name) private importModel: Model<LeadImport>,
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(GuardianPhone.name) private guardianPhoneModel: Model<GuardianPhone>,
    @InjectModel(School.name) private schoolModel: Model<School>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  // ── Template generation ──────────────────────────────────────────────────────

  generateTemplate(format: 'csv' | 'xlsx'): Buffer {
    const headers = [
      'Sl.No',
      'District Names',
      'School Name',
      'Student Name',
      'Father Name',
      'Mobile No',
      'Remarks',
    ];
    const example = [
      1,
      'Chitradurga',
      'Sample School Name ( 29130120813 )',
      'Sample Student',
      'Sample Father Name',
      '9876543210',
      '',
    ];

    if (format === 'csv') {
      const ws = XLSX.utils.aoa_to_sheet([headers, example]);
      return Buffer.from(XLSX.utils.sheet_to_csv(ws));
    }

    const titleRow = ['Sample School Name ( 29130120813 )'];
    const ws = XLSX.utils.aoa_to_sheet([titleRow, [], headers, example]);
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } }];
    ws['!cols'] = [
      { wch: 8 },
      { wch: 16 },
      { wch: 36 },
      { wch: 24 },
      { wch: 24 },
      { wch: 15 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Leads');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }

  // ── Parse uploaded file ──────────────────────────────────────────────────────

  parseFile(
    buffer: Buffer,
    originalname: string,
    columnMapping?: Partial<ColumnMappingDto>,
  ): ParseResult {
    const ext = originalname.split('.').pop()?.toLowerCase();
    if (!ext || !['csv', 'xlsx', 'xls'].includes(ext)) {
      throw new BadRequestException('Only .csv and .xlsx files are accepted');
    }

    let wb: XLSX.WorkBook;
    try {
      wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    } catch {
      throw new BadRequestException(
        'File could not be parsed. Ensure it is a valid CSV or Excel file.',
      );
    }

    const wsName = wb.SheetNames[0];
    if (!wsName) throw new BadRequestException('File has no sheets');

    const ws = wb.Sheets[wsName];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (rows.length < 2)
      throw new BadRequestException('File has no data rows (only a header or empty)');

    const headerIdx = detectHeaderRowIndex(rows);
    const rawHeaders: string[] = rows[headerIdx].map((h: unknown) => String(h ?? '').trim());
    const mapping = { ...autoMap(rawHeaders), ...(columnMapping ?? {}) };

    // Optional sheet title row above headers (e.g. "DVS HS BHARAMASAGARA ( 29130120813 )")
    let titleSchoolFallback = '';
    if (headerIdx > 0) {
      for (let r = 0; r < headerIdx; r++) {
        const nonEmpty = rows[r].map((c: unknown) => String(c ?? '').trim()).filter(Boolean);
        if (nonEmpty.length === 1) {
          titleSchoolFallback = nonEmpty[0];
          break;
        }
      }
    }

    const indexedDataRows = rows
      .slice(headerIdx + 1)
      .map((r, offset) => ({ row: r, rowNumber: headerIdx + offset + 2 }))
      .filter(({ row }) => row.some((c: unknown) => String(c ?? '').trim()));

    if (indexedDataRows.length === 0) {
      throw new BadRequestException('File has no data rows (only a header or empty)');
    }

    if (indexedDataRows.length > MAX_ROWS) {
      throw new BadRequestException(
        `File exceeds the ${MAX_ROWS}-row limit. Split it into smaller files.`,
      );
    }

    function cellStr(row: unknown[], colName?: string): string | undefined {
      if (!colName) return undefined;
      const idx = rawHeaders.indexOf(colName);
      if (idx === -1) return undefined;
      const v = row[idx];
      if (v == null || String(v).trim() === '') return undefined;
      return String(v).trim();
    }

    function cellDate(row: unknown[], colName?: string): string | undefined {
      if (!colName) return undefined;
      const idx = rawHeaders.indexOf(colName);
      if (idx === -1) return undefined;
      const v = row[idx];
      if (v == null) return undefined;
      if (v instanceof Date) {
        return v.toISOString().split('T')[0];
      }
      const s = String(v).trim();
      return s || undefined;
    }

    const parsed: ParsedRow[] = indexedDataRows.map(({ row, rowNumber }) => ({
      rowNumber,
      studentName: cellStr(row, mapping.studentName) ?? '',
      dateOfEntry: cellDate(row, mapping.dateOfEntry),
      schoolNameRaw: cellStr(row, mapping.schoolName) || titleSchoolFallback || '',
      address: cellStr(row, mapping.address),
      phone1: cellStr(row, mapping.phone1),
      phone2: cellStr(row, mapping.phone2),
      referralName: cellStr(row, mapping.referralName),
      classSection: cellStr(row, mapping.classSection),
      district: cellStr(row, mapping.district),
      fatherName: cellStr(row, mapping.fatherName),
      remarks: cellStr(row, mapping.remarks),
    }));

    const unmappedSchoolNames = [...new Set(parsed.map((r) => r.schoolNameRaw).filter(Boolean))];

    return {
      rows: parsed,
      detectedColumns: rawHeaders,
      unmappedSchoolNames,
    };
  }

  // ── Preview (no DB writes except the import session doc) ─────────────────────

  async preview(
    buffer: Buffer,
    originalname: string,
    initiatedById: string,
    schoolMapping: Record<string, string>, // spreadsheet name → schoolId
    columnMapping?: Partial<ColumnMappingDto>,
  ): Promise<PreviewResult> {
    if (buffer.length > MAX_FILE_SIZE) {
      throw new BadRequestException('File exceeds 5 MB size limit');
    }

    const {
      rows: parsed,
      detectedColumns,
      unmappedSchoolNames,
    } = this.parseFile(buffer, originalname, columnMapping);

    // Load all schools referenced to verify IDs are valid
    const schoolIds = Object.values(schoolMapping).filter(Boolean);
    const validSchoolIds = new Set<string>();
    if (schoolIds.length > 0) {
      const schools = await this.schoolModel
        .find({ _id: { $in: schoolIds.map((id) => new Types.ObjectId(id)) }, isActive: true })
        .select('_id')
        .lean()
        .exec();
      schools.forEach((s) => validSchoolIds.add((s._id as Types.ObjectId).toString()));
    }

    // Load existing guardian phones across all target schools for composite duplicate detection
    const resolvedSchoolIds = [...validSchoolIds];
    const existingGuardianPhones =
      resolvedSchoolIds.length > 0
        ? await this.guardianPhoneModel
            .find({
              schoolId: { $in: resolvedSchoolIds.map((id) => new Types.ObjectId(id)) },
            })
            .select('schoolId normalizedName phone')
            .lean()
            .exec()
        : [];

    // Build set: "schoolId:normalizedStudentName:normalizedPrimaryPhone" for fast lookup
    const existingCompositeKeys = new Set<string>();
    for (const gp of existingGuardianPhones) {
      const sid = (gp.schoolId as Types.ObjectId).toString();
      existingCompositeKeys.add(`${sid}:${gp.normalizedName}:${gp.phone}`);
    }

    // Also track composite identities seen within this file (intra-file duplicates)
    const fileCompositeKeys = new Set<string>();

    // Validate and tag rows
    const previewRows: PreviewRow[] = [];
    for (const row of parsed) {
      const errors: string[] = [];
      const normName = normalizeStudentName(row.studentName);

      if (!row.studentName || !normName) errors.push('Student name is required');
      if (!row.schoolNameRaw) errors.push('School name is required');

      const resolvedSchoolId = schoolMapping[row.schoolNameRaw];
      if (row.schoolNameRaw && !resolvedSchoolId) {
        errors.push(`School "${row.schoolNameRaw}" is not mapped to a CRM school`);
      } else if (resolvedSchoolId && !validSchoolIds.has(resolvedSchoolId)) {
        errors.push(`Mapped school ID is invalid or inactive`);
      }

      const p1 = normalizePhone(row.phone1);
      const p2 = normalizePhone(row.phone2);

      if (row.phone1 && !p1)
        errors.push('Phone No. 1 is not a valid 10-digit Indian mobile number');
      if (row.phone2 && !p2)
        errors.push('Phone No. 2 is not a valid 10-digit Indian mobile number');

      if (!row.phone1 && !row.phone2) {
        errors.push('At least one phone number is required');
      }

      let duplicate = false;
      if (resolvedSchoolId && validSchoolIds.has(resolvedSchoolId) && normName && p1) {
        const compositeKey = `${resolvedSchoolId}:${normName}:${p1}`;
        if (existingCompositeKeys.has(compositeKey) || fileCompositeKeys.has(compositeKey)) {
          duplicate = true;
          errors.push(
            `Duplicate: student with name "${row.studentName}" and primary phone "${p1}" already exists at this school in ${existingCompositeKeys.has(compositeKey) ? 'the database' : 'this file'}`,
          );
        } else {
          fileCompositeKeys.add(compositeKey);
          existingCompositeKeys.add(compositeKey);
        }
      }

      if (row.dateOfEntry) {
        const d = new Date(row.dateOfEntry);
        if (isNaN(d.getTime())) errors.push('Date of Entry is not a valid date');
      }

      previewRows.push({
        ...row,
        valid: errors.length === 0 && !duplicate,
        duplicate,
        schoolId: resolvedSchoolId,
        errors,
      });
    }

    const validRows = previewRows.filter((r) => r.valid).length;
    const invalidRows = previewRows.filter((r) => !r.valid && !r.duplicate).length;
    const duplicateRows = previewRows.filter((r) => r.duplicate).length;

    // Verify storage safety against MongoDB 16 MB document size limit
    const previewRowsJson = JSON.stringify(previewRows);
    if (Buffer.byteLength(previewRowsJson, 'utf8') > 8 * 1024 * 1024) {
      throw new BadRequestException(
        'Preview data exceeds maximum document storage limit (8 MB). Please split the spreadsheet into smaller batches.',
      );
    }

    // Create the import session document (PENDING, no leads yet)
    const sanitizedName = originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);

    const imp = await new this.importModel({
      filename: sanitizedName,
      initiatedBy: new Types.ObjectId(initiatedById),
      status: ImportStatus.PENDING,
      totalRows: previewRows.length,
      importedRows: 0,
      duplicateRows,
      invalidRows,
      failedRows: 0,
      schoolMappingJson: JSON.stringify(schoolMapping),
      previewRowsJson,
      expiresAt: new Date(Date.now() + 1800 * 1000), // 30-minute session TTL
    }).save();

    return {
      importId: (imp._id as Types.ObjectId).toString(),
      filename: sanitizedName,
      totalRows: previewRows.length,
      validRows,
      invalidRows,
      duplicateRows,
      detectedColumns,
      unmappedSchoolNames,
      rows: previewRows,
    };
  }

  // ── Confirm import ───────────────────────────────────────────────────────────

  async confirm(
    buffer: Buffer,
    importId: string,
    initiatedById: string,
    schoolMapping: Record<string, string>,
    assignedEmployeeId?: string,
    columnMapping?: Partial<ColumnMappingDto>,
  ): Promise<LeadImport> {
    // Atomic: flip PENDING → PROCESSING or recover stale PROCESSING; verifies not expired and prevents replay
    const now = new Date();
    const staleThreshold = new Date(Date.now() - 10 * 60 * 1000); // 10-minute recovery threshold
    const imp = await this.importModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(importId),
          $or: [
            {
              status: ImportStatus.PENDING,
              $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
            },
            {
              status: ImportStatus.PROCESSING,
              updatedAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: { status: ImportStatus.PROCESSING },
          $unset: { expiresAt: 1 },
        },
        { new: true },
      )
      .exec();

    if (!imp) {
      // Either already processed, actively processing, expired, or wrong ID
      throw new ConflictException(
        'Import session not found, already processed, or expired. Upload the file again.',
      );
    }

    // Verify the user is the same initiator (prevents cross-user replay)
    if (imp.initiatedBy.toString() !== initiatedById) {
      await this.importModel
        .findByIdAndUpdate(importId, { $set: { status: ImportStatus.PENDING } })
        .exec();
      throw new ForbiddenException('You are not the initiator of this import session');
    }

    // Optionally validate employee
    if (assignedEmployeeId) {
      const emp = await this.userModel.findById(assignedEmployeeId).lean().exec();
      if (!emp || !emp.isActive) {
        await this.importModel
          .findByIdAndUpdate(importId, { $set: { status: ImportStatus.PENDING } })
          .exec();
        throw new BadRequestException('Assigned employee does not exist or is inactive');
      }
      if (emp.role === Role.SUPER_ADMIN || emp.role === Role.ADMIN) {
        await this.importModel
          .findByIdAndUpdate(importId, { $set: { status: ImportStatus.PENDING } })
          .exec();
        throw new BadRequestException('Assigned user must be an employee, not an admin');
      }
    }

    // Re-parse file from buffer if sent, or load from stored previewRowsJson (persistent preview)
    let parsed: ParsedRow[] = [];
    if (buffer && buffer.length > 0) {
      parsed = this.parseFile(buffer, imp.filename, columnMapping).rows;
    } else if (imp.previewRowsJson) {
      parsed = JSON.parse(imp.previewRowsJson);
    } else {
      throw new BadRequestException('No preview data or file available for confirmation');
    }

    const rowErrors: RowError[] = [];
    let importedRows = 0;
    let duplicateRows = 0;
    let invalidRows = 0;
    let failedRows = 0;

    try {
      // Stale processing recovery: clean up any partially imported leads from previous aborted attempt
      const existingPartialLeads = await this.leadModel
        .find({ importId: imp._id })
        .select('_id')
        .lean()
        .exec();
      if (existingPartialLeads.length > 0) {
        const leadIds = existingPartialLeads.map((l) => l._id);
        await this.guardianPhoneModel.deleteMany({ leadId: { $in: leadIds } }).exec();
        await this.leadModel.deleteMany({ importId: imp._id }).exec();
      }

      // Reload existing guardian phones from database for composite duplicate detection
      const resolvedSchoolIds = [...new Set(Object.values(schoolMapping).filter(Boolean))];
      const existingGuardianPhones =
        resolvedSchoolIds.length > 0
          ? await this.guardianPhoneModel
              .find({
                schoolId: { $in: resolvedSchoolIds.map((id) => new Types.ObjectId(id)) },
              })
              .select('schoolId normalizedName phone')
              .lean()
              .exec()
          : [];

      const existingCompositeKeys = new Set<string>();
      for (const gp of existingGuardianPhones) {
        existingCompositeKeys.add(
          `${(gp.schoolId as Types.ObjectId).toString()}:${gp.normalizedName}:${gp.phone}`,
        );
      }

      const fileCompositeKeys = new Set<string>();

      // Batch insert with database-enforced composite uniqueness
      for (const row of parsed) {
        const errors: string[] = [];
        const normName = normalizeStudentName(row.studentName);

        if (!row.studentName || !normName) {
          errors.push('Student name is required');
          invalidRows++;
          rowErrors.push({ row: row.rowNumber, studentName: row.studentName || '(empty)', errors });
          continue;
        }

        const resolvedSchoolId = schoolMapping[row.schoolNameRaw];
        if (!resolvedSchoolId) {
          errors.push(`School "${row.schoolNameRaw}" is not mapped`);
          invalidRows++;
          rowErrors.push({ row: row.rowNumber, studentName: row.studentName, errors });
          continue;
        }

        const p1 = normalizePhone(row.phone1);
        const p2 = normalizePhone(row.phone2);
        if (!p1 && !p2) {
          errors.push('At least one valid phone number is required');
          invalidRows++;
          rowErrors.push({ row: row.rowNumber, studentName: row.studentName, errors });
          continue;
        }

        const sid = resolvedSchoolId;

        // Composite duplicate check: School + Student Name + Primary Phone
        if (p1 && normName) {
          const compositeKey = `${sid}:${normName}:${p1}`;
          if (existingCompositeKeys.has(compositeKey) || fileCompositeKeys.has(compositeKey)) {
            duplicateRows++;
            rowErrors.push({
              row: row.rowNumber,
              studentName: row.studentName,
              errors: ['Duplicate student name and primary phone number at this school'],
            });
            continue;
          }
        }

        let enquiryDate: Date | undefined;
        if (row.dateOfEntry) {
          const d = new Date(row.dateOfEntry);
          if (!isNaN(d.getTime())) enquiryDate = d;
        }

        let savedLead: Lead | null = null;
        try {
          savedLead = await new this.leadModel({
            schoolId: new Types.ObjectId(sid),
            name: row.studentName,
            phone: p1 ?? undefined,
            phone2: p2 ?? undefined,
            address: row.address,
            enquiryDate,
            referralName: row.referralName,
            classSection: row.classSection,
            district: row.district,
            fatherName: row.fatherName,
            remarks: row.remarks,
            importId: imp._id,
          }).save();

          // Enforce composite database-level uniqueness across School + Normalized Name + Primary Phone
          if (p1 && normName) {
            await new this.guardianPhoneModel({
              schoolId: new Types.ObjectId(sid),
              normalizedName: normName,
              phone: p1,
              leadId: savedLead!._id,
            }).save();

            const compositeKey = `${sid}:${normName}:${p1}`;
            fileCompositeKeys.add(compositeKey);
            existingCompositeKeys.add(compositeKey);
          }

          importedRows++;
        } catch (err: unknown) {
          // Compensating rollback: clean up lead and guardian phone to avoid orphaned records
          if (savedLead) {
            await this.leadModel.findByIdAndDelete(savedLead._id).exec();
            await this.guardianPhoneModel.deleteMany({ leadId: savedLead._id }).exec();
          }

          const e = err as { code?: number };
          if (e.code === 11000) {
            duplicateRows++;
            rowErrors.push({
              row: row.rowNumber,
              studentName: row.studentName,
              errors: ['Concurrent duplicate detected by database unique constraint'],
            });
          } else {
            this.logger.error(`Row ${row.rowNumber} insert failed: ${(err as Error).message}`);
            failedRows++;
            rowErrors.push({
              row: row.rowNumber,
              studentName: row.studentName,
              errors: ['Insert failed: internal error'],
            });
          }
        }
      }
    } catch (batchErr) {
      // Top-level failure handling: record FAILED state and retain history
      await this.importModel
        .findByIdAndUpdate(importId, {
          $set: {
            status: ImportStatus.FAILED,
            completedAt: new Date(),
            errorSummaryJson: JSON.stringify([
              { row: 0, studentName: 'Batch Failure', errors: [(batchErr as Error).message] },
            ]),
          },
          $unset: { expiresAt: 1 },
        })
        .exec();
      throw batchErr;
    }

    // Update import record to COMPLETED and permanently retain history by unsetting expiresAt
    const updated = await this.importModel
      .findByIdAndUpdate(
        importId,
        {
          $set: {
            status: ImportStatus.COMPLETED,
            importedRows,
            duplicateRows,
            invalidRows,
            failedRows,
            completedAt: new Date(),
            errorSummaryJson: JSON.stringify(rowErrors),
            assignedEmployeeId: assignedEmployeeId
              ? new Types.ObjectId(assignedEmployeeId)
              : undefined,
          },
          $unset: { expiresAt: 1 },
        },
        { new: true },
      )
      .exec();

    return updated!;
  }

  // ── History ──────────────────────────────────────────────────────────────────

  async findHistory(
    userId: string,
    isAdmin: boolean,
    skip = 0,
    limit = 20,
  ): Promise<{ data: LeadImport[]; total: number }> {
    const query = isAdmin ? {} : { initiatedBy: new Types.ObjectId(userId) };
    const lim = Math.min(limit, 100);
    const [data, total] = await Promise.all([
      this.importModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(lim)
        .populate('initiatedBy', 'name email')
        .populate('assignedEmployeeId', 'name email')
        .exec(),
      this.importModel.countDocuments(query).exec(),
    ]);
    return { data, total };
  }

  async findById(id: string, userId: string, isAdmin: boolean): Promise<LeadImport> {
    const imp = await this.importModel
      .findById(id)
      .populate('initiatedBy', 'name email')
      .populate('assignedEmployeeId', 'name email')
      .exec();
    if (!imp) throw new NotFoundException('Import record not found');
    if (!isAdmin && imp.initiatedBy.toString() !== userId) {
      throw new NotFoundException('Import record not found');
    }
    return imp;
  }

  /** School search helper used by the import UI. */
  async searchSchools(
    query: string,
    limit = 20,
  ): Promise<Pick<School, '_id' | 'name' | 'code' | 'city'>[]> {
    const lim = Math.min(limit, 50);
    const filter = query ? { $text: { $search: query }, isActive: true } : { isActive: true };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this.schoolModel
      .find(filter)
      .limit(lim)
      .select('_id name code city')
      .lean()
      .exec() as any;
  }
}
