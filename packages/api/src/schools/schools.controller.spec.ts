import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { SchoolsController } from './schools.controller';
import { SchoolsService } from './schools.service';
import { UsersService } from '../users/users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../users/schemas/user.schema';

const ADMIN_USER = { _id: 'adminId', role: Role.ADMIN, isActive: true };
const SUPER_USER = { _id: 'superId', role: Role.SUPER_ADMIN, isActive: true };

const mockSchoolsService = () => ({
  create: jest.fn(),
  findAll: jest.fn(),
  findById: jest.fn(),
  getDetails: jest.fn(),
  update: jest.fn(),
  allocate: jest.fn(),
  allocateAll: jest.fn(),
  reassignEmployee: jest.fn(),
  removeAllocation: jest.fn(),
  getSchoolEmployees: jest.fn(),
  getEmployeeSchools: jest.fn(),
});

const mockUsersService = () => ({
  findById: jest.fn(),
  findAllActiveEmployees: jest.fn(),
});

async function buildModule() {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [SchoolsController],
    providers: [
      { provide: SchoolsService, useFactory: mockSchoolsService },
      { provide: UsersService, useFactory: mockUsersService },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(RolesGuard)
    .useValue({ canActivate: () => true })
    .compile();
  return module;
}

describe('SchoolsController', () => {
  let controller: SchoolsController;
  let schoolsService: ReturnType<typeof mockSchoolsService>;
  let usersService: ReturnType<typeof mockUsersService>;

  beforeEach(async () => {
    const module = await buildModule();
    controller = module.get(SchoolsController);
    schoolsService = module.get(SchoolsService) as any;
    usersService = module.get(UsersService) as any;
  });

  // ── School creation ──────────────────────────────────────────────────────────

  it('creates a school and returns it', async () => {
    const school = { _id: 's1', name: 'Test School', code: 'TST' };
    schoolsService.create.mockResolvedValue(school);
    const result = await controller.create({ name: 'Test School', code: 'TST' } as any);
    expect(result).toBe(school);
    expect(schoolsService.create).toHaveBeenCalledTimes(1);
  });

  it('propagates ConflictException for duplicate code', async () => {
    schoolsService.create.mockRejectedValue(new ConflictException('School code already exists'));
    await expect(controller.create({ name: 'X', code: 'DUP' } as any)).rejects.toThrow(
      ConflictException,
    );
  });

  // ── findAll / search / pagination ───────────────────────────────────────────

  it('returns paginated school list', async () => {
    schoolsService.findAll.mockResolvedValue({ data: [], total: 0 });
    const result = await controller.findAll(ADMIN_USER as any, '0', '10');
    expect(schoolsService.findAll).toHaveBeenCalledWith(0, 10, undefined);
    expect(result).toEqual({ data: [], total: 0 });
  });

  it('passes search string to service', async () => {
    schoolsService.findAll.mockResolvedValue({ data: [], total: 0 });
    await controller.findAll(ADMIN_USER as any, '0', '10', 'delhi');
    expect(schoolsService.findAll).toHaveBeenCalledWith(0, 10, 'delhi');
  });

  // ── findOne / invalid ID ─────────────────────────────────────────────────────

  it('throws BadRequestException for invalid school ID', () => {
    expect(() => controller.findOne('not-an-id')).toThrow(BadRequestException);
  });

  it('propagates NotFoundException for unknown school', async () => {
    schoolsService.findById.mockRejectedValue(new NotFoundException('School not found'));
    await expect(controller.findOne('507f1f77bcf86cd799439011')).rejects.toThrow(NotFoundException);
  });

  it('gets complete school details', async () => {
    const details = { _id: 's1', name: 'Test School', assignedEmployee: null, allocations: [] };
    schoolsService.getDetails.mockResolvedValue(details);
    const result = await controller.getDetails('507f1f77bcf86cd799439011');
    expect(result).toBe(details);
  });

  // ── update ───────────────────────────────────────────────────────────────────

  it('updates a school', async () => {
    const updated = { _id: 's1', name: 'Updated', isActive: false };
    schoolsService.update.mockResolvedValue(updated);
    const result = await controller.update('507f1f77bcf86cd799439011', { isActive: false } as any);
    expect(result).toBe(updated);
  });

  // ── Allocation ───────────────────────────────────────────────────────────────

  const validSchoolId = '507f1f77bcf86cd799439011';
  const validEmpId = '507f1f77bcf86cd799439012';

  it('allocates an active employee to an active school', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    usersService.findById.mockResolvedValue({ isActive: true });
    schoolsService.allocate.mockResolvedValue({ _id: 'alloc1' });

    const result = await controller.allocate(validSchoolId, validEmpId, ADMIN_USER as any);
    expect(schoolsService.allocate).toHaveBeenCalled();
    expect(result).toEqual({ _id: 'alloc1' });
  });

  it('rejects allocation to inactive school', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: false });
    usersService.findById.mockResolvedValue({ isActive: true });
    await expect(controller.allocate(validSchoolId, validEmpId, ADMIN_USER as any)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects allocation of inactive employee', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    usersService.findById.mockResolvedValue({ isActive: false });
    await expect(controller.allocate(validSchoolId, validEmpId, ADMIN_USER as any)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects allocation for missing employee', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    usersService.findById.mockResolvedValue(null);
    await expect(controller.allocate(validSchoolId, validEmpId, ADMIN_USER as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects invalid schoolId in allocate', async () => {
    await expect(controller.allocate('bad-id', validEmpId, ADMIN_USER as any)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('uses authenticated user ID as allocatedBy — client cannot spoof', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    usersService.findById.mockResolvedValue({ isActive: true });
    schoolsService.allocate.mockResolvedValue({});

    await controller.allocate(validSchoolId, validEmpId, SUPER_USER as any);
    // allocatedBy comes from currentUser._id, not from body
    expect(schoolsService.allocate).toHaveBeenCalledWith(validSchoolId, validEmpId, 'superId');
  });

  it('propagates ConflictException for duplicate allocation', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    usersService.findById.mockResolvedValue({ isActive: true });
    schoolsService.allocate.mockRejectedValue(new ConflictException('Already allocated'));
    await expect(controller.allocate(validSchoolId, validEmpId, ADMIN_USER as any)).rejects.toThrow(
      ConflictException,
    );
  });

  it('removes an allocation (soft-delete)', async () => {
    schoolsService.removeAllocation.mockResolvedValue(undefined);
    const result = await controller.removeAllocation(validSchoolId, validEmpId);
    expect(result).toEqual({ message: 'Allocation removed' });
    expect(schoolsService.removeAllocation).toHaveBeenCalledWith(validSchoolId, validEmpId);
  });

  it('throws BadRequestException for invalid ID in removeAllocation', async () => {
    await expect(controller.removeAllocation('bad', validEmpId)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('gets employees for a school', async () => {
    schoolsService.getSchoolEmployees.mockResolvedValue([{ _id: 'alloc1' }]);
    const result = await controller.getSchoolEmployees(validSchoolId);
    expect(result).toHaveLength(1);
  });

  it('allocates all active employees to a school', async () => {
    schoolsService.findById.mockResolvedValue({ isActive: true });
    usersService.findAllActiveEmployees.mockResolvedValue([{ _id: validEmpId }]);
    schoolsService.allocateAll.mockResolvedValue({
      assignedCount: 1,
      alreadyAssignedCount: 0,
      totalActiveOnSchool: 1,
    });

    const res = await controller.allocateAll(validSchoolId, ADMIN_USER as any);
    expect(schoolsService.allocateAll).toHaveBeenCalledWith(validSchoolId, [validEmpId], 'adminId');
    expect(res).toEqual({ assignedCount: 1, alreadyAssignedCount: 0, totalActiveOnSchool: 1 });
  });
});
