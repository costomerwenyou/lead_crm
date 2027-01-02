import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { UsersService } from '../users/users.service';
import { Role, User } from '../users/schemas/user.schema';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import {
  PasswordResetRequest,
  PasswordResetStatus,
} from './schemas/password-reset-request.schema';

function hashResetCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    @Optional()
    @InjectModel(PasswordResetRequest.name)
    private resetRequestModel?: Model<PasswordResetRequest>,
  ) {}

  private async findUserForAuth(identifier: string) {
    const trimmed = identifier.trim();
    if (!trimmed) return null;
    if (typeof (this.usersService as unknown as { findByIdentifierForAuth?: (id: string) => Promise<any> }).findByIdentifierForAuth === 'function') {
      return (this.usersService as unknown as { findByIdentifierForAuth: (id: string) => Promise<any> }).findByIdentifierForAuth(trimmed);
    }
    return this.usersService.findByEmailForAuth(trimmed.toLowerCase());
  }

  async login(loginDto: LoginDto) {
    // 1. Find user by Employee ID or Email (with password hash selected)
    const rawIdentifier = (loginDto.identifier ?? loginDto.employeeId ?? loginDto.email ?? '').trim();
    if (!rawIdentifier) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const user = await this.findUserForAuth(rawIdentifier);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // 2. Validate password
    const isPasswordValid = await bcrypt.compare(loginDto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // 3. Generate JWT payload
    const payload = {
      sub: user._id,
      employeeId: user.employeeId,
      email: user.email,
      role: user.role,
      name: user.name,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
    };
  }

  async requestPasswordReset(dto: ForgotPasswordDto) {
    const rawIdentifier = (dto.identifier ?? dto.email ?? '').trim();
    const user = rawIdentifier ? await this.findUserForAuth(rawIdentifier) : null;

    if (user && user.isActive && this.resetRequestModel) {
      const existing = await this.resetRequestModel
        .findOne({
          userId: user._id,
          status: { $in: [PasswordResetStatus.PENDING, PasswordResetStatus.CODE_ISSUED] },
        })
        .exec();

      if (existing) {
        existing.note = dto.note?.trim() || existing.note;
        existing.status = PasswordResetStatus.PENDING;
        existing.resetCodeHash = undefined;
        existing.codeExpiresAt = undefined;
        existing.attempts = 0;
        await existing.save();
      } else {
        await new this.resetRequestModel({
          userId: user._id,
          employeeId: user.employeeId,
          email: user.email,
          note: dto.note?.trim() || undefined,
          status: PasswordResetStatus.PENDING,
          attempts: 0,
        }).save();
      }
    }

    // Generic response prevents account enumeration
    return {
      message:
        'If an active account matches this Employee ID or email, a password reset request has been sent to your administrator.',
    };
  }

  async listResetRequests(currentUser: User) {
    if (!this.resetRequestModel) return [];
    const requests = await this.resetRequestModel
      .find({
        status: { $in: [PasswordResetStatus.PENDING, PasswordResetStatus.CODE_ISSUED] },
      })
      .populate('userId', 'name employeeId email role isActive')
      .populate('issuedBy', 'name employeeId email')
      .sort({ updatedAt: -1 })
      .limit(50)
      .exec();

    return requests.filter((req: any) => {
      if (!req.userId) return false;
      if (req.userId.role === Role.SUPER_ADMIN && currentUser.role !== Role.SUPER_ADMIN) {
        return false;
      }
      return true;
    });
  }

  async issueResetCode(targetUserId: string, issuedById: string) {
    if (!this.resetRequestModel) {
      throw new BadRequestException('Password reset store is not configured');
    }
    const targetUser = await this.usersService.findById(targetUserId);
    if (!targetUser) throw new NotFoundException('Employee not found');
    if (!targetUser.isActive) {
      throw new BadRequestException('Cannot reset password for an inactive user');
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const resetCodeHash = hashResetCode(code);
    const codeExpiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

    const existing = await this.resetRequestModel
      .findOne({
        userId: targetUser._id,
        status: { $in: [PasswordResetStatus.PENDING, PasswordResetStatus.CODE_ISSUED] },
      })
      .exec();

    if (existing) {
      existing.status = PasswordResetStatus.CODE_ISSUED;
      existing.resetCodeHash = resetCodeHash;
      existing.codeExpiresAt = codeExpiresAt;
      existing.attempts = 0;
      existing.issuedBy = new Types.ObjectId(issuedById);
      await existing.save();
    } else {
      await new this.resetRequestModel({
        userId: targetUser._id,
        employeeId: targetUser.employeeId,
        email: targetUser.email,
        status: PasswordResetStatus.CODE_ISSUED,
        resetCodeHash,
        codeExpiresAt,
        attempts: 0,
        issuedBy: new Types.ObjectId(issuedById),
      }).save();
    }

    return {
      resetCode: code,
      expiresAt: codeExpiresAt,
      employeeId: targetUser.employeeId,
      email: targetUser.email,
    };
  }

  async setTemporaryPassword(targetUserId: string, newPassword: string) {
    const targetUser = await this.usersService.findById(targetUserId);
    if (!targetUser) throw new NotFoundException('Employee not found');
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.usersService.update(targetUserId, { passwordHash } as any);

    if (this.resetRequestModel) {
      await this.resetRequestModel
        .updateMany(
          {
            userId: targetUser._id,
            status: { $in: [PasswordResetStatus.PENDING, PasswordResetStatus.CODE_ISSUED] },
          },
          {
            $set: { status: PasswordResetStatus.COMPLETED, completedAt: new Date() },
            $unset: { resetCodeHash: 1 },
          },
        )
        .exec();
    }

    return { message: 'Password updated successfully.' };
  }

  async dismissResetRequest(requestId: string, currentUser: User) {
    if (!this.resetRequestModel || !Types.ObjectId.isValid(requestId)) {
      throw new BadRequestException('Invalid reset request ID');
    }
    const req = await this.resetRequestModel
      .findById(requestId)
      .populate('userId', 'role')
      .exec();
    if (!req) throw new NotFoundException('Reset request not found');
    if (
      (req.userId as any)?.role === Role.SUPER_ADMIN &&
      currentUser.role !== Role.SUPER_ADMIN
    ) {
      throw new ForbiddenException('You do not have permission to dismiss this request');
    }
    req.status = PasswordResetStatus.DISMISSED;
    req.resetCodeHash = undefined;
    await req.save();
    return { message: 'Reset request dismissed' };
  }

  async resetPassword(dto: ResetPasswordDto) {
    if (!this.resetRequestModel) {
      throw new BadRequestException('Password reset store is not configured');
    }
    const rawIdentifier = (dto.identifier ?? dto.email ?? '').trim();
    const user = rawIdentifier ? await this.findUserForAuth(rawIdentifier) : null;
    if (!user || !user.isActive) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const req = await this.resetRequestModel
      .findOne({
        userId: user._id,
        status: PasswordResetStatus.CODE_ISSUED,
      })
      .select('+resetCodeHash')
      .sort({ updatedAt: -1 })
      .exec();

    if (!req || !req.resetCodeHash || !req.codeExpiresAt || req.codeExpiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    if (req.attempts >= 5) {
      throw new BadRequestException(
        'Too many invalid attempts. Please request a new reset code from your administrator.',
      );
    }

    const candidateHash = hashResetCode(dto.code);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(req.resetCodeHash, 'hex');
    const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!isMatch) {
      await this.resetRequestModel.findByIdAndUpdate(req._id, { $inc: { attempts: 1 } }).exec();
      throw new BadRequestException('Invalid or expired reset code');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.usersService.update((user._id as Types.ObjectId).toString(), {
      passwordHash,
    } as any);

    req.status = PasswordResetStatus.COMPLETED;
    req.completedAt = new Date();
    req.resetCodeHash = undefined;
    await req.save();

    return { message: 'Password updated successfully. You can now sign in.' };
  }
}
