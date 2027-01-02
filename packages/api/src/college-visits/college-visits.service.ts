import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { getISTDateRange } from '../common/ist-date.util';
import { FollowUp, FollowUpStatus } from '../follow-ups/schemas/follow-up.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { School } from '../schools/schemas/school.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { CreateCollegeVisitDto } from './dto/create-college-visit.dto';
import { UpdateCollegeVisitDto } from './dto/update-college-visit.dto';
import { CollegeVisit, CollegeVisitStatus } from './schemas/college-visit.schema';
import {
  assertEmployeeCanMutate,
  buildSharedAccessQuery,
  getActiveSchoolIdSet,
  isDocReadOnly,
  withReadOnlyFlag,
} from '../common/employee-access.util';

export interface CollegeVisitFilters {
  startDate?: string;
  endDate?: string;
  employeeId?: string;
  schoolId?: string;
  leadId?: string;
  collegeName?: string;
  status?: CollegeVisitStatus;
  skip?: number;
  limit?: number;
}
const manager = (user: User) => user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN;

@Injectable()
export class CollegeVisitsService {
  constructor(
    @InjectModel(CollegeVisit.name) private visits: Model<CollegeVisit>,
    @InjectModel(Lead.name) private leads: Model<Lead>,
    @InjectModel(School.name) private schools: Model<School>,
    @InjectModel(SchoolAllocation.name) private allocations: Model<SchoolAllocation>,
    @InjectModel(User.name) private users: Model<User>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
  ) {}

  private userId(user: User) {
    return new Types.ObjectId((user as any)._id.toString());
  }

  private async validLead(id: string, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leadId');
    const lead = await this.leads.findOne({ _id: id, isActive: true }).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    const school = await this.schools.findOne({ _id: lead.schoolId, isActive: true }).exec();
    if (!school) throw new BadRequestException('Lead school is missing or inactive');
    if (
      !manager(user) &&
      !(await this.allocations.exists({
        employeeId: this.userId(user),
        schoolId: lead.schoolId,
        isActive: true,
      }))
    ) {
      throw new ForbiddenException('No active allocation for this school');
    }
    return lead;
  }

  async create(dto: CreateCollegeVisitDto, user: User) {
    if (!dto.collegeName?.trim() || !dto.collegeAddress?.trim() || !dto.purpose?.trim())
      throw new BadRequestException('College name, address, and purpose are required');
    const lead = await this.validLead(dto.leadId, user);
    let employeeId = this.userId(user);
    if (manager(user)) {
      if (!dto.employeeId || !Types.ObjectId.isValid(dto.employeeId))
        throw new BadRequestException('A valid employeeId is required');
      const employee = await this.users
        .findOne({ _id: dto.employeeId, role: Role.EMPLOYEE, isActive: true })
        .exec();
      if (!employee) throw new BadRequestException('Employee does not exist or is inactive');
      employeeId = new Types.ObjectId(dto.employeeId);
    } else if (dto.employeeId && dto.employeeId !== employeeId.toString()) {
      throw new ForbiddenException('Employees cannot assign visits to another employee');
    }
    const scheduledAt = new Date(dto.scheduledAt);
    if (isNaN(scheduledAt.getTime())) throw new BadRequestException('Invalid scheduledAt');
    return new this.visits({
      leadId: lead._id,
      employeeId,
      createdBy: this.userId(user),
      scheduledAt,
      collegeName: dto.collegeName.trim(),
      collegeAddress: dto.collegeAddress.trim(),
      purpose: dto.purpose.trim(),
      notes: dto.notes?.trim(),
      status: CollegeVisitStatus.SCHEDULED,
    }).save();
  }

  private async queryFor(filters: CollegeVisitFilters, user: User) {
    const query: any = {};
    if (!manager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.userId(user),
          allocationModel: this.allocations,
          leadModel: this.leads,
        }),
      );
    } else if (filters.employeeId) {
      if (!Types.ObjectId.isValid(filters.employeeId))
        throw new BadRequestException('Invalid employeeId');
      query.employeeId = new Types.ObjectId(filters.employeeId);
    }
    if (filters.status) {
      if (!Object.values(CollegeVisitStatus).includes(filters.status))
        throw new BadRequestException('Invalid status');
      query.status = filters.status;
    }
    if (filters.startDate || filters.endDate) {
      query.scheduledAt = {};
      if (filters.startDate) {
        const d = new Date(filters.startDate);
        if (isNaN(d.getTime())) throw new BadRequestException('Invalid startDate');
        query.scheduledAt.$gte = d;
      }
      if (filters.endDate) {
        const d = new Date(filters.endDate);
        if (isNaN(d.getTime())) throw new BadRequestException('Invalid endDate');
        query.scheduledAt.$lte = d;
      }
      if (
        query.scheduledAt.$gte &&
        query.scheduledAt.$lte &&
        query.scheduledAt.$gte > query.scheduledAt.$lte
      )
        throw new BadRequestException('startDate must be before or equal to endDate');
    }
    const leadFilter: any = {};
    if (filters.leadId) {
      if (!Types.ObjectId.isValid(filters.leadId)) throw new BadRequestException('Invalid leadId');
      leadFilter._id = new Types.ObjectId(filters.leadId);
    }
    if (filters.schoolId) {
      if (!Types.ObjectId.isValid(filters.schoolId))
        throw new BadRequestException('Invalid schoolId');
      leadFilter.schoolId = new Types.ObjectId(filters.schoolId);
    }
    if (Object.keys(leadFilter).length) {
      const leads = await this.leads.find(leadFilter).select('_id').exec();
      query.leadId = { $in: leads.map((lead) => lead._id) };
    }
    if (filters.collegeName?.trim())
      query.collegeName = {
        $regex: filters.collegeName
          .trim()
          .slice(0, 100)
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        $options: 'i',
      };
    return query;
  }

  async findAll(filters: CollegeVisitFilters, user: User) {
    const query = await this.queryFor(filters, user);
    const skip = Math.max(0, filters.skip ?? 0);
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50));
    const [docs, total, activeSchoolIds] = await Promise.all([
      this.visits
        .find(query)
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'leadId',
          select: 'name phone email schoolId',
          populate: { path: 'schoolId', select: 'name code' },
        })
        .populate('employeeId', 'name email')
        .exec(),
      this.visits.countDocuments(query).exec(),
      !manager(user)
        ? getActiveSchoolIdSet(this.allocations, this.userId(user))
        : Promise.resolve(null),
    ]);
    return { data: withReadOnlyFlag(docs, user, activeSchoolIds), total };
  }

  async findById(id: string, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid college visit ID');
    const query: any = { _id: id };
    if (!manager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.userId(user),
          allocationModel: this.allocations,
          leadModel: this.leads,
        }),
      );
    }
    const visit = await this.visits
      .findOne(query)
      .populate({
        path: 'leadId',
        select: 'name phone email schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email')
      .exec();
    if (!visit) throw new NotFoundException('College visit not found');
    if (!manager(user)) {
      const activeSchoolIds = await getActiveSchoolIdSet(this.allocations, this.userId(user));
      const plain =
        typeof (visit as any).toObject === 'function' ? (visit as any).toObject() : { ...visit };
      return { ...plain, readOnly: isDocReadOnly(plain, user, activeSchoolIds) };
    }
    return visit;
  }

  async update(id: string, dto: UpdateCollegeVisitDto, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid college visit ID');
    const query: any = { _id: id };
    if (!manager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.userId(user),
          allocationModel: this.allocations,
          leadModel: this.leads,
        }),
      );
    }
    const visit = await this.visits.findOne(query).exec();
    if (!visit) throw new NotFoundException('College visit not found');
    await assertEmployeeCanMutate({
      doc: visit,
      user,
      allocationModel: this.allocations,
      leadModel: this.leads,
    });
    if (visit.status !== CollegeVisitStatus.SCHEDULED)
      throw new BadRequestException('Completed or cancelled visits cannot be modified');
    const update: any = {};
    for (const key of ['collegeName', 'collegeAddress', 'purpose', 'notes'] as const)
      if (dto[key] !== undefined)
        update[key] = typeof dto[key] === 'string' ? dto[key].trim() : dto[key];
    if (dto.scheduledAt) {
      const date = new Date(dto.scheduledAt);
      if (isNaN(date.getTime())) throw new BadRequestException('Invalid scheduledAt');
      update.scheduledAt = date;
    }
    if (
      [dto.collegeName, dto.collegeAddress, dto.purpose].some(
        (value) => value !== undefined && !value.trim(),
      )
    )
      throw new BadRequestException('College name, address, and purpose cannot be empty');
    if (dto.status === CollegeVisitStatus.COMPLETED) {
      update.status = dto.status;
      update.completedAt = new Date();
    } else if (dto.status === CollegeVisitStatus.CANCELLED) update.status = dto.status;
    else if (dto.status) throw new BadRequestException('Invalid college visit status transition');

    const updated = await this.visits
      .findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true })
      .populate({
        path: 'leadId',
        select: 'name phone email schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email')
      .exec();

    // Optional follow-up creation: only when completing AND followUpDate is provided.
    if (dto.status === CollegeVisitStatus.COMPLETED && dto.followUpDate) {
      const followUpDate = new Date(dto.followUpDate);
      if (!isNaN(followUpDate.getTime())) {
        // Duplicate prevention: skip if a follow-up already exists for this college visit.
        const existing = await this.followUpModel
          .findOne({ collegeVisitId: new Types.ObjectId(id) })
          .exec();
        if (!existing) {
          await new this.followUpModel({
            leadId: visit.leadId,
            collegeVisitId: new Types.ObjectId(id),
            employeeId: visit.employeeId,
            createdBy: this.userId(user),
            scheduledAt: followUpDate,
            note: dto.followUpNote?.trim() || undefined,
            status: FollowUpStatus.PENDING,
          }).save();
        }
      }
    }

    return updated;
  }

  async summary(user: User) {
    const scope = manager(user) ? {} : { employeeId: this.userId(user) };
    const { start, end } = getISTDateRange('today');
    const now = new Date();
    const [counts, todayScheduled, upcoming, completed, byEmployee] = await Promise.all([
      this.visits
        .aggregate([{ $match: scope }, { $group: { _id: '$status', count: { $sum: 1 } } }])
        .exec(),
      this.visits.countDocuments({
        ...scope,
        status: CollegeVisitStatus.SCHEDULED,
        scheduledAt: { $gte: start, $lte: end },
      }),
      this.visits.countDocuments({
        ...scope,
        status: CollegeVisitStatus.SCHEDULED,
        scheduledAt: { $gte: now },
      }),
      this.visits.countDocuments({ ...scope, status: CollegeVisitStatus.COMPLETED }),
      manager(user)
        ? this.visits
            .aggregate([
              { $match: scope },
              {
                $group: {
                  _id: '$employeeId',
                  total: { $sum: 1 },
                  scheduled: {
                    $sum: { $cond: [{ $eq: ['$status', CollegeVisitStatus.SCHEDULED] }, 1, 0] },
                  },
                  completed: {
                    $sum: { $cond: [{ $eq: ['$status', CollegeVisitStatus.COMPLETED] }, 1, 0] },
                  },
                },
              },
              {
                $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'employee' },
              },
              { $unwind: '$employee' },
              {
                $project: {
                  employeeId: '$_id',
                  name: '$employee.name',
                  total: 1,
                  scheduled: 1,
                  completed: 1,
                },
              },
            ])
            .exec()
        : Promise.resolve(undefined),
    ]);
    return {
      counts: Object.fromEntries(counts.map((row) => [row._id, row.count])),
      todayScheduled,
      upcoming,
      completed,
      byEmployee,
    };
  }
}
