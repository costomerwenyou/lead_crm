import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from './jwt-auth.guard';
import { UsersService } from '../../users/users.service';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: { verifyAsync: jest.Mock };
  let configService: { get: jest.Mock };
  let usersService: { findById: jest.Mock };

  let mockExecutionContext: Partial<ExecutionContext>;
  let mockRequest: any;

  beforeEach(() => {
    jwtService = { verifyAsync: jest.fn() };
    configService = { get: jest.fn().mockReturnValue('secret') };
    usersService = { findById: jest.fn() };

    guard = new JwtAuthGuard(
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      usersService as unknown as UsersService,
    );

    mockRequest = { headers: {} };
    mockExecutionContext = {
      switchToHttp: () => ({ getRequest: () => mockRequest }) as any,
    };
  });

  it('should throw UnauthorizedException if token is missing', async () => {
    await expect(guard.canActivate(mockExecutionContext as ExecutionContext)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should throw UnauthorizedException if token is expired (TokenExpiredError)', async () => {
    mockRequest.headers.authorization = 'Bearer expired_token';
    const error = new Error('jwt expired');
    error.name = 'TokenExpiredError';
    jwtService.verifyAsync!.mockRejectedValue(error);

    await expect(guard.canActivate(mockExecutionContext as ExecutionContext)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should throw UnauthorizedException if token signature is invalid (JsonWebTokenError)', async () => {
    mockRequest.headers.authorization = 'Bearer tampered_token';
    const error = new Error('invalid signature');
    error.name = 'JsonWebTokenError';
    jwtService.verifyAsync!.mockRejectedValue(error);

    await expect(guard.canActivate(mockExecutionContext as ExecutionContext)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should throw UnauthorizedException if user does not exist', async () => {
    mockRequest.headers.authorization = 'Bearer valid_token';
    jwtService.verifyAsync!.mockResolvedValue({ sub: '123' });
    usersService.findById!.mockResolvedValue(null); // Deleted user

    await expect(guard.canActivate(mockExecutionContext as ExecutionContext)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should throw UnauthorizedException if user is inactive', async () => {
    mockRequest.headers.authorization = 'Bearer valid_token';
    jwtService.verifyAsync!.mockResolvedValue({ sub: '123' });
    usersService.findById!.mockResolvedValue({ isActive: false } as any); // Deactivated user

    await expect(guard.canActivate(mockExecutionContext as ExecutionContext)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should return true and attach fresh user to request if valid', async () => {
    mockRequest.headers.authorization = 'Bearer valid_token';
    jwtService.verifyAsync!.mockResolvedValue({ sub: '123', role: 'EMPLOYEE' });

    const freshUser = { _id: '123', isActive: true, role: 'ADMIN' };
    usersService.findById!.mockResolvedValue(freshUser as any);

    const result = await guard.canActivate(mockExecutionContext as ExecutionContext);

    expect(result).toBe(true);
    expect(mockRequest.user).toBe(freshUser); // Ensure it's the fresh DB user
    expect(mockRequest.user.role).toBe('ADMIN'); // Stale 'EMPLOYEE' from JWT is ignored
  });
});
