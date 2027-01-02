import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Lead } from '../leads/schemas/lead.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { getISTDateRange } from '../common/ist-date.util';
import { FollowUp, FollowUpStatus } from '../follow-ups/schemas/follow-up.schema';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { UpdateMeetingDto } from './dto/update-meeting.dto';
import { Meeting, MeetingStatus } from './schemas/meeting.schema';
import {
  assertEmployeeCanMutate,
  buildSharedAccessQuery,
  getActiveSchoolIdSet,
  isDocReadOnly,
  withReadOnlyFlag,
} from '../common/employee-access.util';

export interface FindMeetingsParams {
  status?: MeetingStatus;
  employeeId?: string;
  leadId?: string;
  startDate?: string;
  endDate?: string;
  skip?: number;
  limit?: number;
}

const isManager = (user: User) => user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN;

@Injectable()
export class MeetingsService {
  constructor(
    @InjectModel(Meeting.name) private meetingModel: Model<Meeting>,
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(User.name) private userModel: Model<User>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
  ) {}

  private id(user: User) {
    return new Types.ObjectId((user as any)._id.toString());
  }

  private async accessibleLead(leadId: string, user: User) {
    if (!Types.ObjectId.isValid(leadId)) throw new BadRequestException('Invalid leadId');
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead || !lead.isActive) throw new NotFoundException('Lead not found');
    if (!isManager(user)) {
      const allocated = await this.allocationModel.exists({
        employeeId: this.id(user),
        schoolId: lead.schoolId,
        isActive: true,
      });
      if (!allocated) throw new ForbiddenException('No active allocation for this school');
    }
    return lead;
  }

  async create(dto: CreateMeetingDto, user: User) {
    const lead = await this.accessibleLead(dto.leadId, user);
    let employeeId = this.id(user);
    if (isManager(user)) {
      if (!dto.employeeId || !Types.ObjectId.isValid(dto.employeeId)) {
        throw new BadRequestException('A valid employeeId is required');
      }
      const employee = await this.userModel.findOne({ _id: dto.employeeId, isActive: true }).exec();
      if (!employee || employee.role !== Role.EMPLOYEE) {
        throw new BadRequestException('Invalid employeeId');
      }
      employeeId = new Types.ObjectId(dto.employeeId);
    } else if (dto.employeeId && dto.employeeId !== this.id(user).toString()) {
      throw new ForbiddenException('Employees cannot assign meetings to another employee');
    }

    return new this.meetingModel({
      leadId: lead._id,
      employeeId,
      scheduledAt: new Date(dto.scheduledAt),
      location: dto.location,
      meetingType: dto.meetingType,
      purpose: dto.purpose,
      status: MeetingStatus.SCHEDULED,
      createdBy: this.id(user),
    }).save();
  }

  async findAll(params: FindMeetingsParams, user: User) {
    const query: any = {};
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.id(user),
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    } else if (params.employeeId) {
      if (!Types.ObjectId.isValid(params.employeeId))
        throw new BadRequestException('Invalid employeeId');
      query.employeeId = new Types.ObjectId(params.employeeId);
    }
    if (params.leadId) {
      if (!Types.ObjectId.isValid(params.leadId)) throw new BadRequestException('Invalid leadId');
      query.leadId = new Types.ObjectId(params.leadId);
    }
    if (params.status) {
      if (!Object.values(MeetingStatus).includes(params.status))
        throw new BadRequestException('Invalid status');
      query.status = params.status;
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
    }
    const skip = Math.max(0, params.skip ?? 0);
    const limit = Math.min(200, Math.max(1, params.limit ?? 50));
    const [docs, total, activeSchoolIds] = await Promise.all([
      this.meetingModel
        .find(query)
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'leadId',
          select: 'name phone schoolId',
          populate: { path: 'schoolId', select: 'name code' },
        })
        .populate('employeeId', 'name email')
        .populate('createdBy', 'name email')
        .exec(),
      this.meetingModel.countDocuments(query).exec(),
      !isManager(user) ? getActiveSchoolIdSet(this.allocationModel, this.id(user)) : Promise.resolve(null),
    ]);
    return { data: withReadOnlyFlag(docs, user, activeSchoolIds), total };
  }

  async summary(user: User) {
    const match = isManager(user) ? {} : { employeeId: this.id(user) };
    const counts = await this.meetingModel
      .aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }])
      .exec();
    const values = Object.fromEntries(counts.map((row) => [row._id, row.count]));
    const now = new Date();
    const { start: dayStart, end: dayEnd } = getISTDateRange('today');
    const [today, upcoming, attention, byEmployee] = await Promise.all([
      this.meetingModel.countDocuments({ ...match, scheduledAt: { $gte: dayStart, $lte: dayEnd } }),
      this.meetingModel.countDocuments({
        ...match,
        status: MeetingStatus.SCHEDULED,
        scheduledAt: { $gte: now },
      }),
      this.meetingModel.countDocuments({
        ...match,
        status: { $in: [MeetingStatus.POSTPONED, MeetingStatus.NO_SHOW] },
      }),
      isManager(user)
        ? this.meetingModel
            .aggregate([
              { $match: match },
              {
                $group: {
                  _id: '$employeeId',
                  total: { $sum: 1 },
                  scheduled: {
                    $sum: { $cond: [{ $eq: ['$status', MeetingStatus.SCHEDULED] }, 1, 0] },
                  },
                },
              },
              {
                $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'employee' },
              },
              { $unwind: '$employee' },
              { $project: { employeeId: '$_id', name: '$employee.name', total: 1, scheduled: 1 } },
            ])
            .exec()
        : Promise.resolve(undefined),
    ]);
    return { counts: values, today, upcoming, attention, byEmployee };
  }

  async findById(id: string, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid meeting ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.id(user),
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    }
    const meeting = await this.meetingModel
      .findOne(query)
      .populate({
        path: 'leadId',
        select: 'name phone schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email')
      .populate('createdBy', 'name email')
      .exec();
    if (!meeting) throw new NotFoundException('Meeting not found');
    if (!isManager(user)) {
      const activeSchoolIds = await getActiveSchoolIdSet(this.allocationModel, this.id(user));
      const plain =
        typeof (meeting as any).toObject === 'function'
          ? (meeting as any).toObject()
          : { ...meeting };
      return { ...plain, readOnly: isDocReadOnly(plain, user, activeSchoolIds) };
    }
    return meeting;
  }

  async update(id: string, dto: UpdateMeetingDto, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid meeting ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: this.id(user),
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    }
    const meeting = await this.meetingModel.findOne(query).exec();
    if (!meeting) throw new NotFoundException('Meeting not found');
    await assertEmployeeCanMutate({
      doc: meeting,
      user,
      allocationModel: this.allocationModel,
      leadModel: this.leadModel,
    });
    if (
      [MeetingStatus.COMPLETED, MeetingStatus.CANCELLED, MeetingStatus.NO_SHOW].includes(
        meeting.status,
      )
    ) {
      throw new BadRequestException('This meeting is closed and cannot be modified');
    }

    const fields: any = {};
    for (const key of [
      'location',
      'meetingType',
      'purpose',
      'notes',
      'cancellationReason',
    ] as const) {
      if (dto[key] !== undefined) fields[key] = dto[key];
    }
    if (dto.scheduledAt) fields.scheduledAt = new Date(dto.scheduledAt);
    if (dto.status) {
      if (dto.status === MeetingStatus.SCHEDULED) {
        if (meeting.status !== MeetingStatus.POSTPONED || !dto.scheduledAt) {
          throw new BadRequestException(
            'Only a postponed meeting can be rescheduled, and a new date and time are required',
          );
        }
      } else if (
        ![
          MeetingStatus.COMPLETED,
          MeetingStatus.POSTPONED,
          MeetingStatus.CANCELLED,
          MeetingStatus.NO_SHOW,
        ].includes(dto.status)
      ) {
        throw new BadRequestException('Invalid meeting status transition');
      }
      fields.status = dto.status;
      if (dto.status === MeetingStatus.COMPLETED) fields.completedAt = new Date();
      if (dto.status !== MeetingStatus.COMPLETED) fields.completedAt = meeting.completedAt;
    } else if (meeting.status === MeetingStatus.POSTPONED && dto.scheduledAt) {
      fields.status = MeetingStatus.SCHEDULED;
    }
    const updated = await this.meetingModel
      .findByIdAndUpdate(id, { $set: fields }, { new: true, runValidators: true })
      .populate({
        path: 'leadId',
        select: 'name phone schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email')
      .populate('createdBy', 'name email')
      .exec();

    // Optional follow-up creation: only when completing AND followUpDate is provided.
    if (dto.status === MeetingStatus.COMPLETED && dto.followUpDate) {
      const followUpDate = new Date(dto.followUpDate);
      if (!isNaN(followUpDate.getTime())) {
        const existing = await this.followUpModel
          .findOne({ meetingId: new Types.ObjectId(id) })
          .exec();
        if (!existing) {
          await new this.followUpModel({
            leadId: meeting.leadId,
            meetingId: new Types.ObjectId(id),
            employeeId: meeting.employeeId,
            createdBy: this.id(user),
            scheduledAt: followUpDate,
            note: dto.followUpNote?.trim() || undefined,
            status: FollowUpStatus.PENDING,
          }).save();
        }
      }
    }

    return updated;
  }
}
