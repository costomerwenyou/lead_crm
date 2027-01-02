import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Lead } from '../leads/schemas/lead.schema';
import { School } from '../schools/schemas/school.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { FollowUp } from '../follow-ups/schemas/follow-up.schema';
import { CreateHomeVisitDto } from './dto/create-home-visit.dto';
import { HomeVisit, HomeVisitStatus } from './schemas/home-visit.schema';
import { HomeVisitsService } from './home-visits.service';

const EMPLOYEE_ID = '507f1f77bcf86cd799439011';
const OTHER_EMPLOYEE_ID = '507f1f77bcf86cd799439012';
const ADMIN_ID = '507f1f77bcf86cd799439013';
const LEAD_ID = '507f1f77bcf86cd799439014';
const SCHOOL_ID = '507f1f77bcf86cd799439015';
const VISIT_ID = '507f1f77bcf86cd799439016';

const asUser = (id: string, role: Role): any => ({ _id: { toString: () => id }, role });
const EMPLOYEE = asUser(EMPLOYEE_ID, Role.EMPLOYEE);
const ADMIN = asUser(ADMIN_ID, Role.ADMIN);
const request = (extra = {}) =>
  ({
    leadId: LEAD_ID,
    employeeId: OTHER_EMPLOYEE_ID,
    scheduledAt: '2026-10-20T10:00:00.000Z',
    address: '12 Main Street',
    purpose: 'Admission discussion',
    ...extra,
  }) as CreateHomeVisitDto;

describe('HomeVisitsService', () => {
  let service: HomeVisitsService;
  let homeVisitModel: any;
  let leadModel: any;
  let schoolModel: any;
  let allocationModel: any;
  let userModel: any;
  let followUpModel: any;

  beforeEach(async () => {
    homeVisitModel = jest
      .fn()
      .mockImplementation((data) => ({ save: jest.fn().mockResolvedValue(data) }));
    leadModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: LEAD_ID,
          schoolId: SCHOOL_ID,
          isActive: true,
        }),
      }),
    };
    schoolModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: SCHOOL_ID, isActive: true }),
      }),
    };
    allocationModel = { exists: jest.fn().mockResolvedValue({ _id: 'allocation' }) };
    userModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: OTHER_EMPLOYEE_ID, role: Role.EMPLOYEE }),
      }),
    };
    followUpModel = jest.fn().mockImplementation((data) => ({
      save: jest.fn().mockResolvedValue(data),
    }));
    followUpModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const module = await Test.createTestingModule({
      providers: [
        HomeVisitsService,
        { provide: getModelToken(HomeVisit.name), useValue: homeVisitModel },
        { provide: getModelToken(Lead.name), useValue: leadModel },
        { provide: getModelToken(School.name), useValue: schoolModel },
        { provide: getModelToken(SchoolAllocation.name), useValue: allocationModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(FollowUp.name), useValue: followUpModel },
      ],
    }).compile();
    service = module.get(HomeVisitsService);
  });

  it('schedules an allocated lead for the authenticated employee', async () => {
    await service.create(request({ employeeId: undefined }), EMPLOYEE);
    const created = homeVisitModel.mock.calls[0][0];
    expect(created.employeeId.toString()).toBe(EMPLOYEE_ID);
    expect(created.leadId.toString()).toBe(LEAD_ID);
    expect(allocationModel.exists.mock.calls[0][0].employeeId.toString()).toBe(EMPLOYEE_ID);
    expect(allocationModel.exists.mock.calls[0][0]).toMatchObject({
      schoolId: SCHOOL_ID,
      isActive: true,
    });
  });

  it('rejects employee scheduling when the lead school is not actively allocated', async () => {
    allocationModel.exists.mockResolvedValue(null);
    await expect(service.create(request(), EMPLOYEE)).rejects.toThrow(ForbiddenException);
    expect(homeVisitModel).not.toHaveBeenCalled();
  });

  it('does not let an employee assign a visit to another employee', async () => {
    await expect(
      service.create(request({ employeeId: OTHER_EMPLOYEE_ID }), EMPLOYEE),
    ).rejects.toThrow(ForbiddenException);
  });

  it('lets an admin assign a visit to an active employee', async () => {
    await service.create(request(), ADMIN);
    expect(homeVisitModel.mock.calls[0][0].employeeId.toString()).toBe(OTHER_EMPLOYEE_ID);
    expect(userModel.findOne).toHaveBeenCalledWith({
      _id: OTHER_EMPLOYEE_ID,
      role: Role.EMPLOYEE,
      isActive: true,
    });
  });

  it('rejects inactive or nonexistent employees during admin scheduling', async () => {
    userModel.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.create(request(), ADMIN)).rejects.toThrow(BadRequestException);
  });

  it('rejects an invalid scheduled date', async () => {
    await expect(
      service.create(request({ employeeId: OTHER_EMPLOYEE_ID, scheduledAt: 'bad-date' }), ADMIN),
    ).rejects.toThrow(/Invalid scheduledAt/);
  });

  it('rejects a missing lead and a lead with an inactive school', async () => {
    leadModel.findById.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.create(request(), ADMIN)).rejects.toThrow(NotFoundException);
    schoolModel.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({ _id: SCHOOL_ID, isActive: false }),
    });
    await expect(service.create(request(), ADMIN)).rejects.toThrow(BadRequestException);
  });

  it('forces employee list queries to their own assigned visits', async () => {
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    homeVisitModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnValue(populated),
    });
    homeVisitModel.countDocuments = jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });
    await service.findAll({ employeeId: OTHER_EMPLOYEE_ID }, EMPLOYEE);
    const findQuery = homeVisitModel.find.mock.calls[0][0];
    expect(findQuery.employeeId).toBeUndefined();
    expect(findQuery.$or.some((c: any) => c.employeeId?.toString() === EMPLOYEE_ID)).toBe(true);
  });

  it('returns 404 when an employee requests another employee visit', async () => {
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    };
    homeVisitModel.findOne = jest.fn().mockReturnValue(populated);
    await expect(service.findById(VISIT_ID, EMPLOYEE)).rejects.toThrow(NotFoundException);
    const q = homeVisitModel.findOne.mock.calls[0][0];
    expect(q.$or.some((c: any) => c.employeeId?.toString() === EMPLOYEE_ID)).toBe(true);
  });

  it('returns 404 when an employee attempts to update another employee visit', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.update(VISIT_ID, { notes: 'Changed' }, EMPLOYEE)).rejects.toThrow(
      NotFoundException,
    );
    const q = homeVisitModel.findOne.mock.calls[0][0];
    expect(q.$or.some((c: any) => c.employeeId?.toString() === EMPLOYEE_ID)).toBe(true);
  });

  it('rejects updates from old employee on transferred visit with ForbiddenException', async () => {
    allocationModel.exists.mockResolvedValueOnce(null);
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: OTHER_EMPLOYEE_ID,
        previousEmployeeIds: [EMPLOYEE_ID],
        status: HomeVisitStatus.SCHEDULED,
      }),
    });
    await expect(service.update(VISIT_ID, { notes: 'Changed' }, EMPLOYEE)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows updates from co-assigned employee when sharing the same school', async () => {
    allocationModel.exists.mockResolvedValueOnce({ _id: 'active-alloc' });
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: OTHER_EMPLOYEE_ID,
        status: HomeVisitStatus.SCHEDULED,
      }),
    });
    const updated = { populate: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue({ _id: VISIT_ID, notes: 'Updated by teammate' }) };
    homeVisitModel.findByIdAndUpdate = jest.fn().mockReturnValue(updated);

    const res = await service.update(VISIT_ID, { notes: 'Updated by teammate' }, EMPLOYEE);
    expect(res).toMatchObject({ _id: VISIT_ID, notes: 'Updated by teammate' });
  });

  it('allows admins to filter team visits by employee and school', async () => {
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    homeVisitModel.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnValue(populated),
    });
    homeVisitModel.countDocuments = jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });
    leadModel.find = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([{ _id: LEAD_ID }]) }),
    });
    await service.findAll({ employeeId: OTHER_EMPLOYEE_ID, schoolId: SCHOOL_ID }, ADMIN);
    const query = homeVisitModel.find.mock.calls[0][0];
    expect(query.employeeId.toString()).toBe(OTHER_EMPLOYEE_ID);
    expect(query.leadId.$in).toEqual([LEAD_ID]);
  });

  it('rejects updates to completed visits and validates dates', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: HomeVisitStatus.COMPLETED }),
    });
    await expect(service.update(VISIT_ID, { notes: 'change' }, ADMIN)).rejects.toThrow(
      /cannot be modified/,
    );
    homeVisitModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: HomeVisitStatus.SCHEDULED }),
    });
    await expect(service.update(VISIT_ID, { scheduledAt: 'not-a-date' }, ADMIN)).rejects.toThrow(
      /Invalid scheduledAt/,
    );
  });

  it('reschedules an active visit without changing its status', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: HomeVisitStatus.SCHEDULED }),
    });
    const updated = { populate: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue({}) };
    homeVisitModel.findByIdAndUpdate = jest.fn().mockReturnValue(updated);
    await service.update(VISIT_ID, { scheduledAt: '2026-10-22T10:30:00.000Z' }, ADMIN);
    const changes = homeVisitModel.findByIdAndUpdate.mock.calls[0][1].$set;
    expect(changes.scheduledAt.toISOString()).toBe('2026-10-22T10:30:00.000Z');
    expect(changes.status).toBeUndefined();
  });

  it('records a completion timestamp and cancellation as terminal statuses', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: HomeVisitStatus.SCHEDULED }),
    });
    const updated = { populate: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue({}) };
    homeVisitModel.findByIdAndUpdate = jest.fn().mockReturnValue(updated);
    await service.update(VISIT_ID, { status: HomeVisitStatus.COMPLETED }, ADMIN);
    const changes = homeVisitModel.findByIdAndUpdate.mock.calls[0][1].$set;
    expect(changes.status).toBe(HomeVisitStatus.COMPLETED);
    expect(changes.completedAt).toBeInstanceOf(Date);
    homeVisitModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: HomeVisitStatus.SCHEDULED }),
    });
    await service.update(VISIT_ID, { status: HomeVisitStatus.CANCELLED }, ADMIN);
    expect(homeVisitModel.findByIdAndUpdate.mock.calls[1][1].$set.status).toBe(
      HomeVisitStatus.CANCELLED,
    );
  });

  it('validates filter date range ordering', async () => {
    await expect(
      service.findAll(
        { startDate: '2026-10-21T00:00:00Z', endDate: '2026-10-20T00:00:00Z' },
        ADMIN,
      ),
    ).rejects.toThrow(/startDate must be before/);
  });

  it('returns role-scoped summary counts', async () => {
    homeVisitModel.aggregate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue([{ _id: HomeVisitStatus.COMPLETED, count: 2 }]),
    });
    homeVisitModel.countDocuments = jest.fn().mockResolvedValue(3);
    const result = await service.summary(EMPLOYEE);
    expect(result).toMatchObject({ todayScheduled: 3, upcoming: 3, completed: 2 });
    expect(homeVisitModel.aggregate.mock.calls[0][0][0].$match.employeeId.toString()).toBe(
      EMPLOYEE_ID,
    );
  });

  it('creates an optional follow-up when home visit is completed with followUpDate', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: EMPLOYEE_ID,
        status: HomeVisitStatus.SCHEDULED,
      }),
    });
    const updated = { populate: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue({}) };
    homeVisitModel.findByIdAndUpdate = jest.fn().mockReturnValue(updated);

    await service.update(
      VISIT_ID,
      {
        status: HomeVisitStatus.COMPLETED,
        followUpDate: '2026-10-25T11:00:00.000Z',
        followUpNote: 'Check back on admission documents',
      },
      ADMIN,
    );

    expect(followUpModel).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: LEAD_ID,
        homeVisitId: expect.anything(),
        employeeId: EMPLOYEE_ID,
        scheduledAt: new Date('2026-10-25T11:00:00.000Z'),
        note: 'Check back on admission documents',
        status: 'PENDING',
      }),
    );
  });

  it('does NOT create a follow-up when home visit is completed without followUpDate', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: EMPLOYEE_ID,
        status: HomeVisitStatus.SCHEDULED,
      }),
    });
    const updated = { populate: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue({}) };
    homeVisitModel.findByIdAndUpdate = jest.fn().mockReturnValue(updated);

    await service.update(VISIT_ID, { status: HomeVisitStatus.COMPLETED }, ADMIN);

    expect(followUpModel).not.toHaveBeenCalled();
  });

  it('prevents duplicate follow-up when one already exists for the home visit', async () => {
    homeVisitModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: EMPLOYEE_ID,
        status: HomeVisitStatus.SCHEDULED,
      }),
    });
    followUpModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'existing-follow-up' }),
    });
    const updated = { populate: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue({}) };
    homeVisitModel.findByIdAndUpdate = jest.fn().mockReturnValue(updated);

    await service.update(
      VISIT_ID,
      { status: HomeVisitStatus.COMPLETED, followUpDate: '2026-10-25T11:00:00.000Z' },
      ADMIN,
    );

    expect(followUpModel).not.toHaveBeenCalled();
  });
});
