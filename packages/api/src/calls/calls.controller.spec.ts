import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CallsController } from './calls.controller';
import { CallsService } from './calls.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Role } from '../users/schemas/user.schema';

const EMP_ID = '507f1f77bcf86cd799439013';
const ADMIN_ID = '507f1f77bcf86cd799439014';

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

const mockCallsService = () => ({
  getStats: jest.fn(),
  getDailyStats: jest.fn(),
  getInterestedCalls: jest.fn(),
});

describe('CallsController', () => {
  let controller: CallsController;
  let callsService: ReturnType<typeof mockCallsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CallsController],
      providers: [{ provide: CallsService, useFactory: mockCallsService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(CallsController);
    callsService = module.get(CallsService) as any;
  });

  describe('GET /api/calls/stats', () => {
    it('defaults to today period and forwards current user', async () => {
      callsService.getStats.mockResolvedValue({ totalCalls: 5 });
      const res = await controller.getStats(EMPLOYEE_USER);
      expect(callsService.getStats).toHaveBeenCalledWith('today', undefined, EMPLOYEE_USER);
      expect(res).toEqual({ totalCalls: 5 });
    });

    it('accepts week and month periods', async () => {
      callsService.getStats.mockResolvedValue({ totalCalls: 12 });
      await controller.getStats(ADMIN_USER, 'week');
      expect(callsService.getStats).toHaveBeenCalledWith('week', undefined, ADMIN_USER);

      await controller.getStats(ADMIN_USER, 'month', EMP_ID);
      expect(callsService.getStats).toHaveBeenCalledWith('month', EMP_ID, ADMIN_USER);
    });

    it('rejects invalid period', async () => {
      await expect(controller.getStats(EMPLOYEE_USER, 'yearly')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('GET /api/calls/stats/daily', () => {
    it('calls getDailyStats with default days', async () => {
      callsService.getDailyStats.mockResolvedValue([]);
      await controller.getDailyStats(ADMIN_USER);
      expect(callsService.getDailyStats).toHaveBeenCalledWith(14, undefined, ADMIN_USER);
    });

    it('accepts custom days parameter', async () => {
      callsService.getDailyStats.mockResolvedValue([]);
      await controller.getDailyStats(ADMIN_USER, '30', EMP_ID);
      expect(callsService.getDailyStats).toHaveBeenCalledWith(30, EMP_ID, ADMIN_USER);
    });
  });

  describe('GET /api/calls/interested', () => {
    it('defaults to month period and forwards current user', async () => {
      callsService.getInterestedCalls.mockResolvedValue({ data: [], total: 0 });
      const res = await controller.getInterestedCalls(EMPLOYEE_USER);
      expect(callsService.getInterestedCalls).toHaveBeenCalledWith('month', undefined, EMPLOYEE_USER);
      expect(res).toEqual({ data: [], total: 0 });
    });

    it('rejects invalid period', async () => {
      await expect(controller.getInterestedCalls(EMPLOYEE_USER, 'yearly')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
