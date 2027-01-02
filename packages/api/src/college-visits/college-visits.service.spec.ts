import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Lead } from '../leads/schemas/lead.schema';
import { School } from '../schools/schemas/school.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { CollegeVisit, CollegeVisitStatus } from './schemas/college-visit.schema';
import { CollegeVisitsService } from './college-visits.service';

import { FollowUp } from '../follow-ups/schemas/follow-up.schema';

const EMP = '507f1f77bcf86cd799439011';
const ADMIN_ID = '507f1f77bcf86cd799439012';
const OTHER = '507f1f77bcf86cd799439013';
const LEAD_ID = '507f1f77bcf86cd799439014';
const SCHOOL_ID = '507f1f77bcf86cd799439015';
const VISIT_ID = '507f1f77bcf86cd799439016';
const user = (id: string, role: Role): any => ({ _id: { toString: () => id }, role });
const employee = user(EMP, Role.EMPLOYEE);
const admin = user(ADMIN_ID, Role.ADMIN);
const dto: any = {
  leadId: LEAD_ID,
  employeeId: OTHER,
  scheduledAt: '2026-11-01T10:00:00Z',
  collegeName: ' Example College ',
  collegeAddress: ' Main Road ',
  purpose: 'Admission',
};

describe('CollegeVisitsService', () => {
  let service: CollegeVisitsService;
  let visits: any;
  let leads: any;
  let schools: any;
  let allocations: any;
  let users: any;
  let followUps: any;
  beforeEach(async () => {
    visits = jest.fn().mockImplementation((data) => ({ save: jest.fn().mockResolvedValue(data) }));
    leads = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: LEAD_ID, schoolId: SCHOOL_ID }),
      }),
      find: jest.fn(),
    };
    schools = {
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: SCHOOL_ID }) }),
    };
    allocations = { exists: jest.fn().mockResolvedValue({ _id: 'allocation' }) };
    users = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: OTHER, role: Role.EMPLOYEE }),
      }),
    };
    followUps = jest
      .fn()
      .mockImplementation((data) => ({ save: jest.fn().mockResolvedValue(data) }));
    followUps.findOne = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    service = await Test.createTestingModule({
      providers: [
        CollegeVisitsService,
        { provide: getModelToken(CollegeVisit.name), useValue: visits },
        { provide: getModelToken(Lead.name), useValue: leads },
        { provide: getModelToken(School.name), useValue: schools },
        { provide: getModelToken(SchoolAllocation.name), useValue: allocations },
        { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(FollowUp.name), useValue: followUps },
      ],
    })
      .compile()
      .then((m) => m.get(CollegeVisitsService));
  });

  it('creates for an allocated employee and derives ownership from auth', async () => {
    await service.create({ ...dto, employeeId: undefined }, employee);
    expect(visits.mock.calls[0][0].employeeId.toString()).toBe(EMP);
    expect(visits.mock.calls[0][0].collegeName).toBe('Example College');
  });
  it('blocks unallocated employee and client ownership changes', async () => {
    allocations.exists.mockResolvedValue(null);
    await expect(service.create(dto, employee)).rejects.toThrow(ForbiddenException);
    allocations.exists.mockResolvedValue({});
    await expect(service.create(dto, employee)).rejects.toThrow(ForbiddenException);
  });
  it('validates leads, active schools, employee and dates', async () => {
    leads.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.create(dto, admin)).rejects.toThrow(NotFoundException);
    schools.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.create(dto, admin)).rejects.toThrow(BadRequestException);
    users.findOne.mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.create(dto, admin)).rejects.toThrow(BadRequestException);
    await expect(service.create({ ...dto, scheduledAt: 'bad' }, admin)).rejects.toThrow(
      BadRequestException,
    );
  });
  it('assigns active employees for managers', async () => {
    await service.create(dto, admin);
    expect(visits.mock.calls[0][0].employeeId.toString()).toBe(OTHER);
    expect(users.findOne).toHaveBeenCalledWith({ _id: OTHER, role: Role.EMPLOYEE, isActive: true });
  });
  it('scopes employee reads and hides other visits with 404', async () => {
    const result = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    };
    visits.findOne = jest.fn().mockReturnValue(result);
    await expect(service.findById(VISIT_ID, employee)).rejects.toThrow(NotFoundException);
    const q = visits.findOne.mock.calls[0][0];
    expect(q.$or.some((c: any) => c.employeeId?.toString() === EMP)).toBe(true);
  });
  it('rejects reversed date ranges and closed visit updates', async () => {
    await expect(
      service.findAll({ startDate: '2026-12-01', endDate: '2026-11-01' }, admin),
    ).rejects.toThrow(BadRequestException);
    visits.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: CollegeVisitStatus.CANCELLED }),
    });
    await expect(
      service.update(VISIT_ID, { status: CollegeVisitStatus.COMPLETED }, admin),
    ).rejects.toThrow(/cannot be modified/);
  });

  it('records completion time and never changes ownership on update', async () => {
    visits.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: CollegeVisitStatus.SCHEDULED }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    visits.findByIdAndUpdate = jest.fn().mockReturnValue(populated);
    await service.update(
      VISIT_ID,
      { status: CollegeVisitStatus.COMPLETED, employeeId: OTHER } as any,
      admin,
    );
    const update = visits.findByIdAndUpdate.mock.calls[0][1].$set;
    expect(update.status).toBe(CollegeVisitStatus.COMPLETED);
    expect(update.completedAt).toBeInstanceOf(Date);
    expect(update.employeeId).toBeUndefined();
  });

  it('filters organization visits by employee and school', async () => {
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    visits.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnValue(populated),
    });
    visits.countDocuments = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });
    leads.find = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([{ _id: LEAD_ID }]) }),
    });
    await service.findAll({ employeeId: OTHER, schoolId: SCHOOL_ID }, admin);
    expect(visits.find.mock.calls[0][0].employeeId.toString()).toBe(OTHER);
    expect(visits.find.mock.calls[0][0].leadId.$in).toEqual([LEAD_ID]);
  });

  it('scopes summary metrics to the authenticated employee', async () => {
    visits.aggregate = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) });
    visits.countDocuments = jest.fn().mockResolvedValue(2);
    await service.summary(employee);
    expect(visits.aggregate.mock.calls[0][0][0].$match.employeeId.toString()).toBe(EMP);
    expect(visits.countDocuments).toHaveBeenCalledTimes(3);
  });

  it('creates an optional follow-up when college visit is completed with followUpDate', async () => {
    visits.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: EMP,
        status: CollegeVisitStatus.SCHEDULED,
      }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    visits.findByIdAndUpdate = jest.fn().mockReturnValue(populated);

    await service.update(
      VISIT_ID,
      {
        status: CollegeVisitStatus.COMPLETED,
        followUpDate: '2026-11-05T14:00:00.000Z',
        followUpNote: 'Collect college feedback form',
      },
      admin,
    );

    expect(followUps).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: LEAD_ID,
        collegeVisitId: expect.anything(),
        employeeId: EMP,
        scheduledAt: new Date('2026-11-05T14:00:00.000Z'),
        note: 'Collect college feedback form',
        status: 'PENDING',
      }),
    );
  });

  it('does NOT create a follow-up when college visit is completed without followUpDate', async () => {
    visits.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: EMP,
        status: CollegeVisitStatus.SCHEDULED,
      }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    visits.findByIdAndUpdate = jest.fn().mockReturnValue(populated);

    await service.update(VISIT_ID, { status: CollegeVisitStatus.COMPLETED }, admin);

    expect(followUps).not.toHaveBeenCalled();
  });

  it('prevents duplicate follow-up when one already exists for the college visit', async () => {
    visits.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: VISIT_ID,
        leadId: LEAD_ID,
        employeeId: EMP,
        status: CollegeVisitStatus.SCHEDULED,
      }),
    });
    followUps.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'existing-follow-up' }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    visits.findByIdAndUpdate = jest.fn().mockReturnValue(populated);

    await service.update(
      VISIT_ID,
      { status: CollegeVisitStatus.COMPLETED, followUpDate: '2026-11-05T14:00:00.000Z' },
      admin,
    );

    expect(followUps).not.toHaveBeenCalled();
  });
});
