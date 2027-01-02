import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Lead } from '../leads/schemas/lead.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { FollowUp } from '../follow-ups/schemas/follow-up.schema';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { Meeting, MeetingStatus } from './schemas/meeting.schema';
import { MeetingsService } from './meetings.service';

const EMP = '507f1f77bcf86cd799439011';
const ADMIN = '507f1f77bcf86cd799439012';
const LEAD = '507f1f77bcf86cd799439013';
const SCHOOL = '507f1f77bcf86cd799439014';
const MEETING_ID = '507f1f77bcf86cd799439015';

describe('MeetingsService', () => {
  let service: MeetingsService;
  let meetingModel: any;
  let leadModel: any;
  let allocationModel: any;
  let userModel: any;
  let followUpModel: any;

  beforeEach(async () => {
    meetingModel = jest
      .fn()
      .mockImplementation((data) => ({ save: jest.fn().mockResolvedValue(data) }));
    leadModel = {
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: LEAD, schoolId: SCHOOL, isActive: true }),
      }),
    };
    allocationModel = { exists: jest.fn().mockResolvedValue({ _id: 'active' }) };
    userModel = {
      findOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue({ role: Role.EMPLOYEE }) }),
    };
    followUpModel = jest.fn().mockImplementation((data) => ({
      save: jest.fn().mockResolvedValue(data),
    }));
    followUpModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const module = await Test.createTestingModule({
      providers: [
        MeetingsService,
        { provide: getModelToken(Meeting.name), useValue: meetingModel },
        { provide: getModelToken(Lead.name), useValue: leadModel },
        { provide: getModelToken(SchoolAllocation.name), useValue: allocationModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(FollowUp.name), useValue: followUpModel },
      ],
    }).compile();
    service = module.get(MeetingsService);
  });

  const dto = (extra = {}) =>
    ({
      leadId: LEAD,
      scheduledAt: '2026-10-14T10:00:00.000Z',
      location: 'School office',
      meetingType: 'COLLEGE',
      ...extra,
    }) as CreateMeetingDto;
  const employee: any = { _id: { toString: () => EMP }, role: Role.EMPLOYEE };
  const admin: any = { _id: { toString: () => ADMIN }, role: Role.ADMIN };

  it('lets an admin assign a meeting to an active employee', async () => {
    const data = await service.create(dto({ employeeId: EMP }), admin);
    expect(data).toMatchObject({
      leadId: expect.anything(),
      employeeId: expect.anything(),
      createdBy: expect.anything(),
    });
  });

  it('derives the assigned employee from the authenticated employee', async () => {
    await service.create(dto(), employee);
    expect(meetingModel.mock.calls[0][0].employeeId.toString()).toBe(EMP);
    expect(meetingModel.mock.calls[0][0].createdBy.toString()).toBe(EMP);
  });

  it('rejects an employee attempting to assign another employee', async () => {
    await expect(service.create(dto({ employeeId: ADMIN }), employee)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects a lead outside the employee active school allocation', async () => {
    allocationModel.exists.mockResolvedValue(null);
    await expect(service.create(dto(), employee)).rejects.toThrow(ForbiddenException);
  });

  it('rejects an invalid lead identifier', async () => {
    await expect(service.create(dto({ leadId: 'invalid' }), admin)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('returns 404 when an employee requests another employee meeting', async () => {
    const query = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    };
    meetingModel.findOne = jest.fn().mockReturnValue(query);
    await expect(service.findById(LEAD, employee)).rejects.toThrow(NotFoundException);
    const q = meetingModel.findOne.mock.calls[0][0];
    expect(q.$or.some((c: any) => c.employeeId?.toString() === EMP)).toBe(true);
  });

  it('requires a new date before a postponed meeting can return to scheduled', async () => {
    meetingModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: MeetingStatus.POSTPONED }),
    });
    await expect(service.update(LEAD, { status: MeetingStatus.SCHEDULED }, admin)).rejects.toThrow(
      /new date and time are required/,
    );
  });

  it('does not allow completed meetings to be modified', async () => {
    meetingModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ status: MeetingStatus.COMPLETED }),
    });
    await expect(service.update(LEAD, { notes: 'Edited' }, admin)).rejects.toThrow(
      /closed and cannot be modified/,
    );
  });

  it('creates an optional follow-up when meeting is completed with followUpDate', async () => {
    meetingModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: MEETING_ID,
        leadId: LEAD,
        employeeId: EMP,
        status: MeetingStatus.SCHEDULED,
      }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    meetingModel.findByIdAndUpdate = jest.fn().mockReturnValue(populated);

    await service.update(
      MEETING_ID,
      {
        status: MeetingStatus.COMPLETED,
        followUpDate: '2026-10-20T14:00:00.000Z',
        followUpNote: 'Follow-up on principal meeting',
      },
      admin,
    );

    expect(followUpModel).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: LEAD,
        meetingId: expect.anything(),
        employeeId: EMP,
        scheduledAt: new Date('2026-10-20T14:00:00.000Z'),
        note: 'Follow-up on principal meeting',
        status: 'PENDING',
      }),
    );
  });

  it('does NOT create a follow-up when meeting is completed without followUpDate', async () => {
    meetingModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: MEETING_ID,
        leadId: LEAD,
        employeeId: EMP,
        status: MeetingStatus.SCHEDULED,
      }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    meetingModel.findByIdAndUpdate = jest.fn().mockReturnValue(populated);

    await service.update(MEETING_ID, { status: MeetingStatus.COMPLETED }, admin);

    expect(followUpModel).not.toHaveBeenCalled();
  });

  it('prevents duplicate follow-up when one already exists for the meeting', async () => {
    meetingModel.findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: MEETING_ID,
        leadId: LEAD,
        employeeId: EMP,
        status: MeetingStatus.SCHEDULED,
      }),
    });
    followUpModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: 'existing-follow-up' }),
    });
    const populated = {
      populate: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({}),
    };
    meetingModel.findByIdAndUpdate = jest.fn().mockReturnValue(populated);

    await service.update(
      MEETING_ID,
      { status: MeetingStatus.COMPLETED, followUpDate: '2026-10-20T14:00:00.000Z' },
      admin,
    );

    expect(followUpModel).not.toHaveBeenCalled();
  });
});
