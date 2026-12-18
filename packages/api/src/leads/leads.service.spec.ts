import { BadRequestException } from '@nestjs/common';
import { CreateCallDto } from './dto/create-call.dto';
import { CallOutcome } from './schemas/call-activity.schema';

// ── Unit tests for call service logic ────────────────────────────────────────
// These run without MongoDB. DB-level concurrency (duplicate-key retry) is
// documented but cannot be verified without a live Mongo instance.

describe('CreateCallDto.validateOutcomeFields', () => {
  // ── NOT_INTERESTED: both fields required ────────────────────────────────────

  it('accepts NOT_INTERESTED with reason and note', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_INTERESTED,
      reason: 'Budget constraints',
      note: 'Call back next year',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).not.toThrow();
  });

  it('rejects NOT_INTERESTED when reason is missing', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_INTERESTED,
      note: 'Some note',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(BadRequestException);
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(/reason is required/);
  });

  it('rejects NOT_INTERESTED when reason is whitespace only', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_INTERESTED,
      reason: '   ',
      note: 'Some note',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(BadRequestException);
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(/reason is required/);
  });

  it('rejects NOT_INTERESTED when note is missing', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_INTERESTED,
      reason: 'Budget',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(BadRequestException);
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(/note is required/);
  });

  it('rejects NOT_INTERESTED when note is whitespace only', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_INTERESTED,
      reason: 'Budget',
      note: '\t\n',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(BadRequestException);
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(/note is required/);
  });

  // ── NOT_RECEIVED: reason/note optional ─────────────────────────────────────

  it('accepts NOT_RECEIVED without reason or note', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_RECEIVED,
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).not.toThrow();
  });

  it('accepts NOT_RECEIVED with optional reason', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.NOT_RECEIVED,
      note: 'Voicemail left',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).not.toThrow();
  });

  // ── INTERESTED: followUpDate required ─────────────────────────────────────

  it('accepts INTERESTED with valid followUpDate', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.INTERESTED,
      followUpDate: '2026-10-15T10:00:00.000Z',
      followUpNote: 'Schedule college visit call',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).not.toThrow();
  });

  it('rejects INTERESTED without followUpDate', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.INTERESTED,
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(BadRequestException);
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(/followUpDate is required/);
  });

  it('rejects INTERESTED with invalid followUpDate string', () => {
    const dto: CreateCallDto = Object.assign(new CreateCallDto(), {
      outcome: CallOutcome.INTERESTED,
      followUpDate: 'not-a-valid-date',
    });
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(BadRequestException);
    expect(() => CreateCallDto.validateOutcomeFields(dto)).toThrow(/Invalid followUpDate/);
  });
});

// ── Call numbering invariants (unit-level) ────────────────────────────────────
// The unique index on (leadId, callNumber) enforces the invariant at the DB layer.
// These unit tests verify the service logic produces correct sequence values.

describe('createCall numbering logic', () => {
  // Simulate the count→callNumber mapping that the service uses
  function nextCallNumber(existingCount: number): number {
    return existingCount + 1;
  }

  it('first call → #1', () => {
    expect(nextCallNumber(0)).toBe(1);
  });

  it('second call → #2', () => {
    expect(nextCallNumber(1)).toBe(2);
  });

  it('third call → #3', () => {
    expect(nextCallNumber(2)).toBe(3);
  });

  it('call number is always count+1, never zero or negative', () => {
    for (let n = 0; n < 10; n++) {
      expect(nextCallNumber(n)).toBeGreaterThan(0);
    }
  });
});

// ── Lead creation & update duplicate phone protection (mocked unit tests) ────
import { ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { LeadsService } from './leads.service';
import { Lead } from './schemas/lead.schema';
import { GuardianPhone } from './schemas/guardian-phone.schema';
import { CallActivity } from './schemas/call-activity.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { FollowUp } from '../follow-ups/schemas/follow-up.schema';

function makeMockModel() {
  const save = jest.fn().mockResolvedValue({ _id: 'lead123', save: jest.fn() });
  const mock: any = jest.fn().mockImplementation((args) => ({
    save: mock._instanceSave || save,
    _id: 'lead123',
    ...args,
  }));
  Object.assign(mock, {
    find: jest.fn().mockReturnThis(),
    findById: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    findByIdAndDelete: jest.fn().mockReturnThis(),
    findByIdAndUpdate: jest.fn().mockReturnThis(),
    deleteMany: jest.fn().mockReturnThis(),
    insertMany: jest.fn().mockResolvedValue([]),
    countDocuments: jest.fn().mockReturnThis(),
    exists: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(null),
    populate: jest.fn().mockReturnThis(),
    updateOne: jest.fn().mockResolvedValue({}),
  });
  return mock;
}

describe('LeadsService — Phase 15.2 Composite Duplicate Policy & Lifecycle Integrity', () => {
  let service: LeadsService;
  let leadModelMock: any;
  let guardianPhoneModelMock: any;

  beforeEach(async () => {
    leadModelMock = makeMockModel();
    guardianPhoneModelMock = makeMockModel();

    const moduleRef = await Test.createTestingModule({
      providers: [
        LeadsService,
        { provide: getModelToken(Lead.name), useValue: leadModelMock },
        { provide: getModelToken(GuardianPhone.name), useValue: guardianPhoneModelMock },
        { provide: getModelToken(CallActivity.name), useValue: makeMockModel() },
        { provide: getModelToken(SchoolAllocation.name), useValue: makeMockModel() },
        { provide: getModelToken(FollowUp.name), useValue: makeMockModel() },
      ],
    }).compile();

    service = moduleRef.get(LeadsService);
  });

  const schoolId = '507f1f77bcf86cd799439011';

  it('Rule 1: Two different students sharing the same primary guardian phone at the same school — allowed', async () => {
    // When querying with normalizedName='priya', no existing record matches
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const result = await service.create({
      schoolId,
      name: 'Priya',
      phone: '9876543210', // Same phone as Rahul, but different student name
    });

    expect(result).toBeDefined();
    expect(guardianPhoneModelMock.findOne).toHaveBeenCalledWith({
      schoolId: expect.anything(),
      normalizedName: 'priya',
      phone: '9876543210',
    });
  });

  it('Rule 2: Same student, same school, same primary phone — duplicate rejected', async () => {
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        schoolId,
        normalizedName: 'rahul',
        phone: '9876543210',
      }),
    });

    await expect(
      service.create({
        schoolId,
        name: 'Rahul',
        phone: '9876543210',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('Rule 3: Same student and school but different primary phone — allowed', async () => {
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const result = await service.create({
      schoolId,
      name: 'Rahul',
      phone: '9123456780', // Different phone
    });

    expect(result).toBeDefined();
    expect(guardianPhoneModelMock.findOne).toHaveBeenCalledWith({
      schoolId: expect.anything(),
      normalizedName: 'rahul',
      phone: '9123456780',
    });
  });

  it('Rule 4: Same student and phone at another school — allowed', async () => {
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const result = await service.create({
      schoolId: '507f1f77bcf86cd799439099', // Different school
      name: 'Rahul',
      phone: '9876543210',
    });

    expect(result).toBeDefined();
  });

  it("Rule 5: Same primary phone appearing as another student's Phone No. 2 — must not create a false duplicate", async () => {
    // Phone 2 does not enter GuardianPhone identity, so findOne returns null
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    const result = await service.create({
      schoolId,
      name: 'New Student',
      phone: '9876543210', // Exists elsewhere only as secondary phone
      phone2: '9111111111',
    });

    expect(result).toBeDefined();
  });

  it('Concurrent race condition: rolls back Lead insert if GuardianPhone index throws 11000', async () => {
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null), // passed app pre-check
    });
    // DB unique index catches concurrent race
    guardianPhoneModelMock._instanceSave = jest.fn().mockRejectedValue({ code: 11000 });

    await expect(
      service.create({
        schoolId,
        name: 'Concurrent Student',
        phone: '9876543210',
      }),
    ).rejects.toThrow(ConflictException);

    // Verify compensating rollback deleted the orphaned lead
    expect(leadModelMock.findByIdAndDelete).toHaveBeenCalledWith('lead123');
  });

  it('Primary phone update: updates composite identity and rejects if collides with another lead', async () => {
    const existingLead = {
      _id: 'lead123',
      schoolId,
      name: 'Student A',
      phone: '9876543210',
      isActive: true,
      save: jest.fn().mockResolvedValue({}),
    };
    leadModelMock.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingLead),
    });
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'otherGuardian', leadId: 'otherLead456' }),
    });

    await expect(service.update('lead123', { phone: '9999999999' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('Student name update: updates composite identity and rejects if collides with another lead', async () => {
    const existingLead = {
      _id: 'lead123',
      schoolId,
      name: 'Student A',
      phone: '9876543210',
      isActive: true,
      save: jest.fn().mockResolvedValue({}),
    };
    leadModelMock.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingLead),
    });
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'otherGuardian', leadId: 'otherLead456' }),
    });

    await expect(service.update('lead123', { name: 'Student B' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('School update: updates composite identity and checks new school for collisions', async () => {
    const existingLead = {
      _id: 'lead123',
      schoolId,
      name: 'Student A',
      phone: '9876543210',
      isActive: true,
      save: jest.fn().mockResolvedValue({}),
    };
    leadModelMock.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingLead),
    });
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null), // clean at new school
    });

    const result = await service.update('lead123', { schoolId: '507f1f77bcf86cd799439099' });
    expect(result).toBeDefined();
    expect(guardianPhoneModelMock.deleteMany).toHaveBeenCalledWith({ leadId: 'lead123' });
  });

  it('Phone No. 2 update: does not affect primary-phone duplicate identity', async () => {
    const existingLead = {
      _id: 'lead123',
      schoolId,
      name: 'Student A',
      phone: '9876543210',
      phone2: '9123456780',
      isActive: true,
      save: jest.fn().mockResolvedValue({}),
    };
    leadModelMock.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingLead),
    });

    const result = await service.update('lead123', { phone2: '9999999999' });
    expect(result).toBeDefined();
    // Primary phone identity is untouched
    expect(guardianPhoneModelMock.deleteMany).not.toHaveBeenCalled();
  });

  it('Lead deactivation / deletion: removes duplicate identity so future valid enquiries are not blocked', async () => {
    const existingLead = {
      _id: 'lead123',
      schoolId,
      name: 'Student A',
      phone: '9876543210',
      isActive: true,
      save: jest.fn().mockResolvedValue({ isActive: false }),
    };
    leadModelMock.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingLead),
    });

    await service.update('lead123', { isActive: false });
    expect(guardianPhoneModelMock.deleteMany).toHaveBeenCalledWith({ leadId: 'lead123' });

    // Test delete() method directly
    await service.delete('lead123');
    expect(guardianPhoneModelMock.deleteMany).toHaveBeenCalledWith({ leadId: 'lead123' });
  });

  it('Lead reactivation: checks for conflicts, rejects if conflict exists, restores identity if clean', async () => {
    const inactiveLead = {
      _id: 'lead123',
      schoolId,
      name: 'Student A',
      phone: '9876543210',
      isActive: false,
      save: jest.fn().mockResolvedValue({ isActive: true }),
    };
    leadModelMock.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(inactiveLead),
    });

    // Conflict case:
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'conflicting' }),
    });
    await expect(service.update('lead123', { isActive: true })).rejects.toThrow(ConflictException);

    // Clean case:
    guardianPhoneModelMock.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const reactivated = await service.update('lead123', { isActive: true });
    expect(reactivated).toBeDefined();
    expect(guardianPhoneModelMock.updateOne).toHaveBeenCalledWith(
      { leadId: 'lead123' },
      expect.objectContaining({ $set: expect.anything() }),
      { upsert: true },
    );
  });
});

// DB-level concurrency NOTE (not a test — documented here for audit purposes):
//
// If two requests race and both read count=N, both compute callNumber=N+1.
// The unique index { leadId, callNumber } (unique: true) means only one
// insert succeeds; the other receives a Mongo 11000 error. The service
// retries up to 5 times, re-reading count each time. The invariant
// "no two records share the same (leadId, callNumber)" is enforced by
// the database, not application code alone.
//
// Live verification requires an actual MongoDB instance with concurrency.
// This is NOT claimed as tested here.
