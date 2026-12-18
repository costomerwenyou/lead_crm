import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { School } from './schemas/school.schema';
import { SchoolAllocation } from './schemas/school-allocation.schema';
import { CreateSchoolDto } from './dto/create-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';

@Injectable()
export class SchoolsService {
  constructor(
    @InjectModel(School.name) private schoolModel: Model<School>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
  ) {}

  async create(dto: CreateSchoolDto): Promise<School> {
    try {
      return await new this.schoolModel(dto).save();
    } catch (error: any) {
      if (error.code === 11000) throw new ConflictException('School code already exists');
      throw error;
    }
  }

  async findAll(
    skip = 0,
    limit = 50,
    search?: string,
    schoolIds?: string[],
  ): Promise<{ data: School[]; total: number }> {
    const limit_ = Math.min(limit, 200); // ponytail: hard cap, lift if needed
    const query: any = search ? { $text: { $search: search } } : {};

    if (schoolIds) {
      query._id = { $in: schoolIds.map((id) => new Types.ObjectId(id)) };
    }

    const [data, total] = await Promise.all([
      this.schoolModel.find(query).skip(skip).limit(limit_).exec(),
      this.schoolModel.countDocuments(query).exec(),
    ]);
    return { data, total };
  }

  async findById(id: string): Promise<School> {
    const school = await this.schoolModel.findById(id).exec();
    if (!school) throw new NotFoundException('School not found');
    return school;
  }

  async update(id: string, dto: UpdateSchoolDto): Promise<School> {
    const school = await this.schoolModel.findByIdAndUpdate(id, dto, { new: true }).exec();
    if (!school) throw new NotFoundException('School not found');
    return school;
  }

  // ── Allocation ──────────────────────────────────────────────────────────────

  async allocate(
    schoolId: string,
    employeeId: string,
    allocatedById: string,
  ): Promise<SchoolAllocation> {
    // Duplicate active allocation check
    const existing = await this.allocationModel
      .findOne({
        schoolId: new Types.ObjectId(schoolId),
        employeeId: new Types.ObjectId(employeeId),
        isActive: true,
      })
      .exec();
    if (existing) throw new ConflictException('Employee already actively allocated to this school');

    return new this.allocationModel({
      schoolId: new Types.ObjectId(schoolId),
      employeeId: new Types.ObjectId(employeeId),
      allocatedBy: new Types.ObjectId(allocatedById),
      allocatedDate: new Date(),
      isActive: true,
    }).save();
  }

  async removeAllocation(schoolId: string, employeeId: string): Promise<void> {
    // Soft-delete: mark inactive, preserve history
    const result = await this.allocationModel
      .findOneAndUpdate(
        {
          schoolId: new Types.ObjectId(schoolId),
          employeeId: new Types.ObjectId(employeeId),
          isActive: true,
        },
        { isActive: false },
      )
      .exec();
    if (!result) throw new NotFoundException('Active allocation not found');
  }

  async getSchoolEmployees(schoolId: string): Promise<SchoolAllocation[]> {
    return this.allocationModel
      .find({ schoolId: new Types.ObjectId(schoolId) })
      .populate('employeeId', 'name email role isActive')
      .sort({ allocatedDate: -1 })
      .exec();
  }

  async getEmployeeSchools(employeeId: string): Promise<SchoolAllocation[]> {
    return this.allocationModel
      .find({ employeeId: new Types.ObjectId(employeeId), isActive: true })
      .populate('schoolId', 'name code city isActive')
      .sort({ allocatedDate: -1 })
      .exec();
  }
}
