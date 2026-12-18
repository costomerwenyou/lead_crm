import { Test, TestingModule } from '@nestjs/testing';
import { EmployeesController } from './employees.controller';
import { UsersService } from '../users/users.service';
import { ForbiddenException, ConflictException } from '@nestjs/common';
import { Role } from '../users/schemas/user.schema';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

describe('EmployeesController', () => {
  let controller: EmployeesController;
  let usersService: { create: jest.Mock; update: jest.Mock };

  beforeEach(async () => {
    usersService = {
      create: jest.fn(),
      update: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [EmployeesController],
      providers: [{ provide: UsersService, useValue: usersService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<EmployeesController>(EmployeesController);
  });

  describe('create', () => {
    it('should allow SUPER_ADMIN to create SUPER_ADMIN', async () => {
      usersService.create.mockResolvedValue({ id: '1' });
      await controller.create(
        { name: 'Admin2', email: 'a@a.com', password: 'pass', role: Role.SUPER_ADMIN },
        { role: Role.SUPER_ADMIN } as any,
      );
      expect(usersService.create).toHaveBeenCalled();
    });

    it('should reject ADMIN trying to create SUPER_ADMIN', async () => {
      await expect(
        controller.create(
          { name: 'Admin2', email: 'a@a.com', password: 'pass', role: Role.SUPER_ADMIN },
          { role: Role.ADMIN } as any,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update', () => {
    it('should reject self-privilege escalation', async () => {
      // Mock findById to return the current user
      const usersServiceFull = {
        ...usersService,
        findById: jest.fn().mockResolvedValue({ id: '1', role: Role.ADMIN }),
      };

      const module = await Test.createTestingModule({
        controllers: [EmployeesController],
        providers: [{ provide: UsersService, useValue: usersServiceFull }],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(RolesGuard)
        .useValue({ canActivate: () => true })
        .compile();

      const ctrl = module.get<EmployeesController>(EmployeesController);

      await expect(
        ctrl.update('1', { role: Role.SUPER_ADMIN }, { id: '1', role: Role.ADMIN } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject ADMIN modifying SUPER_ADMIN', async () => {
      const usersServiceFull = {
        ...usersService,
        findById: jest.fn().mockResolvedValue({ id: '2', role: Role.SUPER_ADMIN }),
      };

      const module = await Test.createTestingModule({
        controllers: [EmployeesController],
        providers: [{ provide: UsersService, useValue: usersServiceFull }],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(RolesGuard)
        .useValue({ canActivate: () => true })
        .compile();

      const ctrl = module.get<EmployeesController>(EmployeesController);

      await expect(
        ctrl.update('2', { name: 'Hack' }, { id: '1', role: Role.ADMIN } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
