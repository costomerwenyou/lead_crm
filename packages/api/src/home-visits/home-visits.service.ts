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
import { CreateHomeVisitDto } from './dto/create-home-visit.dto';
import { UpdateHomeVisitDto } from './dto/update-home-visit.dto';
import { HomeVisit, HomeVisitStatus } from './schemas/home-visit.schema';
import {
  assertEmployeeCanMutate,
  buildSharedAccessQuery,
  getActiveSchoolIdSet,
  isDocReadOnly,
  withReadOnlyFlag,
} from '../common/employee-access.util';

export interface FindHomeVisitsParams {
  startDate?: string;
  endDate?: string;
  employeeId?: string;
  schoolId?: string;
  leadId?: string;
  status?: HomeVisitStatus;
  search?: string;
  skip?: number;
  limit?: number;
}

const isManager = (user: User) => user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN;

@Injectable()
export class HomeVisitsService {
  constructor(
    @InjectModel(HomeVisit.name) private homeVisitModel: Model<HomeVisit>,
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(School.name) private schoolModel: Model<School>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(User.name) private userModel: Model<User>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
  ) {}

  private userId(user: User) {
    return new Types.ObjectId((user as any)._id.toString());
  }

  private async getValidLead(leadId: string, user: User) {
    if (!Types.ObjectId.isValid(leadId)) throw new BadRequestException('Invalid leadId');
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead || !lead.isActive) throw new NotFoundException('Lead not found');
    const school = await this.schoolModel.findById(lead.schoolId).exec();
    if (!school || !school.isActive)
      throw new BadRequestException('Lead school is missing or inactive');
    if (!isManager(user)) {
      const allocated = await this.allocationModel.exists({
        employeeId: this.userId(user),
        schoolId: lead.schoolId,
        isActive: true,
      });
      if (!allocated) throw new ForbiddenException('No active allocation for this school');
    }
    return lead;
  }

  async create(dto: CreateHomeVisitDto, user: User) {
    const lead = await this.getValidLead(dto.leadId, user);
    let employeeId = this.userId(user);
    if (isManager(user)) {
      if (!dto.employeeId || !Types.ObjectId.isValid(dto.employeeId)) {
        throw new BadRequestException('A valid employeeId is required');
      }
      const employee = await this.userModel
        .findOne({ _id: dto.employeeId, role: Role.EMPLOYEE, isActive: true })
        .exec();
      if (!employee) throw new BadRequestException('Employee does not exist or is inactive');
      employeeId = new Types.ObjectId(dto.employeeId);
    } else if (dto.employeeId && dto.employeeId !== this.userId(user).toString()) {
      throw new ForbiddenException('Employees cannot assign home visits to another employee');
    }

    const scheduledAt = new Date(dto.scheduledAt);
    if (isNaN(scheduledAt.getTime())) throw new BadRequestException('Invalid scheduledAt');
    return new this.homeVisitModel({
      leadId: lead._id,
      employeeId,
      createdBy: this.userId(user),
      scheduledAt,
      address: dto.address,
      purpose: dto.purpose,
      status: HomeVisitStatus.SCHEDULED,
    }).save();
  }

  async findAll(params: FindHomeVisitsParams, user: User) {
    const query: any = {};
    if (isManager(user)) {
      if (params.employeeId) {
        if (!Types.ObjectId.isValid(params.employeeId)) {
          throw new BadRequestException('Invalid employeeId');
        }
        query.employeeId = new Types.ObjectId(params.employeeId);
      }
    } else {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.userId(user),
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    }

    if (params.status) {
      if (!Object.values(HomeVisitStatus).includes(params.status)) {
        throw new BadRequestException('Invalid status');
      }
      query.status = params.status;
    }

    const leadQuery: any = {};
    let hasLeadFilter = false;
    if (params.leadId) {
      if (!Types.ObjectId.isValid(params.leadId)) throw new BadRequestException('Invalid leadId');
      leadQuery._id = new Types.ObjectId(params.leadId);
      hasLeadFilter = true;
    }
    if (params.schoolId) {
      if (!Types.ObjectId.isValid(params.schoolId)) {
        throw new BadRequestException('Invalid schoolId');
      }
      const school = await this.schoolModel.findById(params.schoolId).exec();
      if (!school) throw new NotFoundException('School not found');
      leadQuery.schoolId = new Types.ObjectId(params.schoolId);
      hasLeadFilter = true;
    }
    if (params.search?.trim()) {
      const search = params.search
        .trim()
        .slice(0, 100)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(search, 'i');
      leadQuery.$or = [{ name: pattern }, { phone: pattern }, { email: pattern }];
      hasLeadFilter = true;
    }
    if (hasLeadFilter) {
      // ponytail: resolve matching lead IDs first; use an aggregation if filter sets approach MongoDB's query-size limits.
      const leads = await this.leadModel.find(leadQuery).select('_id').exec();
      query.leadId = { $in: leads.map((lead) => lead._id) };
    }

    if (params.startDate || params.endDate) {
      query.scheduledAt = {};
      if (params.startDate) {
        const start = new Date(params.startDate);
        if (isNaN(start.getTime())) throw new BadRequestException('Invalid startDate');
        query.scheduledAt.$gte = start;
      }
      if (params.endDate) {
        const end = new Date(params.endDate);
        if (isNaN(end.getTime())) throw new BadRequestException('Invalid endDate');
        query.scheduledAt.$lte = end;
      }
      if (
        query.scheduledAt.$gte &&
        query.scheduledAt.$lte &&
        query.scheduledAt.$gte > query.scheduledAt.$lte
      ) {
        throw new BadRequestException('startDate must be before or equal to endDate');
      }
    }

    const skip = Math.max(0, params.skip ?? 0);
    const limit = Math.min(200, Math.max(1, params.limit ?? 50));
    const [docs, total, activeSchoolIds] = await Promise.all([
      this.homeVisitModel
        .find(query)
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'leadId',
          select: 'name phone email schoolId',
          populate: { path: 'schoolId', select: 'name code city' },
        })
        .populate('employeeId', 'name email')
        .exec(),
      this.homeVisitModel.countDocuments(query).exec(),
      !isManager(user)
        ? getActiveSchoolIdSet(this.allocationModel, this.userId(user))
        : Promise.resolve(null),
    ]);
    return { data: withReadOnlyFlag(docs, user, activeSchoolIds), total };
  }

  async findById(id: string, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid home visit ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.userId(user),
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    }
    const visit = await this.homeVisitModel
      .findOne(query)
      .populate({
        path: 'leadId',
        select: 'name phone email schoolId',
        populate: { path: 'schoolId', select: 'name code city' },
      })
      .populate('employeeId', 'name email')
      .exec();
    if (!visit) throw new NotFoundException('Home visit not found');
    if (!isManager(user)) {
      const activeSchoolIds = await getActiveSchoolIdSet(this.allocationModel, this.userId(user));
      const plain =
        typeof (visit as any).toObject === 'function' ? (visit as any).toObject() : { ...visit };
      return { ...plain, readOnly: isDocReadOnly(plain, user, activeSchoolIds) };
    }
    return visit;
  }

  async update(id: string, dto: UpdateHomeVisitDto, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid home visit ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.userId(user),
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    }
    const visit = await this.homeVisitModel.findOne(query).exec();
    if (!visit) throw new NotFoundException('Home visit not found');
    await assertEmployeeCanMutate({
      doc: visit,
      user,
      allocationModel: this.allocationModel,
      leadModel: this.leadModel,
    });
    if (visit.status !== HomeVisitStatus.SCHEDULED) {
      throw new BadRequestException('Completed or cancelled home visits cannot be modified');
    }

    const fields: any = {};
    for (const key of ['address', 'purpose', 'notes'] as const) {
      if (dto[key] !== undefined) fields[key] = dto[key];
    }
    if (dto.scheduledAt !== undefined) {
      const scheduledAt = new Date(dto.scheduledAt);
      if (isNaN(scheduledAt.getTime())) throw new BadRequestException('Invalid scheduledAt');
      fields.scheduledAt = scheduledAt;
    }
    if (dto.status && dto.status !== HomeVisitStatus.SCHEDULED) {
      fields.status = dto.status;
      if (dto.status === HomeVisitStatus.COMPLETED) fields.completedAt = new Date();
    } else if (dto.status === HomeVisitStatus.SCHEDULED) {
      throw new BadRequestException('Home visit is already scheduled');
    }
    if (!Object.keys(fields).length)
      throw new BadRequestException('No home visit changes supplied');

    const updated = await this.homeVisitModel
      .findByIdAndUpdate(id, { $set: fields }, { new: true, runValidators: true })
      .populate({
        path: 'leadId',
        select: 'name phone email schoolId',
        populate: { path: 'schoolId', select: 'name code city' },
      })
      .populate('employeeId', 'name email')
      .exec();

    // Optional follow-up creation: only when completing AND followUpDate is provided.
    if (dto.status === HomeVisitStatus.COMPLETED && dto.followUpDate) {
      const followUpDate = new Date(dto.followUpDate);
      if (!isNaN(followUpDate.getTime())) {
        // Duplicate prevention: skip if a follow-up already exists for this home visit.
        const existing = await this.followUpModel
          .findOne({ homeVisitId: new Types.ObjectId(id) })
          .exec();
        if (!existing) {
          await new this.followUpModel({
            leadId: visit.leadId,
            homeVisitId: new Types.ObjectId(id),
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
    const match = isManager(user) ? {} : { employeeId: this.userId(user) };
    const counts = await this.homeVisitModel
      .aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }])
      .exec();
    const values = Object.fromEntries(counts.map((row) => [row._id, row.count]));
    const now = new Date();
    const { start, end } = getISTDateRange('today');
    const [todayScheduled, upcoming, byEmployee] = await Promise.all([
      this.homeVisitModel.countDocuments({
        ...match,
        status: HomeVisitStatus.SCHEDULED,
        scheduledAt: { $gte: start, $lte: end },
      }),
      this.homeVisitModel.countDocuments({
        ...match,
        status: HomeVisitStatus.SCHEDULED,
        scheduledAt: { $gte: now },
      }),
      isManager(user)
        ? this.homeVisitModel
            .aggregate([
              { $match: match },
              {
                $group: {
                  _id: '$employeeId',
                  total: { $sum: 1 },
                  scheduled: {
                    $sum: { $cond: [{ $eq: ['$status', HomeVisitStatus.SCHEDULED] }, 1, 0] },
                  },
                  completed: {
                    $sum: { $cond: [{ $eq: ['$status', HomeVisitStatus.COMPLETED] }, 1, 0] },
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
      counts: values,
      todayScheduled,
      upcoming,
      completed: values[HomeVisitStatus.COMPLETED] ?? 0,
      byEmployee,
    };
  }
}
