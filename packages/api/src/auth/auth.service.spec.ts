import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { Role } from '../users/schemas/user.schema';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: { findByEmailForAuth: jest.Mock };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(async () => {
    usersService = {
      findByEmailForAuth: jest.fn(),
    };
    jwtService = {
      signAsync: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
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
    usersService.findByEmailForAuth!.mockResolvedValue(null);
    await expect(
      authService.login({ email: 'test@test.com', password: 'password' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should throw UnauthorizedException if user is inactive', async () => {
    usersService.findByEmailForAuth!.mockResolvedValue({ isActive: false } as any);
    await expect(
      authService.login({ email: 'test@test.com', password: 'password' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should throw UnauthorizedException for incorrect password', async () => {
    const hash = await bcrypt.hash('correct', 10);
    usersService.findByEmailForAuth!.mockResolvedValue({
      isActive: true,
      passwordHash: hash,
    } as any);

    await expect(authService.login({ email: 'test@test.com', password: 'wrong' })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should return a token for valid credentials', async () => {
    const hash = await bcrypt.hash('correct', 10);
    usersService.findByEmailForAuth!.mockResolvedValue({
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
      email: 'test@test.com',
      role: Role.ADMIN,
      name: 'Test',
    });
  });
});
