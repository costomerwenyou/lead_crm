import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import { SchoolsService } from '../schools/schools.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../users/schemas/user.schema';
import { CallOutcome } from './schemas/call-activity.schema';

// ── Mock factories ────────────────────────────────────────────────────────────

const SCHOOL_ID = '507f1f77bcf86cd799439011';
const LEAD_ID = '507f1f77bcf86cd799439012';
const EMP_ID = '507f1f77bcf86cd799439013';
const ADMIN_ID = '507f1f77bcf86cd799439014';

const ADMIN_USER: any = { _id: { toString: () => ADMIN_ID }, role: Role.ADMIN, isActive: true };
const EMPLOYEE_USER: any = { _id: { toString: () => EMP_ID }, role: Role.EMPLOYEE, isActive: true };

const mockLead = {
  _id: LEAD_ID,
  schoolId: { toString: () => SCHOOL_ID, _id: SCHOOL_ID },
  name: 'Test Contact',
  isActive: true,
};

const mockLeadsService = () => ({
  create: jest.fn(),
  findAll: jest.fn(),
  findById: jest.fn(),
  update: jest.fn(),
  createCall: jest.fn(),
  getCallHistory: jest.fn(),
  getEmployeeSchoolIds: jest.fn(),
  getHistoricalLeadIds: jest.fn().mockResolvedValue([]),
  hasHistoricalAccessToLead: jest.fn().mockResolvedValue(false),
  assertEmployeeAccessToSchool: jest.fn(),
});

const mockSchoolsService = () => ({
  findById: jest.fn(),
});

async function buildModule() {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [LeadsController],
    providers: [
      { provide: LeadsService, useFactory: mockLeadsService },
      { provide: SchoolsService, useFactory: mockSchoolsService },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(RolesGuard)
    .useValue({ canActivate: () => true })
    .compile();
  return module;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('LeadsController', () => {
  let controller: LeadsController;
  let leadsService: ReturnType<typeof mockLeadsService>;
  let schoolsService: ReturnType<typeof mockSchoolsService>;

  beforeEach(async () => {
    const module = await buildModule();
    controller = module.get(LeadsController);
    leadsService = module.get(LeadsService) as any;
    schoolsService = module.get(SchoolsService) as any;
  });

  // ── Lead creation ────────────────────────────────────────────────────────────

  it('creates a lead for an active school', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    leadsService.create.mockResolvedValue(mockLead);
    const result = await controller.create({
      schoolId: SCHOOL_ID,
      name: 'Test Contact',
    } as any);
    expect(result).toBe(mockLead);
    expect(leadsService.create).toHaveBeenCalledTimes(1);
  });

  it('rejects creation for inactive school', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: false });
    await expect(controller.create({ schoolId: SCHOOL_ID, name: 'X' } as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects invalid schoolId on create', async () => {
    await expect(controller.create({ schoolId: 'bad-id', name: 'X' } as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  // ── Lead list ────────────────────────────────────────────────────────────────

  it('admin gets all leads', async () => {
    leadsService.findAll.mockResolvedValue({ data: [], total: 0 });
    await controller.findAll(ADMIN_USER, '0', '50');
    expect(leadsService.findAll).toHaveBeenCalledWith(0, 50, undefined, undefined, undefined);
  });

  it('employee gets only leads from allocated schools', async () => {
    leadsService.getEmployeeSchoolIds.mockResolvedValue([SCHOOL_ID]);
    leadsService.findAll.mockResolvedValue({ data: [], total: 0 });
    await controller.findAll(EMPLOYEE_USER, '0', '50');
    expect(leadsService.getEmployeeSchoolIds).toHaveBeenCalledWith(EMP_ID);
    expect(leadsService.findAll).toHaveBeenCalledWith(0, 50, undefined, undefined, [SCHOOL_ID]);
  });

  it('employee cannot bypass school filter by changing schoolId param', async () => {
    leadsService.getEmployeeSchoolIds.mockResolvedValue([]); // no allocations
    leadsService.findAll.mockResolvedValue({ data: [], total: 0 });
    await controller.findAll(EMPLOYEE_USER, '0', '50', SCHOOL_ID);
    // allowedSchoolIds is [] — service will see empty $in and return nothing
    expect(leadsService.findAll).toHaveBeenCalledWith(0, 50, SCHOOL_ID, undefined, []);
  });

  it('rejects invalid schoolId query param', async () => {
    await expect(controller.findAll(ADMIN_USER, '0', '50', 'not-an-id')).rejects.toThrow(
      BadRequestException,
    );
  });

  // ── Lead detail ──────────────────────────────────────────────────────────────

  it('admin can view any lead', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    const result = await controller.findOne(LEAD_ID, ADMIN_USER);
    expect(result).toBe(mockLead);
  });

  it('employee can view lead from allocated school', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.getEmployeeSchoolIds.mockResolvedValue([SCHOOL_ID]);
    const result = await controller.findOne(LEAD_ID, EMPLOYEE_USER);
    expect(result).toBe(mockLead);
  });

  it('employee cannot view lead from unallocated school (returns 404)', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.getEmployeeSchoolIds.mockResolvedValue([]); // different school
    await expect(controller.findOne(LEAD_ID, EMPLOYEE_USER)).rejects.toThrow(NotFoundException);
  });

  it('previous employee can view historical lead as readOnly when school is transferred', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.getEmployeeSchoolIds.mockResolvedValue([]);
    leadsService.hasHistoricalAccessToLead.mockResolvedValue(true);
    const result = await controller.findOne(LEAD_ID, EMPLOYEE_USER);
    expect(result).toMatchObject({ _id: LEAD_ID, readOnly: true });
  });

  it('employee can view lead when schoolId is a populated Mongoose object', async () => {
    const populatedLead = {
      _id: LEAD_ID,
      schoolId: { _id: SCHOOL_ID, name: 'North Valley School', code: 'DEMO' },
      name: 'Populated Contact',
      isActive: true,
    };
    leadsService.findById.mockResolvedValue(populatedLead);
    leadsService.getEmployeeSchoolIds.mockResolvedValue([SCHOOL_ID]);
    const result = await controller.findOne(LEAD_ID, EMPLOYEE_USER);
    expect(result).toBe(populatedLead);
  });

  it('rejects invalid lead ID', () => {
    expect(() => controller.findOne('bad-id', ADMIN_USER)).rejects.toThrow(BadRequestException);
  });

  // ── Lead update ──────────────────────────────────────────────────────────────

  it('updates a lead', async () => {
    leadsService.update.mockResolvedValue({ ...mockLead, name: 'Updated' });
    const result = await controller.update(LEAD_ID, { name: 'Updated' } as any);
    expect(result).toMatchObject({ name: 'Updated' });
  });

  it('activates / deactivates a lead via isActive flag', async () => {
    leadsService.update.mockResolvedValue({ ...mockLead, isActive: false });
    const result = await controller.update(LEAD_ID, { isActive: false } as any);
    expect(result.isActive).toBe(false);
  });

  // ── Call creation ────────────────────────────────────────────────────────────

  it('employee records a call to an allocated lead', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({ callNumber: 1, outcome: CallOutcome.INTERESTED });

    const result = await controller.createCall(
      LEAD_ID,
      { outcome: CallOutcome.INTERESTED },
      EMPLOYEE_USER,
    );
    expect(result.callNumber).toBe(1);
    // employeeId comes from currentUser, NOT from request body
    expect(leadsService.createCall).toHaveBeenCalledWith(LEAD_ID, EMP_ID, expect.any(Object));
  });

  it('employee records call when schoolId is a populated Mongoose object', async () => {
    const populatedLead = {
      _id: LEAD_ID,
      schoolId: { _id: SCHOOL_ID, name: 'North Valley School' },
      name: 'Populated Contact',
      isActive: true,
    };
    leadsService.findById.mockResolvedValue(populatedLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({ callNumber: 1, outcome: CallOutcome.NOT_RECEIVED });

    await controller.createCall(LEAD_ID, { outcome: CallOutcome.NOT_RECEIVED }, EMPLOYEE_USER);
    expect(leadsService.assertEmployeeAccessToSchool).toHaveBeenCalledWith(EMP_ID, SCHOOL_ID);
  });

  it('admin records a call without allocation check', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.createCall.mockResolvedValue({ callNumber: 1, outcome: CallOutcome.NOT_RECEIVED });
    await controller.createCall(LEAD_ID, { outcome: CallOutcome.NOT_RECEIVED }, ADMIN_USER);
    expect(leadsService.assertEmployeeAccessToSchool).not.toHaveBeenCalled();
  });

  it('rejects call for lead in unallocated school', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockRejectedValue(
      new ForbiddenException('No active allocation for this school'),
    );
    await expect(
      controller.createCall(LEAD_ID, { outcome: CallOutcome.NOT_RECEIVED }, EMPLOYEE_USER),
    ).rejects.toThrow(ForbiddenException);
  });

  it('records NOT_RECEIVED without discarding the call', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({ callNumber: 1, outcome: CallOutcome.NOT_RECEIVED });
    const result = await controller.createCall(
      LEAD_ID,
      { outcome: CallOutcome.NOT_RECEIVED },
      EMPLOYEE_USER,
    );
    expect(result.outcome).toBe(CallOutcome.NOT_RECEIVED);
  });

  it('records NOT_INTERESTED with reason and note', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({
      callNumber: 2,
      outcome: CallOutcome.NOT_INTERESTED,
      reason: 'Budget',
      note: 'Call back next year',
    });
    const result = await controller.createCall(
      LEAD_ID,
      { outcome: CallOutcome.NOT_INTERESTED, reason: 'Budget', note: 'Call back next year' },
      EMPLOYEE_USER,
    );
    expect(result.reason).toBe('Budget');
    expect(result.note).toBe('Call back next year');
  });

  it('records INTERESTED outcome', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({ callNumber: 1, outcome: CallOutcome.INTERESTED });
    const result = await controller.createCall(
      LEAD_ID,
      { outcome: CallOutcome.INTERESTED, followUpDate: '2026-10-15T10:00:00.000Z' },
      EMPLOYEE_USER,
    );
    expect(result.outcome).toBe(CallOutcome.INTERESTED);
  });

  it('rejects createCall with invalid lead ID', async () => {
    await expect(
      controller.createCall('bad-id', { outcome: CallOutcome.INTERESTED }, EMPLOYEE_USER),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects createCall if lead not found', async () => {
    leadsService.findById.mockRejectedValue(new NotFoundException('Lead not found'));
    await expect(
      controller.createCall(LEAD_ID, { outcome: CallOutcome.INTERESTED }, EMPLOYEE_USER),
    ).rejects.toThrow(NotFoundException);
  });

  // Client cannot spoof employeeId — tested indirectly:
  // createCall always passes currentUser._id, body has no employeeId field
  it('client cannot spoof employeeId — always uses authenticated user', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({ callNumber: 1, outcome: CallOutcome.INTERESTED });

    const differentUser: any = {
      _id: { toString: () => '999999999999999999999999' },
      role: Role.EMPLOYEE,
    };
    await controller.createCall(LEAD_ID, { outcome: CallOutcome.INTERESTED }, differentUser);
    // service called with the authenticated user's ID, not some arbitrary body value
    expect(leadsService.createCall).toHaveBeenCalledWith(
      LEAD_ID,
      '999999999999999999999999',
      expect.any(Object),
    );
  });

  // ── Call history ─────────────────────────────────────────────────────────────

  it('gets call history for authorized employee', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.getCallHistory.mockResolvedValue([{ callNumber: 1 }, { callNumber: 2 }]);
    const result = await controller.getCallHistory(LEAD_ID, EMPLOYEE_USER);
    expect(result).toHaveLength(2);
  });

  it('employee cannot view history of unallocated school lead', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockRejectedValue(
      new ForbiddenException('No active allocation for this school'),
    );
    await expect(controller.getCallHistory(LEAD_ID, EMPLOYEE_USER)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('multiple calls preserve history — history grows per call', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    const history = [
      { callNumber: 1, outcome: CallOutcome.NOT_RECEIVED },
      { callNumber: 2, outcome: CallOutcome.NOT_INTERESTED, reason: 'Budget' },
      { callNumber: 3, outcome: CallOutcome.INTERESTED },
    ];
    leadsService.getCallHistory.mockResolvedValue(history);
    const result = await controller.getCallHistory(LEAD_ID, EMPLOYEE_USER);
    expect(result).toHaveLength(3);
    expect(result[0].callNumber).toBe(1);
    expect(result[2].outcome).toBe(CallOutcome.INTERESTED);
  });

  it('rejects getCallHistory with invalid lead ID', async () => {
    await expect(controller.getCallHistory('bad-id', EMPLOYEE_USER)).rejects.toThrow(
      BadRequestException,
    );
  });

  // ── NOT_INTERESTED validation (controller passes dto through to service) ────

  it('NOT_INTERESTED with reason and note reaches service', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({
      callNumber: 1,
      outcome: CallOutcome.NOT_INTERESTED,
      reason: 'Budget',
      note: 'Try next year',
    });
    const result = await controller.createCall(
      LEAD_ID,
      { outcome: CallOutcome.NOT_INTERESTED, reason: 'Budget', note: 'Try next year' },
      EMPLOYEE_USER,
    );
    // Verify dto was forwarded intact
    expect(leadsService.createCall).toHaveBeenCalledWith(
      LEAD_ID,
      EMP_ID,
      expect.objectContaining({ reason: 'Budget', note: 'Try next year' }),
    );
    expect(result.reason).toBe('Budget');
    expect(result.note).toBe('Try next year');
  });

  it('INTERESTED with followUpDate reaches service intact', async () => {
    leadsService.findById.mockResolvedValue(mockLead);
    leadsService.assertEmployeeAccessToSchool.mockResolvedValue(undefined);
    leadsService.createCall.mockResolvedValue({
      callNumber: 1,
      outcome: CallOutcome.INTERESTED,
    });
    await controller.createCall(
      LEAD_ID,
      {
        outcome: CallOutcome.INTERESTED,
        followUpDate: '2026-10-15T10:00:00.000Z',
        followUpNote: 'Discuss fees',
      },
      EMPLOYEE_USER,
    );
    expect(leadsService.createCall).toHaveBeenCalledWith(
      LEAD_ID,
      EMP_ID,
      expect.objectContaining({
        outcome: CallOutcome.INTERESTED,
        followUpDate: '2026-10-15T10:00:00.000Z',
        followUpNote: 'Discuss fees',
      }),
    );
  });

  // ── Call immutability — no PATCH or DELETE on calls exists ─────────────────
  // This is structural: there is no route handler for PATCH /leads/:id/calls/:callId
  // or DELETE /leads/:id/calls/:callId in the controller. Verified by inspection.
  it('controller exposes only POST and GET for calls (no mutation routes)', () => {
    const handlerNames = Object.getOwnPropertyNames(LeadsController.prototype);
    // The only call-related handlers are createCall and getCallHistory
    expect(handlerNames).toContain('createCall');
    expect(handlerNames).toContain('getCallHistory');
    // No updateCall or deleteCall handler exists
    expect(handlerNames).not.toContain('updateCall');
    expect(handlerNames).not.toContain('deleteCall');
    expect(handlerNames).not.toContain('removeCall');
  });
});
