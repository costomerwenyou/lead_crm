import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { Role } from '../../users/schemas/user.schema';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  let mockExecutionContext: Partial<ExecutionContext>;
  let mockRequest: any;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);

    mockRequest = {};
    mockExecutionContext = {
      switchToHttp: () => ({ getRequest: () => mockRequest }) as any,
      getHandler: jest.fn(),
      getClass: jest.fn(),
    };
  });

  it('should return true if no roles are required', () => {
    reflector.getAllAndOverride!.mockReturnValue(undefined);
    expect(guard.canActivate(mockExecutionContext as ExecutionContext)).toBe(true);
  });

  it('should throw ForbiddenException if user is missing', () => {
    reflector.getAllAndOverride!.mockReturnValue([Role.ADMIN]);
    mockRequest.user = undefined; // No user attached by auth guard

    expect(() => guard.canActivate(mockExecutionContext as ExecutionContext)).toThrow(
      ForbiddenException,
    );
  });

  it('should throw ForbiddenException if user lacks required role', () => {
    reflector.getAllAndOverride!.mockReturnValue([Role.ADMIN, Role.SUPER_ADMIN]);
    mockRequest.user = { role: Role.EMPLOYEE }; // User is an employee

    expect(() => guard.canActivate(mockExecutionContext as ExecutionContext)).toThrow(
      ForbiddenException,
    );
  });

  it('should return true if user has required role', () => {
    reflector.getAllAndOverride!.mockReturnValue([Role.ADMIN, Role.SUPER_ADMIN]);
    mockRequest.user = { role: Role.ADMIN };

    expect(guard.canActivate(mockExecutionContext as ExecutionContext)).toBe(true);
  });
});
