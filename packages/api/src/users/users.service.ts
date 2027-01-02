import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from './schemas/user.schema';

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(@InjectModel(User.name) private userModel: Model<User>) {}

  async onModuleInit() {
    // Safe migration: ensure email_1 index is sparse so employees without email don't collide
    try {
      if (this.userModel.collection?.indexes) {
        const indexes = await this.userModel.collection.indexes();
        const emailIdx = indexes.find((idx) => idx.name === 'email_1');
        if (emailIdx && !emailIdx.sparse) {
          await this.userModel.collection.dropIndex('email_1');
          await this.userModel.syncIndexes();
          this.logger.log('Recreated sparse unique index for users.email');
        }
      }
    } catch {
      // Offline/unit-test environment
    }
  }

  // Explicitly select passwordHash only when requested by Auth module
  async findByEmailForAuth(email: string): Promise<User | null> {
    return this.findByIdentifierForAuth(email);
  }

  async findByIdentifierForAuth(identifier: string): Promise<User | null> {
    const raw = identifier.trim();
    if (!raw) return null;
    return this.userModel
      .findOne({
        $or: [{ employeeId: raw.toUpperCase() }, { email: raw.toLowerCase() }],
      })
      .select('+passwordHash')
      .exec();
  }

  // Fetch a user by ID for the JWT Guard to ensure they still exist and are active
  async findById(id: string): Promise<User | null> {
    return this.userModel.findById(id).exec();
  }

  async create(data: Partial<User>): Promise<User> {
    try {
      const user = new this.userModel(data);
      return await user.save();
    } catch (error: any) {
      if (error.code === 11000) {
        throw new ConflictException('Employee ID or email already exists');
      }
      throw error;
    }
  }

  async findAll(skip = 0, limit = 50, search?: string): Promise<{ data: User[]; total: number }> {
    const query = search
      ? {
          $or: [
            { name: new RegExp(search, 'i') },
            { employeeId: new RegExp(search, 'i') },
            { email: new RegExp(search, 'i') },
            { phone: new RegExp(search, 'i') },
            { designation: new RegExp(search, 'i') },
          ],
        }
      : {};

    const [data, total] = await Promise.all([
      this.userModel.find(query).skip(skip).limit(limit).exec(),
      this.userModel.countDocuments(query).exec(),
    ]);

    return { data, total };
  }

  async update(id: string, data: Partial<User>): Promise<User | null> {
    return this.userModel.findByIdAndUpdate(id, data, { new: true }).exec();
  }

  async hasSuperAdmin(): Promise<boolean> {
    const count = await this.userModel.countDocuments({ role: 'SUPER_ADMIN' }).exec();
    return count > 0;
  }

  async findAllActiveEmployees(): Promise<User[]> {
    return this.userModel.find({ isActive: true, role: 'EMPLOYEE' }).exec();
  }
}
