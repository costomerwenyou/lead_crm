import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FollowUp, FollowUpStatus } from './schemas/follow-up.schema';
import { UpdateFollowUpDto } from './dto/update-follow-up.dto';
import { Role, User } from '../users/schemas/user.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { CreateFollowUpDto } from './dto/create-follow-up.dto';
import {
  assertEmployeeCanMutate,
  buildSharedAccessQuery,
  extractObjectIdString,
  getActiveSchoolIdSet,
  isDocReadOnly,
  withReadOnlyFlag,
} from '../common/employee-access.util';

export interface FindFollowUpsParams {
  employeeId?: string;
  status?: FollowUpStatus;
  startDate?: string;
  endDate?: string;
  leadId?: string;
  meetingId?: string;
  homeVisitId?: string;
  collegeVisitId?: string;
  callActivityId?: string;
  skip?: number;
  limit?: number;
}

@Injectable()
export class FollowUpsService {
  constructor(
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
    @InjectModel(Meeting.name) private meetingModel: Model<Meeting>,
    @Optional() @InjectModel(Lead.name) private leadModel?: Model<Lead>,
    @Optional() @InjectModel(SchoolAllocation.name) private allocationModel?: Model<SchoolAllocation>,
  ) {}

  async createForMeeting(dto: CreateFollowUpDto, currentUser: User): Promise<FollowUp> {
    if (!dto.meetingId || !Types.ObjectId.isValid(dto.meetingId)) {
      throw new BadRequestException('A valid meetingId is required');
    }
    const meeting = await this.meetingModel.findById(dto.meetingId).exec();
    if (!meeting) throw new NotFoundException('Meeting not found');
    if (currentUser.role === Role.EMPLOYEE) {
      await assertEmployeeCanMutate({
        doc: meeting,
        user: currentUser,
        allocationModel: this.allocationModel,
        leadModel: this.leadModel,
      });
    }
    return new this.followUpModel({
      leadId: meeting.leadId,
      meetingId: meeting._id,
      employeeId: new Types.ObjectId((currentUser as any)._id.toString()),
      createdBy: new Types.ObjectId((currentUser as any)._id.toString()),
      scheduledAt: new Date(dto.scheduledAt),
      note: dto.note,
      status: FollowUpStatus.PENDING,
    }).save();
  }

  async findAll(
    params: FindFollowUpsParams,
    currentUser: User,
  ): Promise<{ data: Array<Record<string, any>>; total: number }> {
    const query: any = {};

    // Employees see their currently assigned follow-ups + historical ones they made (read-only)
    const isEmployee = currentUser.role === Role.EMPLOYEE;
    const uid = new Types.ObjectId((currentUser as any)._id.toString());
    if (isEmployee) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid,
          allocationModel: this.allocationModel,
          leadModel: this.leadModel,
        }),
      );
    } else if (params.employeeId) {
      if (!Types.ObjectId.isValid(params.employeeId)) {
        throw new BadRequestException('Invalid employeeId');
      }
      query.employeeId = new Types.ObjectId(params.employeeId);
    }

    if (params.status) {
      query.status = params.status;
    }

    if (params.leadId) {
      if (!Types.ObjectId.isValid(params.leadId)) {
        throw new BadRequestException('Invalid leadId');
      }
      query.leadId = new Types.ObjectId(params.leadId);
    }

    if (params.meetingId) {
      if (!Types.ObjectId.isValid(params.meetingId))
        throw new BadRequestException('Invalid meetingId');
      query.meetingId = new Types.ObjectId(params.meetingId);
    }

    if (params.homeVisitId) {
      if (!Types.ObjectId.isValid(params.homeVisitId))
        throw new BadRequestException('Invalid homeVisitId');
      query.homeVisitId = new Types.ObjectId(params.homeVisitId);
    }

    if (params.collegeVisitId) {
      if (!Types.ObjectId.isValid(params.collegeVisitId))
        throw new BadRequestException('Invalid collegeVisitId');
      query.collegeVisitId = new Types.ObjectId(params.collegeVisitId);
    }

    if (params.callActivityId) {
      if (!Types.ObjectId.isValid(params.callActivityId))
        throw new BadRequestException('Invalid callActivityId');
      query.callActivityId = new Types.ObjectId(params.callActivityId);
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
    const limit = Math.min(200, Math.max(1, params.limit ?? 50)); // ponytail: hard cap

    const [docs, total, activeSchoolIds] = await Promise.all([
      this.followUpModel
        .find(query)
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'leadId',
          select: 'name phone email designation schoolId',
          populate: { path: 'schoolId', select: 'name code' },
        })
        .populate('employeeId', 'name email role')
        .exec(),
      this.followUpModel.countDocuments(query).exec(),
      isEmployee ? getActiveSchoolIdSet(this.allocationModel, uid) : Promise.resolve(null),
    ]);

    return {
      data: withReadOnlyFlag(docs, currentUser, activeSchoolIds),
      total,
    };
  }

  async findById(id: string, currentUser: User): Promise<Record<string, any>> {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid follow-up ID');
    const followUp = await this.followUpModel
      .findById(id)
      .populate({
        path: 'leadId',
        select: 'name phone email designation schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email role')
      .exec();

    if (!followUp) throw new NotFoundException('Follow-up not found');

    if (currentUser.role === Role.EMPLOYEE) {
      const uidStr = (currentUser as any)._id.toString();
      const prevIds = ((followUp as any).previousEmployeeIds ?? []).map((p: any) =>
        extractObjectIdString(p),
      );
      const createdByStr = extractObjectIdString((followUp as any).createdBy);
      const ownerStr = extractObjectIdString(followUp.employeeId);
      const activeSchoolIds = await getActiveSchoolIdSet(
        this.allocationModel,
        new Types.ObjectId(uidStr),
      );
      const schoolId = extractObjectIdString((followUp.leadId as any)?.schoolId);
      const hasSharedSchool = !!(activeSchoolIds && schoolId && activeSchoolIds.has(schoolId));

      if (
        !hasSharedSchool &&
        ownerStr !== uidStr &&
        !prevIds.includes(uidStr) &&
        createdByStr !== uidStr
      ) {
        throw new ForbiddenException('Cannot access another employee follow-up');
      }
      const plain =
        typeof (followUp as any).toObject === 'function'
          ? (followUp as any).toObject()
          : { ...followUp };
      return { ...plain, readOnly: isDocReadOnly(plain, currentUser, activeSchoolIds) };
    }

    return followUp;
  }

  async update(id: string, dto: UpdateFollowUpDto, currentUser: User): Promise<FollowUp> {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid follow-up ID');

    const followUp = await this.followUpModel.findById(id).exec();
    if (!followUp) throw new NotFoundException('Follow-up not found');

    // Employees cannot complete or reschedule transferred or unauthorized follow-ups
    await assertEmployeeCanMutate({
      doc: followUp,
      user: currentUser,
      allocationModel: this.allocationModel,
      leadModel: this.leadModel,
    });

    const updateFields: any = {};
    if (dto.status) updateFields.status = dto.status;
    if (dto.note !== undefined) updateFields.note = dto.note;
    if (dto.scheduledAt) {
      const scheduled = new Date(dto.scheduledAt);
      if (isNaN(scheduled.getTime())) throw new BadRequestException('Invalid scheduledAt');
      updateFields.scheduledAt = scheduled;
    }

    const updated = await this.followUpModel
      .findByIdAndUpdate(id, { $set: updateFields }, { new: true })
      .populate({
        path: 'leadId',
        select: 'name phone email designation schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email role')
      .exec();

    return updated!;
  }

  async countPendingByEmployee(employeeId: string): Promise<number> {
    return this.followUpModel.countDocuments({
      employeeId: new Types.ObjectId(employeeId),
      status: FollowUpStatus.PENDING,
    });
  }

  async countCompletedByEmployee(employeeId: string): Promise<number> {
    return this.followUpModel.countDocuments({
      employeeId: new Types.ObjectId(employeeId),
      status: FollowUpStatus.COMPLETED,
    });
  }
}
