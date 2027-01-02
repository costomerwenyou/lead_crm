import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { FollowUpsService } from './follow-ups.service';
import { FollowUp, FollowUpStatus } from './schemas/follow-up.schema';
import { Role } from '../users/schemas/user.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';

const EMP_ID = '507f1f77bcf86cd799439013';
const OTHER_EMP_ID = '507f1f77bcf86cd799439014';
const ADMIN_ID = '507f1f77bcf86cd799439015';
const FOLLOW_UP_ID = '507f1f77bcf86cd799439016';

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

describe('FollowUpsService', () => {
  let service: FollowUpsService;
  let mockFollowUpModel: any;

  beforeEach(async () => {
    mockFollowUpModel = {
      find: jest.fn(),
      countDocuments: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FollowUpsService,
        { provide: getModelToken(FollowUp.name), useValue: mockFollowUpModel },
        { provide: getModelToken(Meeting.name), useValue: {} },
      ],
    }).compile();

    service = module.get<FollowUpsService>(FollowUpsService);
  });

  describe('findAll', () => {
    it('employee can only see their own follow-ups', async () => {
      const execMock = jest.fn().mockResolvedValue([]);
      const populateMock2 = jest.fn().mockReturnValue({ exec: execMock });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      const limitMock = jest.fn().mockReturnValue({ populate: populateMock1 });
      const skipMock = jest.fn().mockReturnValue({ limit: limitMock });
      const sortMock = jest.fn().mockReturnValue({ skip: skipMock });

      mockFollowUpModel.find.mockReturnValue({ sort: sortMock });
      mockFollowUpModel.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });

      await service.findAll({ employeeId: OTHER_EMP_ID }, EMPLOYEE_USER);

      const findQuery = mockFollowUpModel.find.mock.calls[0][0];
      // employeeId MUST NOT target OTHER_EMP_ID; scoped to EMP_ID + historical records
      expect(findQuery.employeeId).toBeUndefined();
      expect(findQuery.$or.some((c: any) => c.employeeId?.toString() === EMP_ID)).toBe(true);
    });

    it('admin can filter by employeeId', async () => {
      const execMock = jest.fn().mockResolvedValue([]);
      const populateMock2 = jest.fn().mockReturnValue({ exec: execMock });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      const limitMock = jest.fn().mockReturnValue({ populate: populateMock1 });
      const skipMock = jest.fn().mockReturnValue({ limit: limitMock });
      const sortMock = jest.fn().mockReturnValue({ skip: skipMock });

      mockFollowUpModel.find.mockReturnValue({ sort: sortMock });
      mockFollowUpModel.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });

      await service.findAll({ employeeId: OTHER_EMP_ID }, ADMIN_USER);

      const findQuery = mockFollowUpModel.find.mock.calls[0][0];
      expect(findQuery.employeeId.toString()).toBe(OTHER_EMP_ID);
    });

    it('can filter by homeVisitId and collegeVisitId', async () => {
      const execMock = jest.fn().mockResolvedValue([]);
      const populateMock2 = jest.fn().mockReturnValue({ exec: execMock });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      const limitMock = jest.fn().mockReturnValue({ populate: populateMock1 });
      const skipMock = jest.fn().mockReturnValue({ limit: limitMock });
      const sortMock = jest.fn().mockReturnValue({ skip: skipMock });

      mockFollowUpModel.find.mockReturnValue({ sort: sortMock });
      mockFollowUpModel.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });

      const homeVisitId = '507f1f77bcf86cd799439099';
      await service.findAll({ homeVisitId }, ADMIN_USER);
      expect(mockFollowUpModel.find.mock.calls[0][0].homeVisitId.toString()).toBe(homeVisitId);

      const collegeVisitId = '507f1f77bcf86cd799439098';
      await service.findAll({ collegeVisitId }, ADMIN_USER);
      expect(mockFollowUpModel.find.mock.calls[1][0].collegeVisitId.toString()).toBe(
        collegeVisitId,
      );
    });
  });

  describe('findById', () => {
    it('throws ForbiddenException when employee attempts to view another employee follow-up', async () => {
      const mockDoc = {
        _id: FOLLOW_UP_ID,
        employeeId: { _id: { toString: () => OTHER_EMP_ID } },
      };
      const populateMock2 = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(mockDoc) });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      mockFollowUpModel.findById.mockReturnValue({ populate: populateMock1 });

      await expect(service.findById(FOLLOW_UP_ID, EMPLOYEE_USER)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('allows owner employee to view their follow-up', async () => {
      const mockDoc = {
        _id: FOLLOW_UP_ID,
        employeeId: { _id: { toString: () => EMP_ID } },
      };
      const populateMock2 = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(mockDoc) });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      mockFollowUpModel.findById.mockReturnValue({ populate: populateMock1 });

      const res = await service.findById(FOLLOW_UP_ID, EMPLOYEE_USER);
      expect(res).toMatchObject({ _id: FOLLOW_UP_ID, readOnly: false });
    });

    it('allows previous employee to view transferred follow-up as read-only', async () => {
      const mockDoc = {
        _id: FOLLOW_UP_ID,
        employeeId: { _id: { toString: () => OTHER_EMP_ID } },
        previousEmployeeIds: [{ toString: () => EMP_ID }],
      };
      const populateMock2 = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(mockDoc) });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      mockFollowUpModel.findById.mockReturnValue({ populate: populateMock1 });

      const res = await service.findById(FOLLOW_UP_ID, EMPLOYEE_USER);
      expect(res).toMatchObject({ _id: FOLLOW_UP_ID, readOnly: true });
    });
  });

  describe('update', () => {
    it('throws ForbiddenException when employee attempts to update another employee follow-up', async () => {
      mockFollowUpModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: FOLLOW_UP_ID,
          employeeId: { toString: () => OTHER_EMP_ID },
        }),
      });

      await expect(
        service.update(FOLLOW_UP_ID, { status: FollowUpStatus.COMPLETED }, EMPLOYEE_USER),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows employee to complete their own follow-up', async () => {
      mockFollowUpModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: FOLLOW_UP_ID,
          employeeId: { toString: () => EMP_ID },
        }),
      });

      const updatedDoc = { _id: FOLLOW_UP_ID, status: FollowUpStatus.COMPLETED };
      const populateMock2 = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(updatedDoc) });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      mockFollowUpModel.findByIdAndUpdate.mockReturnValue({ populate: populateMock1 });

      const res = await service.update(
        FOLLOW_UP_ID,
        { status: FollowUpStatus.COMPLETED },
        EMPLOYEE_USER,
      );

      expect(res).toBe(updatedDoc);
      expect(mockFollowUpModel.findByIdAndUpdate).toHaveBeenCalledWith(
        FOLLOW_UP_ID,
        { $set: { status: FollowUpStatus.COMPLETED } },
        { new: true },
      );
    });

    it('allows rescheduling with updated scheduledAt', async () => {
      mockFollowUpModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: FOLLOW_UP_ID,
          employeeId: { toString: () => EMP_ID },
        }),
      });

      const newDate = '2026-10-20T14:00:00.000Z';
      const updatedDoc = { _id: FOLLOW_UP_ID, scheduledAt: new Date(newDate) };
      const populateMock2 = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(updatedDoc) });
      const populateMock1 = jest.fn().mockReturnValue({ populate: populateMock2 });
      mockFollowUpModel.findByIdAndUpdate.mockReturnValue({ populate: populateMock1 });

      const res = await service.update(
        FOLLOW_UP_ID,
        { scheduledAt: newDate, note: 'Rescheduled call' },
        EMPLOYEE_USER,
      );

      expect(res).toBe(updatedDoc);
    });
  });
});
