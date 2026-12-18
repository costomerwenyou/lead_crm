import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { CallsService } from './calls.service';
import { CallActivity, CallOutcome } from '../leads/schemas/call-activity.schema';
import { FollowUp, FollowUpStatus } from '../follow-ups/schemas/follow-up.schema';
import { User, Role } from '../users/schemas/user.schema';

const EMP_ID = '507f1f77bcf86cd799439013';
const OTHER_EMP_ID = '507f1f77bcf86cd799439014';
const ADMIN_ID = '507f1f77bcf86cd799439015';

const EMPLOYEE_USER: any = {
  _id: { toString: () => EMP_ID },
  role: Role.EMPLOYEE,
  isActive: true,
};

const ADMIN_USER: any = {
  _id: { toString: () => ADMIN_ID },
  role: Role.ADMIN,
  isActive: true,
};

describe('CallsService', () => {
  let service: CallsService;
  let mockCallModel: any;
  let mockFollowUpModel: any;
  let mockUserModel: any;

  beforeEach(async () => {
    mockCallModel = {
      aggregate: jest.fn(),
      countDocuments: jest.fn(),
    };
    mockFollowUpModel = {
      countDocuments: jest.fn(),
    };
    mockUserModel = {};

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CallsService,
        { provide: getModelToken(CallActivity.name), useValue: mockCallModel },
        { provide: getModelToken(FollowUp.name), useValue: mockFollowUpModel },
        { provide: getModelToken(User.name), useValue: mockUserModel },
      ],
    }).compile();

    service = module.get<CallsService>(CallsService);
  });

  describe('getStats', () => {
    it('employee sees only their own statistics (client employeeId is ignored)', async () => {
      mockCallModel.aggregate.mockResolvedValue([
        { _id: CallOutcome.INTERESTED, count: 3 },
        { _id: CallOutcome.NOT_INTERESTED, count: 2 },
        { _id: CallOutcome.NOT_RECEIVED, count: 1 },
      ]);
      mockCallModel.countDocuments
        .mockResolvedValueOnce(6) // today
        .mockResolvedValueOnce(15) // week
        .mockResolvedValueOnce(40); // month
      mockFollowUpModel.countDocuments
        .mockResolvedValueOnce(4) // pending
        .mockResolvedValueOnce(10); // completed

      // Employee tries to query OTHER_EMP_ID
      const res = await service.getStats('today', OTHER_EMP_ID, EMPLOYEE_USER);

      // Verify aggregate was called with EMP_ID, NOT OTHER_EMP_ID
      const matchArg = mockCallModel.aggregate.mock.calls[0][0][0].$match;
      expect(matchArg.employeeId.toString()).toBe(EMP_ID);

      expect(res.totalCalls).toBe(6);
      expect(res.interested).toBe(3);
      expect(res.notInterested).toBe(2);
      expect(res.notReceived).toBe(1);
      expect(res.pendingFollowUps).toBe(4);
      expect(res.completedFollowUps).toBe(10);
      expect(res.byPeriod).toEqual({ today: 6, week: 15, month: 40 });
      // Employee never receives employee breakdown array
      expect(res.employees).toBeUndefined();
    });

    it('admin sees team-wide statistics when no employee filter is passed', async () => {
      mockCallModel.aggregate
        .mockResolvedValueOnce([
          { _id: CallOutcome.INTERESTED, count: 10 },
          { _id: CallOutcome.NOT_INTERESTED, count: 5 },
          { _id: CallOutcome.NOT_RECEIVED, count: 5 },
        ])
        .mockResolvedValueOnce([
          {
            employeeId: EMP_ID,
            name: 'Emp One',
            email: 'one@crm.com',
            totalCalls: 20,
            interested: 10,
            notInterested: 5,
            notReceived: 5,
          },
        ]);
      mockCallModel.countDocuments.mockResolvedValue(20);
      mockFollowUpModel.countDocuments.mockResolvedValue(8);

      const res = await service.getStats('week', undefined, ADMIN_USER);

      // Verify aggregate match did NOT filter by employeeId
      const matchArg = mockCallModel.aggregate.mock.calls[0][0][0].$match;
      expect(matchArg.employeeId).toBeUndefined();

      expect(res.totalCalls).toBe(20);
      expect(res.employees).toBeDefined();
      expect(res.employees?.length).toBe(1);
    });

    it('admin can inspect an individual employee', async () => {
      mockCallModel.aggregate.mockResolvedValue([{ _id: CallOutcome.INTERESTED, count: 4 }]);
      mockCallModel.countDocuments.mockResolvedValue(4);
      mockFollowUpModel.countDocuments.mockResolvedValue(2);

      const res = await service.getStats('month', EMP_ID, ADMIN_USER);

      const matchArg = mockCallModel.aggregate.mock.calls[0][0][0].$match;
      expect(matchArg.employeeId.toString()).toBe(EMP_ID);
      expect(res.interested).toBe(4);
      expect(res.notInterested).toBe(0);
      expect(res.notReceived).toBe(0);
      // Specific employee filter -> no breakdown table
      expect(res.employees).toBeUndefined();
    });

    it('returns zeroes when period has no calls', async () => {
      mockCallModel.aggregate.mockResolvedValue([]);
      mockCallModel.countDocuments.mockResolvedValue(0);
      mockFollowUpModel.countDocuments.mockResolvedValue(0);

      const res = await service.getStats('today', undefined, EMPLOYEE_USER);

      expect(res.totalCalls).toBe(0);
      expect(res.interested).toBe(0);
      expect(res.notInterested).toBe(0);
      expect(res.notReceived).toBe(0);
      expect(res.pendingFollowUps).toBe(0);
      expect(res.completedFollowUps).toBe(0);
      expect(res.byPeriod).toEqual({ today: 0, week: 0, month: 0 });
    });
  });

  describe('getDailyStats', () => {
    it('employee can only view their own daily performance', async () => {
      mockCallModel.aggregate.mockResolvedValue([
        {
          date: '2026-10-11',
          employeeId: EMP_ID,
          employeeName: 'Emp One',
          totalCalls: 5,
          interested: 2,
          notInterested: 2,
          notReceived: 1,
        },
      ]);

      const res = await service.getDailyStats(7, OTHER_EMP_ID, EMPLOYEE_USER);

      const matchArg = mockCallModel.aggregate.mock.calls[0][0][0].$match;
      expect(matchArg.employeeId.toString()).toBe(EMP_ID);
      expect(res.length).toBe(1);
      expect(res[0].date).toBe('2026-10-11');
    });
  });
});
