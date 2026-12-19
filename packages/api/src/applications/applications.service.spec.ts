/**
 * Phase 13 & 13.1 — ApplicationsService unit & integrity tests
 * ALL TESTS USE MOCKED MODELS — no live MongoDB connection required.
 * Live MongoDB tests: NOT TESTED (require Atlas connection, run manually against dev DB).
 */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Lead } from '../leads/schemas/lead.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { Application, ApplicationStatus, FeeStatus, PaymentMethod } from './schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondRequestStatus,
} from './schemas/second-application-request.schema';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { CreateSecondRequestDto } from './dto/create-second-request.dto';

const EMP = '507f1f77bcf86cd799439011';
const ADMIN = '507f1f77bcf86cd799439012';
const LEAD_ID = '507f1f77bcf86cd799439013';
const SCHOOL_ID = '507f1f77bcf86cd799439014';
const APP_ID = '507f1f77bcf86cd799439015';
const REQ_ID = '507f1f77bcf86cd799439016';
const EMP_B = '507f1f77bcf86cd799439017';

const employee: any = { _id: { toString: () => EMP }, role: Role.EMPLOYEE };
const employeeB: any = { _id: { toString: () => EMP_B }, role: Role.EMPLOYEE };
const admin: any = { _id: { toString: () => ADMIN }, role: Role.ADMIN };

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let appModel: any;
  let requestModel: any;
  let leadModel: any;
  let allocationModel: any;
  let userModel: any;

  beforeEach(async () => {
    appModel = jest.fn().mockImplementation((data: any) => ({
      ...data,
      _id: APP_ID,
      save: jest.fn().mockResolvedValue({ ...data, _id: APP_ID }),
    }));
    Object.assign(appModel, {
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      findById: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
      countDocuments: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
      aggregate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      findByIdAndUpdate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }),
    });

    requestModel = jest.fn().mockImplementation((data: any) => ({
      ...data,
      _id: REQ_ID,
      save: jest.fn().mockResolvedValue({ ...data, _id: REQ_ID }),
    }));
    Object.assign(requestModel, {
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      findById: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
      countDocuments: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
      findOneAndUpdate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      findByIdAndUpdate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    });

    leadModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: LEAD_ID, schoolId: SCHOOL_ID, isActive: true }),
      }),
    };
    allocationModel = {
      exists: jest.fn().mockResolvedValue({ _id: 'active' }),
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ employeeId: EMP, isActive: true }),
      }),
    };
    userModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: EMP, role: Role.EMPLOYEE, isActive: true }),
      }),
    };

    const module = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        { provide: getModelToken(Application.name), useValue: appModel },
        { provide: getModelToken(SecondApplicationRequest.name), useValue: requestModel },
        { provide: getModelToken(Lead.name), useValue: leadModel },
        { provide: getModelToken(SchoolAllocation.name), useValue: allocationModel },
        { provide: getModelToken(User.name), useValue: userModel },
      ],
    }).compile();
    service = module.get(ApplicationsService);
  });

  const createDto = (): CreateApplicationDto => ({ leadId: LEAD_ID, course: 'Science' });

  // ── Core application rules ────────────────────────────────────────────────

  it('creates an initial application for an employee with active allocation', async () => {
    const result = await service.create(createDto(), employee);
    expect(result).toMatchObject({ leadId: LEAD_ID, course: 'Science', isInitial: true });
  });

  it('rejects creation if lead not found', async () => {
    leadModel.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.create(createDto(), employee)).rejects.toThrow(NotFoundException);
  });

  it('rejects creation if employee has no allocation', async () => {
    allocationModel.exists.mockResolvedValue(null);
    await expect(service.create(createDto(), employee)).rejects.toThrow(ForbiddenException);
  });

  it('rejects second initial application for same lead', async () => {
    appModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: APP_ID }) });
    await expect(service.create(createDto(), employee)).rejects.toThrow(ConflictException);
  });

  it('catches duplicate key error (11000) as ConflictException', async () => {
    const saveErr: any = new Error('dup key');
    saveErr.code = 11000;
    appModel.mockImplementation(() => ({ save: jest.fn().mockRejectedValue(saveErr) }));
    await expect(service.create(createDto(), employee)).rejects.toThrow(ConflictException);
  });

  it('admin can create application without allocation check and auto-assigns active employee', async () => {
    const result = await service.create(createDto(), admin);
    expect(result).toMatchObject({ isInitial: true, employeeId: EMP });
  });

  it('admin can create application with explicit employeeId assignment', async () => {
    const result = await service.create({ ...createDto(), employeeId: EMP_B }, admin);
    expect(result).toMatchObject({ isInitial: true, employeeId: expect.anything() });
  });

  // ── Status transitions ────────────────────────────────────────────────────

  it('employee can submit a DRAFT application', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue({ _id: APP_ID, status: ApplicationStatus.DRAFT, employeeId: EMP }),
    });
    appModel.findByIdAndUpdate.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ status: ApplicationStatus.SUBMITTED }),
    });
    const result = await service.update(APP_ID, { status: ApplicationStatus.SUBMITTED }, employee);
    expect(result).toMatchObject({ status: ApplicationStatus.SUBMITTED });
  });

  it('employee cannot approve an application', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest
        .fn()
        .mockResolvedValue({ _id: APP_ID, status: ApplicationStatus.SUBMITTED, employeeId: EMP }),
    });
    await expect(
      service.update(APP_ID, { status: ApplicationStatus.APPROVED }, employee),
    ).rejects.toThrow(ForbiddenException);
  });

  it('admin can approve a UNDER_REVIEW application', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: APP_ID, status: ApplicationStatus.UNDER_REVIEW }),
    });
    appModel.findByIdAndUpdate.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ status: ApplicationStatus.APPROVED }),
    });
    const result = await service.update(APP_ID, { status: ApplicationStatus.APPROVED }, admin);
    expect(result).toMatchObject({ status: ApplicationStatus.APPROVED });
  });

  it('rejects invalid status transition', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: APP_ID, status: ApplicationStatus.DRAFT }),
    });
    await expect(
      service.update(APP_ID, { status: ApplicationStatus.APPROVED }, admin),
    ).rejects.toThrow(BadRequestException);
  });

  // ── Second application requests ───────────────────────────────────────────

  it('employee can submit a second-application request', async () => {
    appModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: APP_ID, leadId: { toString: () => LEAD_ID } }),
    });
    const dto: CreateSecondRequestDto = {
      leadId: LEAD_ID,
      existingApplicationId: APP_ID,
      requestedCourse: 'Commerce',
      reason: 'Student changed interest after counselling session',
    };
    const result = await service.submitSecondRequest(dto, employee);
    expect(result).toBeDefined();
  });

  it('admin cannot submit a second-application request', async () => {
    const dto: CreateSecondRequestDto = {
      leadId: LEAD_ID,
      existingApplicationId: APP_ID,
      requestedCourse: 'Commerce',
      reason: 'Should fail',
    };
    await expect(service.submitSecondRequest(dto, admin)).rejects.toThrow(ForbiddenException);
  });

  it('rejects second request if one already pending', async () => {
    appModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: APP_ID, leadId: { toString: () => LEAD_ID } }),
    });
    requestModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: REQ_ID }) });
    const dto: CreateSecondRequestDto = {
      leadId: LEAD_ID,
      existingApplicationId: APP_ID,
      requestedCourse: 'Arts',
      reason: 'Duplicate pending request test case',
    };
    await expect(service.submitSecondRequest(dto, employee)).rejects.toThrow(ConflictException);
  });

  it('admin can approve a pending second-application request', async () => {
    const pendingReq = {
      _id: REQ_ID,
      leadId: LEAD_ID,
      requestedBy: EMP,
      requestedCourse: 'Arts',
      status: SecondRequestStatus.APPROVED,
      resultingApplicationId: null,
    };
    requestModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(pendingReq),
    });
    requestModel.findById.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(pendingReq),
    });
    requestModel.findByIdAndUpdate.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    const result = await service.approveRequest(REQ_ID, {}, admin);
    expect(result).toBeDefined();
  });

  it('employee cannot approve a request', async () => {
    await expect(service.approveRequest(REQ_ID, {}, employee)).rejects.toThrow(ForbiddenException);
  });

  it('admin can reject a pending request', async () => {
    const pendingReq = { _id: REQ_ID, status: SecondRequestStatus.REJECTED };
    requestModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(pendingReq),
    });
    const result = await service.rejectRequest(REQ_ID, { decisionNote: 'Not eligible' }, admin);
    expect(result).toMatchObject({ status: SecondRequestStatus.REJECTED });
  });

  it('employee cannot reject a request', async () => {
    await expect(service.rejectRequest(REQ_ID, {}, employee)).rejects.toThrow(ForbiddenException);
  });

  it('approve is idempotent: does not create a second app if resultingApplicationId already set', async () => {
    const alreadyApproved = {
      _id: REQ_ID,
      leadId: LEAD_ID,
      requestedBy: EMP,
      status: SecondRequestStatus.APPROVED,
      resultingApplicationId: APP_ID,
    };
    requestModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(alreadyApproved),
    });
    const result = await service.approveRequest(REQ_ID, {}, admin);
    expect(appModel).not.toHaveBeenCalledWith(expect.objectContaining({ isInitial: false }));
    expect(result).toMatchObject({ resultingApplicationId: APP_ID });
  });

  // ── Section 13.1 Concurrency & Race Condition Verifications ──────────────

  it('concurrent approval: second attempt returns 404 when request is already APPROVED', async () => {
    // findOneAndUpdate with status: PENDING returns null because first request already changed status
    requestModel.findOneAndUpdate.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.approveRequest(REQ_ID, {}, admin)).rejects.toThrow(NotFoundException);
  });

  it('re-approval after rejection returns 404', async () => {
    // Request is REJECTED, so findOneAndUpdate({ status: PENDING }) fails
    requestModel.findOneAndUpdate.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.approveRequest(REQ_ID, {}, admin)).rejects.toThrow(NotFoundException);
  });

  it('rejection after approval returns 404', async () => {
    // Request is APPROVED, so findOneAndUpdate({ status: PENDING }) fails
    requestModel.findOneAndUpdate.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.rejectRequest(REQ_ID, {}, admin)).rejects.toThrow(NotFoundException);
  });

  // ── Access Control & Cross-Role Isolation ─────────────────────────────────

  it("employee cannot see another employee's application", async () => {
    appModel.findOne.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.findById(APP_ID, employee)).rejects.toThrow(NotFoundException);
  });

  it("employee cannot see another employee's second request", async () => {
    requestModel.findOne.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.getRequestById(REQ_ID, employeeB)).rejects.toThrow(NotFoundException);
  });

  it('assigned employee can view their assigned application created by admin', async () => {
    const adminCreatedApp = {
      _id: APP_ID,
      leadId: LEAD_ID,
      employeeId: EMP,
      isInitial: true,
      createdBy: ADMIN,
    };
    appModel.findOne.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(adminCreatedApp),
    });
    const result = await service.findById(APP_ID, employee);
    expect(result).toMatchObject({ employeeId: EMP, createdBy: ADMIN });
  });

  it('assigned employee can view their approved second request and resulting application', async () => {
    const approvedReq = {
      _id: REQ_ID,
      leadId: LEAD_ID,
      requestedBy: EMP,
      status: SecondRequestStatus.APPROVED,
      resultingApplicationId: APP_ID,
      reviewedBy: ADMIN,
    };
    requestModel.findOne.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(approvedReq),
    });
    const result = await service.getRequestById(REQ_ID, employee);
    expect(result).toMatchObject({ requestedBy: EMP, status: SecondRequestStatus.APPROVED });
  });

  it('admin can view organization-wide applications and requests', async () => {
    appModel.find.mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([{ _id: APP_ID }]),
    });
    appModel.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(1) });
    const res = await service.findAll(admin);
    expect(res.total).toBe(1);
    expect(appModel.find).toHaveBeenCalledWith({});
  });

  // ── Fee & admission tracking ─────────────────────────────────────────────

  it('employee cannot directly modify totalFee via update', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: APP_ID, status: ApplicationStatus.DRAFT, employeeId: EMP }),
    });
    await expect(service.update(APP_ID, { totalFee: 50000 }, employee)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('admin can set totalFee and recompute feeStatus', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: APP_ID,
        status: ApplicationStatus.APPROVED,
        paidAmount: 20000,
        feeStatus: FeeStatus.UNPAID,
      }),
    });
    appModel.findByIdAndUpdate.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ totalFee: 50000, paidAmount: 20000, feeStatus: FeeStatus.PARTIAL }),
    });
    const res = await service.update(APP_ID, { totalFee: 50000 }, admin);
    expect(appModel.findByIdAndUpdate).toHaveBeenCalledWith(
      APP_ID,
      { $set: { totalFee: 50000, feeStatus: FeeStatus.PARTIAL } },
      expect.any(Object),
    );
    expect(res).toMatchObject({ feeStatus: FeeStatus.PARTIAL });
  });

  it('recordPayment increments paidAmount and marks PAID when balance cleared', async () => {
    appModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: APP_ID,
        totalFee: 50000,
        paidAmount: 20000,
        feeStatus: FeeStatus.PARTIAL,
      }),
    });
    appModel.findByIdAndUpdate.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ paidAmount: 50000, feeStatus: FeeStatus.PAID }),
    });
    const res = await service.recordPayment(
      APP_ID,
      { amount: 30000, method: PaymentMethod.UPI, reference: 'UTR123' },
      admin,
    );
    expect(appModel.findByIdAndUpdate).toHaveBeenCalledWith(
      APP_ID,
      expect.objectContaining({
        $set: { paidAmount: 50000, feeStatus: FeeStatus.PAID },
      }),
      expect.any(Object),
    );
    expect(res).toMatchObject({ paidAmount: 50000, feeStatus: FeeStatus.PAID });
  });
});
