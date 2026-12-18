import { Test, TestingModule } from '@nestjs/testing';
import { FollowUpsController } from './follow-ups.controller';
import { FollowUpsService } from './follow-ups.service';
import { FollowUpStatus } from './schemas/follow-up.schema';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Role } from '../users/schemas/user.schema';

const EMP_ID = '507f1f77bcf86cd799439013';
const FOLLOW_UP_ID = '507f1f77bcf86cd799439015';

const EMPLOYEE_USER: any = {
  _id: { toString: () => EMP_ID },
  role: Role.EMPLOYEE,
  isActive: true,
};

const mockFollowUpsService = () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  update: jest.fn(),
});

describe('FollowUpsController', () => {
  let controller: FollowUpsController;
  let service: ReturnType<typeof mockFollowUpsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FollowUpsController],
      providers: [{ provide: FollowUpsService, useFactory: mockFollowUpsService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(FollowUpsController);
    service = module.get(FollowUpsService) as any;
  });

  describe('findAll', () => {
    it('parses queries and calls service.findAll with currentUser', async () => {
      service.findAll.mockResolvedValue({ data: [], total: 0 });
      await controller.findAll(
        EMPLOYEE_USER,
        FollowUpStatus.PENDING,
        '2026-10-01',
        '2026-10-31',
        undefined,
        undefined,
        '0',
        '20',
      );

      expect(service.findAll).toHaveBeenCalledWith(
        {
          status: FollowUpStatus.PENDING,
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          employeeId: undefined,
          leadId: undefined,
          skip: 0,
          limit: 20,
        },
        EMPLOYEE_USER,
      );
    });
  });

  describe('findOne', () => {
    it('fetches follow-up by id', async () => {
      const mockResult = { _id: FOLLOW_UP_ID, status: FollowUpStatus.PENDING };
      service.findById.mockResolvedValue(mockResult);

      const res = await controller.findOne(FOLLOW_UP_ID, EMPLOYEE_USER);
      expect(service.findById).toHaveBeenCalledWith(FOLLOW_UP_ID, EMPLOYEE_USER);
      expect(res).toBe(mockResult);
    });
  });

  describe('update', () => {
    it('updates follow-up status or schedule', async () => {
      const mockResult = { _id: FOLLOW_UP_ID, status: FollowUpStatus.COMPLETED };
      service.update.mockResolvedValue(mockResult);

      const res = await controller.update(
        FOLLOW_UP_ID,
        { status: FollowUpStatus.COMPLETED },
        EMPLOYEE_USER,
      );
      expect(service.update).toHaveBeenCalledWith(
        FOLLOW_UP_ID,
        { status: FollowUpStatus.COMPLETED },
        EMPLOYEE_USER,
      );
      expect(res.status).toBe(FollowUpStatus.COMPLETED);
    });
  });
});
