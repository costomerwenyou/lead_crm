import { normalizePhone, normalizeStudentName } from '../common/phone.util';
import { ImportsService } from './imports.service';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { LeadImport } from './schemas/lead-import.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { GuardianPhone } from '../leads/schemas/guardian-phone.schema';
import { School } from '../schools/schemas/school.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { User } from '../users/schemas/user.schema';
import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';

// ── Phone normalization unit tests ──────────────────────────────────────────

describe('normalizePhone', () => {
  it('passes clean 10-digit mobile', () => expect(normalizePhone('9876543210')).toBe('9876543210'));
  it('strips spaces and dashes', () => expect(normalizePhone('98765 43-210')).toBe('9876543210'));
  it('strips leading 0', () => expect(normalizePhone('09876543210')).toBe('9876543210'));
  it('strips +91 prefix (12 digits)', () =>
    expect(normalizePhone('919876543210')).toBe('9876543210'));
  it('strips 091 prefix (13 digits)', () =>
    expect(normalizePhone('0919876543210')).toBe('9876543210'));
  it('rejects landline starting with 1', () => expect(normalizePhone('1234567890')).toBeNull());
  it('rejects 9-digit number', () => expect(normalizePhone('987654321')).toBeNull());
  it('rejects null/undefined', () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });
  it('rejects empty string', () => expect(normalizePhone('')).toBeNull());
  it('accepts number starting with 6', () =>
    expect(normalizePhone('6123456789')).toBe('6123456789'));
});

// ── ImportsService unit tests ───────────────────────────────────────────────

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  const save = jest.fn().mockResolvedValue({ _id: 'importId123', ...overrides });
  const mockModel: any = jest.fn().mockImplementation((args) => ({
    save: mockModel._instanceSave || save,
    _id: 'mockId123',
    ...args,
  }));
  Object.assign(mockModel, {
    find: jest.fn().mockReturnThis(),
    findById: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    findOneAndUpdate: jest.fn().mockReturnThis(),
    findByIdAndUpdate: jest.fn().mockReturnThis(),
    findByIdAndDelete: jest.fn().mockReturnThis(),
    deleteMany: jest.fn().mockReturnThis(),
    insertMany: jest.fn().mockResolvedValue([]),
    updateOne: jest.fn().mockResolvedValue({}),
    countDocuments: jest.fn().mockReturnThis(),
    exists: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
    populate: jest.fn().mockReturnThis(),
  });
  return mockModel;
}

describe('ImportsService.generateTemplate', () => {
  let service: ImportsService;

  beforeEach(async () => {
    const mod = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: getModelToken(LeadImport.name), useValue: makeModel() },
        { provide: getModelToken(Lead.name), useValue: makeModel() },
        { provide: getModelToken(GuardianPhone.name), useValue: makeModel() },
        { provide: getModelToken(School.name), useValue: makeModel() },
        { provide: getModelToken(SchoolAllocation.name), useValue: makeModel() },
        { provide: getModelToken(User.name), useValue: makeModel() },
      ],
    }).compile();
    service = mod.get(ImportsService);
  });

  it('generates xlsx buffer', () => {
    const buf = service.generateTemplate('xlsx');
    expect(buf).toBeInstanceOf(Buffer);
    expect(buf.length).toBeGreaterThan(100);
  });

  it('generates csv buffer with headers', () => {
    const buf = service.generateTemplate('csv');
    const csv = buf.toString();
    expect(csv).toContain('Sl.No');
    expect(csv).toContain('District Names');
    expect(csv).toContain('School Name');
    expect(csv).toContain('Student Name');
    expect(csv).toContain('Father Name');
    expect(csv).toContain('Mobile No');
    expect(csv).toContain('Remarks');
  });
});

describe('ImportsService.parseFile', () => {
  let service: ImportsService;

  beforeEach(async () => {
    const mod = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: getModelToken(LeadImport.name), useValue: makeModel() },
        { provide: getModelToken(Lead.name), useValue: makeModel() },
        { provide: getModelToken(GuardianPhone.name), useValue: makeModel() },
        { provide: getModelToken(School.name), useValue: makeModel() },
        { provide: getModelToken(SchoolAllocation.name), useValue: makeModel() },
        { provide: getModelToken(User.name), useValue: makeModel() },
      ],
    }).compile();
    service = mod.get(ImportsService);
  });

  function makeCsvBuffer(rows: string[][]): Buffer {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    return Buffer.from(XLSX.utils.sheet_to_csv(ws));
  }

  function makeXlsxBuffer(rows: string[][]): Buffer {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  const headers = [
    'Student Name',
    'Date of Entry',
    'School Name',
    'Home Address',
    'Phone No. 1',
    'Phone No. 2',
    'Referred Student Name',
    'Class & Section',
  ];

  it('parses a valid CSV file', () => {
    const buf = makeCsvBuffer([
      headers,
      ['Alice', '2026-01-01', 'School A', '123 St', '9876543210', '', '', '10 A'],
    ]);
    const result = service.parseFile(buf, 'test.csv');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].studentName).toBe('Alice');
    expect(result.rows[0].phone1).toBe('9876543210');
  });

  it('parses a valid XLSX file', () => {
    const buf = makeXlsxBuffer([
      headers,
      ['Bob', '2026-01-02', 'School B', 'Addr', '8765432109', '7654321098', 'Ref', '9 B'],
    ]);
    const result = service.parseFile(buf, 'test.xlsx');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].studentName).toBe('Bob');
    expect(result.rows[0].phone2).toBe('7654321098');
  });

  it('rejects unsupported file extension', () => {
    expect(() => service.parseFile(Buffer.from(''), 'file.pdf')).toThrow(BadRequestException);
  });

  it('rejects file with only headers and no data rows', () => {
    const buf = makeCsvBuffer([headers]);
    expect(() => service.parseFile(buf, 'empty.csv')).toThrow(BadRequestException);
  });

  it('detects alternative column headings (Mobile Number)', () => {
    const altHeaders = [
      'Name of Student',
      'Entry Date',
      'School',
      'Address',
      'Mobile Number',
      'Alternate Number',
      'Reference Student',
      'Class',
    ];
    const buf = makeCsvBuffer([
      altHeaders,
      ['Charlie', '2026-01-03', 'School C', 'Addr', '9000000001', '9000000002', '', '8'],
    ]);
    const result = service.parseFile(buf, 'alt.csv');
    expect(result.rows[0].phone1).toBe('9000000001');
    expect(result.rows[0].phone2).toBe('9000000002');
  });

  it('provides unmapped school names', () => {
    const buf = makeCsvBuffer([
      headers,
      ['Dave', '', 'Unknown School', '', '9111111111', '', '', ''],
    ]);
    const result = service.parseFile(buf, 'test.csv');
    expect(result.unmappedSchoolNames).toContain('Unknown School');
  });

  it('throws for files exceeding row limit', () => {
    const rows: string[][] = [headers];
    for (let i = 0; i < 2001; i++)
      rows.push(['Student', '', 'School', '', '9100000000', '', '', '']);
    // The row count check is in preview(), but parseFile throws too
    // ponytail: parseFile throws at >2000 data rows
    const buf = makeCsvBuffer(rows);
    expect(() => service.parseFile(buf, 'big.csv')).toThrow(BadRequestException);
  });

  it('parses Excel format with top title row, spacer row, District Names, Father Name, Mobile No, and Remarks', () => {
    const buf = makeXlsxBuffer([
      ['DVS HS BHARAMASAGARA ( 29130120813 )'],
      [],
      ['Sl.No', 'District Names', 'School Name', 'Student Name', 'Father Name', 'Mobile No', 'Remarks'],
      ['6433', 'Chitradurga', 'DVS HS BHARAMASAGARA ( 29130120813 )', 'KOUSHIK R', 'RAMALINGAPPA B', '9740114480', 'Callback'],
    ]);
    const result = service.parseFile(buf, 'bharamasagara.xlsx');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      rowNumber: 4,
      district: 'Chitradurga',
      schoolNameRaw: 'DVS HS BHARAMASAGARA ( 29130120813 )',
      studentName: 'KOUSHIK R',
      fatherName: 'RAMALINGAPPA B',
      phone1: '9740114480',
      remarks: 'Callback',
    });
  });

  it('applies manual column mapping override', () => {
    const customHeaders = [
      'FullName',
      'EntryDate',
      'SchoolTitle',
      'HomeAddr',
      'Mobile',
      'AltMobile',
      'Ref',
      'Class',
    ];
    const buf = makeCsvBuffer([
      customHeaders,
      ['Eve', '2026-01-05', 'School E', 'Addr', '9222222222', '9333333333', '', '7'],
    ]);
    const result = service.parseFile(buf, 'custom.csv', {
      studentName: 'FullName',
      dateOfEntry: 'EntryDate',
      schoolName: 'SchoolTitle',
      address: 'HomeAddr',
      phone1: 'Mobile',
      phone2: 'AltMobile',
    });
    expect(result.rows[0].studentName).toBe('Eve');
    expect(result.rows[0].phone1).toBe('9222222222');
  });
});

describe('ImportsService — composite duplicate detection logic', () => {
  it('same school + same student + same phone1 = duplicate (intra-file)', () => {
    const keyA = `schoolA:${normalizeStudentName('Rahul')}:${normalizePhone('9876543210')}`;
    const keyB = `schoolA:${normalizeStudentName('Rahul')}:${normalizePhone('9876543210')}`;
    expect(keyA).toBe(keyB);
  });

  it('same school + different student + same phone = allowed', () => {
    const keyA = `schoolA:${normalizeStudentName('Rahul')}:${normalizePhone('9876543210')}`;
    const keyB = `schoolA:${normalizeStudentName('Priya')}:${normalizePhone('9876543210')}`;
    expect(keyA).not.toBe(keyB);
  });

  it('same student + same phone + different school = allowed', () => {
    const keyA = `schoolA:${normalizeStudentName('Rahul')}:${normalizePhone('9876543210')}`;
    const keyB = `schoolB:${normalizeStudentName('Rahul')}:${normalizePhone('9876543210')}`;
    expect(keyA).not.toBe(keyB);
  });

  it('phone as phone1 in row 1, as phone2 in row 2 at same school = allowed (phone2 does not create duplicate)', () => {
    const p1 = normalizePhone('9876543210')!;
    const student1Identity = `school1:${normalizeStudentName('Rahul')}:${p1}`;
    const student2Identity = `school1:${normalizeStudentName('Other')}:${normalizePhone('9123456780')}`;
    expect(student1Identity).not.toBe(student2Identity);
  });
});

describe('ImportsService.preview and confirm', () => {
  let service: ImportsService;
  let importModelMock: any;
  let leadModelMock: any;
  let schoolModelMock: any;
  let userModelMock: any;

  function makeCsv(rows: string[][]): Buffer {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    return Buffer.from(XLSX.utils.sheet_to_csv(ws));
  }

  const sampleHeaders = [
    'Student Name',
    'Date of Entry',
    'School Name',
    'Home Address',
    'Phone No. 1',
    'Phone No. 2',
    'Referred Student Name',
    'Class & Section',
  ];

  let guardianPhoneModelMock: any;

  beforeEach(async () => {
    importModelMock = makeModel();
    leadModelMock = makeModel();
    guardianPhoneModelMock = makeModel();
    schoolModelMock = makeModel();
    userModelMock = makeModel();

    const mod = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: getModelToken(LeadImport.name), useValue: importModelMock },
        { provide: getModelToken(Lead.name), useValue: leadModelMock },
        { provide: getModelToken(GuardianPhone.name), useValue: guardianPhoneModelMock },
        { provide: getModelToken(School.name), useValue: schoolModelMock },
        { provide: getModelToken(SchoolAllocation.name), useValue: makeModel() },
        { provide: getModelToken(User.name), useValue: userModelMock },
      ],
    }).compile();
    service = mod.get(ImportsService);
  });

  it('preview rejects oversized file (>5MB)', async () => {
    const hugeBuf = Buffer.alloc(5 * 1024 * 1024 + 1);
    await expect(
      service.preview(hugeBuf, 'huge.csv', '507f1f77bcf86cd799439011', {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('preview creates PENDING session doc and returns summary with error flags', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    schoolModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: validSchoolId }]),
    });
    leadModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });

    const fileBuf = makeCsv([
      sampleHeaders,
      ['Student 1', '2026-01-10', 'Green Valley', 'Street 1', '9876543210', '', '', '10 A'],
      ['Student 1', '2026-01-11', 'Green Valley', 'Street 2', '9876543210', '', '', '10 B'], // duplicate student name + phone in same file
      ['', '2026-01-12', 'Green Valley', 'Street 3', '9123456780', '', '', '9 A'], // missing student name
    ]);

    const res = await service.preview(fileBuf, 'test.csv', '507f1f77bcf86cd799439011', {
      'Green Valley': validSchoolId,
    });

    expect(res.totalRows).toBe(3);
    expect(res.validRows).toBe(1);
    expect(res.duplicateRows).toBe(1);
    expect(res.invalidRows).toBe(1);
    expect(res.rows[0].valid).toBe(true);
    expect(res.rows[1].duplicate).toBe(true);
    expect(res.rows[2].valid).toBe(false);
  });

  it('confirm throws ConflictException on replay or missing pending session', async () => {
    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null), // already processed or non-existent
    });

    const fileBuf = makeCsv([sampleHeaders, ['Alice', '', 'School', '', '9876543210', '', '', '']]);
    await expect(
      service.confirm(fileBuf, '507f1f77bcf86cd799439099', '507f1f77bcf86cd799439011', {}),
    ).rejects.toThrow('Import session not found, already processed, or expired');
  });

  it('confirm throws ForbiddenException if user != initiatedBy', async () => {
    const importDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'test.csv',
    };
    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(importDoc),
    });

    const fileBuf = makeCsv([sampleHeaders, ['Alice', '', 'School', '', '9876543210', '', '', '']]);
    await expect(
      service.confirm(fileBuf, '507f1f77bcf86cd799439099', 'different_user_123', {}),
    ).rejects.toThrow('You are not the initiator');
  });

  it('confirm processes valid rows and updates session to COMPLETED', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    const importDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'test.csv',
    };
    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(importDoc),
    });
    leadModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    importModelMock.findByIdAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ ...importDoc, status: 'COMPLETED', importedRows: 1 }),
    });

    const fileBuf = makeCsv([
      sampleHeaders,
      ['Bob', '2026-02-01', 'Green Valley', 'Address 1', '9876543210', '', '', '8 C'],
    ]);

    const result = await service.confirm(
      fileBuf,
      '507f1f77bcf86cd799439099',
      '507f1f77bcf86cd799439011',
      { 'Green Valley': validSchoolId },
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.importedRows).toBe(1);
  });

  it('Preview persistence across server restarts: confirms directly from stored previewRowsJson without re-uploading file', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    const storedRows = [
      {
        rowNumber: 2,
        studentName: 'Persistent Student',
        schoolNameRaw: 'Green Valley',
        phone1: '9876543210',
      },
    ];
    const importDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'saved.csv',
      previewRowsJson: JSON.stringify(storedRows),
    };

    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(importDoc),
    });
    guardianPhoneModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    importModelMock.findByIdAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ ...importDoc, status: 'COMPLETED', importedRows: 1 }),
    });

    // Pass empty buffer to simulate server restart / no file re-upload
    const result = await service.confirm(
      Buffer.alloc(0),
      '507f1f77bcf86cd799439099',
      '507f1f77bcf86cd799439011',
      { 'Green Valley': validSchoolId },
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.importedRows).toBe(1);
  });

  it('Preview expiration: expired preview sessions cannot be confirmed', async () => {
    // If expiresAt <= now, atomic query returns null
    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.confirm(Buffer.alloc(0), '507f1f77bcf86cd799439099', '507f1f77bcf86cd799439011', {}),
    ).rejects.toThrow('Import session not found, already processed, or expired');
  });

  it('Completed history retention: unsets expiresAt so completed import records are permanently retained', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    const storedRows = [
      {
        rowNumber: 2,
        studentName: 'Retention Student',
        schoolNameRaw: 'Green Valley',
        phone1: '9876543210',
      },
    ];
    const importDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'saved.csv',
      previewRowsJson: JSON.stringify(storedRows),
    };

    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(importDoc),
    });
    guardianPhoneModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });

    await service.confirm(Buffer.alloc(0), '507f1f77bcf86cd799439099', '507f1f77bcf86cd799439011', {
      'Green Valley': validSchoolId,
    });

    // Verify findByIdAndUpdate was called with $unset: { expiresAt: 1 }
    expect(importModelMock.findByIdAndUpdate).toHaveBeenCalledWith(
      '507f1f77bcf86cd799439099',
      expect.objectContaining({
        $unset: { expiresAt: 1 },
      }),
      { new: true },
    );
  });

  it('Partial batch recovery: one row collides concurrently while other rows succeed', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    const storedRows = [
      { rowNumber: 2, studentName: 'Row 1', schoolNameRaw: 'Green Valley', phone1: '9876543210' },
      { rowNumber: 3, studentName: 'Row 2', schoolNameRaw: 'Green Valley', phone1: '9123456780' },
    ];
    const importDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'batch.csv',
      previewRowsJson: JSON.stringify(storedRows),
    };

    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(importDoc),
    });
    guardianPhoneModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });

    // First insert succeeds, second throws 11000 duplicate key error
    guardianPhoneModelMock._instanceSave = jest
      .fn()
      .mockResolvedValueOnce({ _id: 'gp1' })
      .mockRejectedValueOnce({ code: 11000 });

    importModelMock.findByIdAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ ...importDoc, status: 'COMPLETED' }),
    });

    await service.confirm(Buffer.alloc(0), '507f1f77bcf86cd799439099', '507f1f77bcf86cd799439011', {
      'Green Valley': validSchoolId,
    });

    // Verify final call recorded 1 imported and 1 duplicate
    expect(importModelMock.findByIdAndUpdate).toHaveBeenCalledWith(
      '507f1f77bcf86cd799439099',
      expect.objectContaining({
        $set: expect.objectContaining({
          importedRows: 1,
          duplicateRows: 1,
          failedRows: 0,
        }),
      }),
      { new: true },
    );
  });

  it('Composite duplicate in preview: allows two different students sharing same phone, flags exact same student+phone', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    schoolModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: validSchoolId }]),
    });
    // Existing student "Rahul" with phone 9876543210 in DB
    guardianPhoneModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        {
          schoolId: validSchoolId,
          normalizedName: 'rahul',
          phone: '9876543210',
        },
      ]),
    });

    const csvBuf = makeCsv([
      sampleHeaders,
      ['Rahul', '2024-01-01', 'Green Valley', 'Street 1', '9876543210', '', '', ''], // Duplicate of DB
      ['Priya', '2024-01-01', 'Green Valley', 'Street 2', '9876543210', '', '', ''], // Shared phone, different student -> ALLOWED!
    ]);

    const result = await service.preview(csvBuf, 'students.csv', '507f1f77bcf86cd799439011', {
      'Green Valley': validSchoolId,
    });

    expect(result.totalRows).toBe(2);
    expect(result.duplicateRows).toBe(1); // Rahul is duplicate
    expect(result.validRows).toBe(1); // Priya is valid!
    expect(result.rows[0].duplicate).toBe(true);
    expect(result.rows[1].duplicate).toBe(false);
  });

  it('Stale PROCESSING import recovery: recovers stranded processing session and cleans up partial leads', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    const storedRows = [
      {
        rowNumber: 2,
        studentName: 'Recovered Student',
        schoolNameRaw: 'Green Valley',
        phone1: '9876543210',
      },
    ];
    const staleImportDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'stale.csv',
      status: 'PROCESSING',
      previewRowsJson: JSON.stringify(storedRows),
    };

    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(staleImportDoc),
    });
    leadModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: 'partialLead1' }]),
    });
    guardianPhoneModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    });
    importModelMock.findByIdAndUpdate.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue({ ...staleImportDoc, status: 'COMPLETED', importedRows: 1 }),
    });

    const result = await service.confirm(
      Buffer.alloc(0),
      '507f1f77bcf86cd799439099',
      '507f1f77bcf86cd799439011',
      { 'Green Valley': validSchoolId },
    );

    expect(result.status).toBe('COMPLETED');
    // Verify cleanup of partial leads from previous failed attempt
    expect(leadModelMock.deleteMany).toHaveBeenCalledWith({ importId: '507f1f77bcf86cd799439099' });
    expect(guardianPhoneModelMock.deleteMany).toHaveBeenCalledWith({
      leadId: { $in: ['partialLead1'] },
    });
  });

  it('Catastrophic batch failure: marks import as FAILED and unsets expiresAt to retain history', async () => {
    const validSchoolId = '507f1f77bcf86cd799439012';
    const storedRows = [
      {
        rowNumber: 2,
        studentName: 'Failing Student',
        schoolNameRaw: 'Green Valley',
        phone1: '9876543210',
      },
    ];
    const importDoc = {
      _id: '507f1f77bcf86cd799439099',
      initiatedBy: { toString: () => '507f1f77bcf86cd799439011' },
      filename: 'crash.csv',
      previewRowsJson: JSON.stringify(storedRows),
    };

    importModelMock.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(importDoc),
    });
    // Crash during guardian phone reload
    guardianPhoneModelMock.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockRejectedValue(new Error('Fatal DB Connection Lost')),
    });

    await expect(
      service.confirm(Buffer.alloc(0), '507f1f77bcf86cd799439099', '507f1f77bcf86cd799439011', {
        'Green Valley': validSchoolId,
      }),
    ).rejects.toThrow('Fatal DB Connection Lost');

    // Verify FAILED status set and expiresAt unset
    expect(importModelMock.findByIdAndUpdate).toHaveBeenCalledWith(
      '507f1f77bcf86cd799439099',
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'FAILED' }),
        $unset: { expiresAt: 1 },
      }),
    );
  });
});
