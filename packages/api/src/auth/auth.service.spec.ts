import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { Role } from '../users/schemas/user.schema';
import {
  PasswordResetRequest,
  PasswordResetStatus,
} from './schemas/password-reset-request.schema';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: {
    findByEmailForAuth: jest.Mock;
    findByIdentifierForAuth: jest.Mock;
    findById: jest.Mock;
    update: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };
  let resetRequestModel: any;

  beforeEach(async () => {
    usersService = {
      findByEmailForAuth: jest.fn(),
      findByIdentifierForAuth: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
    };
    jwtService = {
      signAsync: jest.fn(),
    };
    resetRequestModel = jest.fn().mockImplementation((data) => ({
      ...data,
      save: jest.fn().mockResolvedValue(data),
    }));
    Object.assign(resetRequestModel, {
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      findByIdAndUpdate: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      updateMany: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        { provide: getModelToken(PasswordResetRequest.name), useValue: resetRequestModel },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  it('should hash and compare passwords correctly', async () => {
    const rawPassword = 'securePassword123';
    const hash = await bcrypt.hash(rawPassword, 10);
    expect(await bcrypt.compare(rawPassword, hash)).toBe(true);
    expect(await bcrypt.compare('wrong', hash)).toBe(false);
  });

  it('should throw UnauthorizedException if user not found', async () => {
    usersService.findByIdentifierForAuth!.mockResolvedValue(null);
    await expect(
      authService.login({ email: 'test@test.com', password: 'password' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should throw UnauthorizedException if user is inactive', async () => {
    usersService.findByIdentifierForAuth!.mockResolvedValue({ isActive: false } as any);
    await expect(
      authService.login({ email: 'test@test.com', password: 'password' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should throw UnauthorizedException for incorrect password', async () => {
    const hash = await bcrypt.hash('correct', 10);
    usersService.findByIdentifierForAuth!.mockResolvedValue({
      isActive: true,
      passwordHash: hash,
    } as any);

    await expect(authService.login({ email: 'test@test.com', password: 'wrong' })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should return a token for valid credentials', async () => {
    const hash = await bcrypt.hash('correct', 10);
    usersService.findByIdentifierForAuth!.mockResolvedValue({
      _id: '123',
      email: 'test@test.com',
      name: 'Test',
      role: Role.ADMIN,
      isActive: true,
      passwordHash: hash,
    } as any);
    jwtService.signAsync!.mockResolvedValue('fake_jwt_token');

    const result = await authService.login({ email: 'test@test.com', password: 'correct' });

    expect(result.access_token).toBe('fake_jwt_token');
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: '123',
      employeeId: undefined,
      email: 'test@test.com',
      role: Role.ADMIN,
      name: 'Test',
    });
  });

  it('should sign in using Employee ID and <ID>@123 password', async () => {
    const hash = await bcrypt.hash('SJ@123', 10);
    usersService.findByIdentifierForAuth!.mockResolvedValue({
      _id: '456',
      employeeId: 'SJ',
      name: 'SUREKHA JAGADISH',
      role: Role.EMPLOYEE,
      isActive: true,
      passwordHash: hash,
    } as any);
    jwtService.signAsync!.mockResolvedValue('emp_jwt_token');

    const result = await authService.login({ identifier: ' sj ', password: 'SJ@123' });

    expect(usersService.findByIdentifierForAuth).toHaveBeenCalledWith('sj');
    expect(result.access_token).toBe('emp_jwt_token');
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: '456',
      employeeId: 'SJ',
      email: undefined,
      role: Role.EMPLOYEE,
      name: 'SUREKHA JAGADISH',
    });
  });

  describe('forgot & reset password', () => {
    const userId = new Types.ObjectId();

    it('returns generic message even when email or ID is unknown (prevents enumeration)', async () => {
      usersService.findByIdentifierForAuth.mockResolvedValue(null);
      const res = await authService.requestPasswordReset({ email: 'missing@test.com' });
      expect(res.message).toContain('If an active account matches this Employee ID or email');
      expect(resetRequestModel).not.toHaveBeenCalled();
    });

    it('creates a PENDING reset request for an active user', async () => {
      usersService.findByIdentifierForAuth.mockResolvedValue({
        _id: userId,
        employeeId: 'SJ',
        email: 'emp@test.com',
        isActive: true,
      });
      await authService.requestPasswordReset({ identifier: 'SJ', note: 'Forgot' });
      expect(resetRequestModel).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          employeeId: 'SJ',
          email: 'emp@test.com',
          note: 'Forgot',
          status: PasswordResetStatus.PENDING,
        }),
      );
    });

    it('issues a 6-digit reset code for an active user', async () => {
      usersService.findById.mockResolvedValue({
        _id: userId,
        email: 'emp@test.com',
        isActive: true,
      });
      const res = await authService.issueResetCode(userId.toString(), new Types.ObjectId().toString());
      expect(res.resetCode).toMatch(/^\d{6}$/);
      expect(res.expiresAt).toBeInstanceOf(Date);
    });

    it('rejects expired reset code', async () => {
      usersService.findByIdentifierForAuth.mockResolvedValue({
        _id: userId,
        email: 'emp@test.com',
        isActive: true,
      });
      const code = '123456';
      resetRequestModel.findOne.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          resetCodeHash: crypto.createHash('sha256').update(code).digest('hex'),
          codeExpiresAt: new Date(Date.now() - 1000),
          attempts: 0,
        }),
      });

      await expect(
        authService.resetPassword({ email: 'emp@test.com', code, newPassword: 'newpassword1' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('resets password with valid reset code and marks request COMPLETED', async () => {
      usersService.findByIdentifierForAuth.mockResolvedValue({
        _id: userId,
        employeeId: 'SJ',
        email: 'emp@test.com',
        isActive: true,
      });
      const code = '654321';
      const saveMock = jest.fn().mockResolvedValue({});
      const reqDoc = {
        _id: new Types.ObjectId(),
        resetCodeHash: crypto.createHash('sha256').update(code).digest('hex'),
        codeExpiresAt: new Date(Date.now() + 600000),
        attempts: 0,
        status: PasswordResetStatus.CODE_ISSUED,
        save: saveMock,
      };
      resetRequestModel.findOne.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(reqDoc),
      });

      const res = await authService.resetPassword({
        email: 'emp@test.com',
        code,
        newPassword: 'newStrongPassword',
      });

      expect(res.message).toContain('Password updated successfully');
      expect(usersService.update).toHaveBeenCalledWith(
        userId.toString(),
        expect.objectContaining({ passwordHash: expect.any(String) }),
      );
      expect(reqDoc.status).toBe(PasswordResetStatus.COMPLETED);
      expect(saveMock).toHaveBeenCalled();
    });
  });
});
