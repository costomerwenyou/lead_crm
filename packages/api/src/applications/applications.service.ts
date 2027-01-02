import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Lead } from '../leads/schemas/lead.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Role, User } from '../users/schemas/user.schema';
import { CreateApplicationDto } from './dto/create-application.dto';
import { UpdateApplicationDto } from './dto/update-application.dto';
import { CreateSecondRequestDto } from './dto/create-second-request.dto';
import { ReviewSecondRequestDto } from './dto/review-second-request.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { Application, ApplicationStatus, FeeStatus } from './schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondRequestStatus,
} from './schemas/second-application-request.schema';
import {
  assertEmployeeCanMutate,
  buildEmployeeHistoryQuery,
  buildSecondRequestHistoryQuery,
  buildSharedAccessQuery,
  getActiveSchoolIdSet,
  isDocReadOnly,
  withReadOnlyFlag,
} from '../common/employee-access.util';

const isManager = (user: User) => user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN;

function uid(user: User): Types.ObjectId {
  return new Types.ObjectId((user as any)._id.toString());
}

// ponytail: timestamp ref; add sequence counter if collision is observed in prod
function appRef(): string {
  return `APP-${Date.now()}`;
}

function computeFeeStatus(totalFee: number, paidAmount: number, current?: FeeStatus): FeeStatus {
  if (current === FeeStatus.WAIVED) return FeeStatus.WAIVED;
  if (totalFee > 0 && paidAmount >= totalFee) return FeeStatus.PAID;
  if (paidAmount > 0) return totalFee <= 0 ? FeeStatus.PAID : FeeStatus.PARTIAL;
  return FeeStatus.UNPAID;
}

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectModel(Application.name) private appModel: Model<Application>,
    @InjectModel(SecondApplicationRequest.name)
    private requestModel: Model<SecondApplicationRequest>,
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  private async accessibleLead(leadId: string, user: User) {
    if (!Types.ObjectId.isValid(leadId)) throw new BadRequestException('Invalid leadId');
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead || !lead.isActive) throw new NotFoundException('Lead not found');
    if (!isManager(user)) {
      const allocated = await this.allocationModel.exists({
        employeeId: uid(user),
        schoolId: lead.schoolId,
        isActive: true,
      });
      if (!allocated) throw new ForbiddenException('No active allocation for this school');
    }
    return lead;
  }

  async create(dto: CreateApplicationDto, user: User) {
    const lead = await this.accessibleLead(dto.leadId, user);
    let targetEmployeeId = uid(user);

    if (isManager(user)) {
      if (dto.employeeId) {
        if (!Types.ObjectId.isValid(dto.employeeId)) {
          throw new BadRequestException('Invalid employeeId');
        }
        const emp = await this.userModel.findOne({ _id: dto.employeeId, isActive: true }).exec();
        if (!emp || emp.role !== Role.EMPLOYEE) {
          throw new BadRequestException('Invalid employeeId');
        }
        targetEmployeeId = new Types.ObjectId(dto.employeeId);
      } else {
        // Find the currently active allocated employee for this school, if one exists
        const allocation = await this.allocationModel
          .findOne({ schoolId: lead.schoolId, isActive: true })
          .exec();
        if (allocation) {
          targetEmployeeId = allocation.employeeId;
        }
      }
    }

    // Soft guard before insert; DB partial unique index is the final race guard
    const existing = await this.appModel.findOne({ leadId: lead._id, isInitial: true }).exec();
    if (existing) throw new ConflictException('This lead already has an initial application');
    try {
      return await new this.appModel({
        leadId: lead._id,
        schoolId: lead.schoolId,
        employeeId: targetEmployeeId,
        applicationRef: appRef(),
        course: dto.course,
        institution: dto.institution,
        notes: dto.notes,
        totalFee: dto.totalFee ?? 0,
        paidAmount: 0,
        feeStatus: FeeStatus.UNPAID,
        academicYear: dto.academicYear,
        status: ApplicationStatus.DRAFT,
        isInitial: true,
        createdBy: uid(user),
      }).save();
    } catch (err: any) {
      if (err.code === 11000) throw new ConflictException('Duplicate application for this lead');
      throw err;
    }
  }

  async findAll(
    user: User,
    params: {
      status?: ApplicationStatus;
      employeeId?: string;
      leadId?: string;
      schoolId?: string;
      skip?: number;
      limit?: number;
    } = {},
  ) {
    const query: any = {};
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: uid(user),
          allocationModel: this.allocationModel,
          hasDirectSchoolId: true,
        }),
      );
    } else if (params.employeeId) {
      if (!Types.ObjectId.isValid(params.employeeId))
        throw new BadRequestException('Invalid employeeId');
      query.employeeId = new Types.ObjectId(params.employeeId);
    }
    if (params.status) query.status = params.status;
    if (params.leadId) {
      if (!Types.ObjectId.isValid(params.leadId)) throw new BadRequestException('Invalid leadId');
      query.leadId = new Types.ObjectId(params.leadId);
    }
    if (params.schoolId) {
      if (!Types.ObjectId.isValid(params.schoolId))
        throw new BadRequestException('Invalid schoolId');
      query.schoolId = new Types.ObjectId(params.schoolId);
    }
    const skip = Math.max(0, params.skip ?? 0);
    const limit = Math.min(200, Math.max(1, params.limit ?? 50));
    const [docs, total, activeSchoolIds] = await Promise.all([
      this.appModel
        .find(query)
        .sort({ createdAt: -1 })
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
      this.appModel.countDocuments(query).exec(),
      !isManager(user)
        ? getActiveSchoolIdSet(this.allocationModel, uid(user))
        : Promise.resolve(null),
    ]);
    return { data: withReadOnlyFlag(docs, user, activeSchoolIds), total };
  }

  async findById(id: string, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid application ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: uid(user),
          allocationModel: this.allocationModel,
          hasDirectSchoolId: true,
        }),
      );
    }
    const app = await this.appModel
      .findOne(query)
      .populate({
        path: 'leadId',
        select: 'name phone schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email')
      .populate('createdBy', 'name email')
      .exec();
    if (!app) throw new NotFoundException('Application not found');
    if (!isManager(user)) {
      const activeSchoolIds = await getActiveSchoolIdSet(this.allocationModel, uid(user));
      const plain =
        typeof (app as any).toObject === 'function' ? (app as any).toObject() : { ...app };
      return { ...plain, readOnly: isDocReadOnly(plain, user, activeSchoolIds) };
    }
    return app;
  }

  async findByLead(leadId: string, user: User) {
    if (!Types.ObjectId.isValid(leadId)) throw new BadRequestException('Invalid leadId');
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead || !lead.isActive) throw new NotFoundException('Lead not found');

    if (!isManager(user)) {
      const allocated = await this.allocationModel.exists({
        employeeId: uid(user),
        schoolId: lead.schoolId,
        isActive: true,
      });
      if (!allocated) {
        const histApps = await this.appModel
          .find({ leadId: lead._id, ...buildEmployeeHistoryQuery(uid(user)) })
          .sort({ createdAt: -1 })
          .populate('employeeId', 'name email')
          .exec();
        if (histApps.length === 0) {
          throw new ForbiddenException('No active allocation for this school');
        }
        return histApps.map((doc: any) => ({
          ...(typeof doc.toObject === 'function' ? doc.toObject() : { ...doc }),
          readOnly: true,
        }));
      }
      const apps = await this.appModel
        .find({ leadId: lead._id })
        .sort({ createdAt: -1 })
        .populate('employeeId', 'name email')
        .exec();
      const activeSchoolIds = await getActiveSchoolIdSet(this.allocationModel, uid(user));
      return withReadOnlyFlag(apps, user, activeSchoolIds);
    }

    return this.appModel
      .find({ leadId: lead._id })
      .sort({ createdAt: -1 })
      .populate('employeeId', 'name email')
      .exec();
  }

  async update(id: string, dto: UpdateApplicationDto, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid application ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: uid(user),
          allocationModel: this.allocationModel,
          hasDirectSchoolId: true,
        }),
      );
    }
    const app = await this.appModel.findOne(query).exec();
    if (!app) throw new NotFoundException('Application not found');
    await assertEmployeeCanMutate({
      doc: app,
      user,
      allocationModel: this.allocationModel,
      schoolId: app.schoolId,
    });

    const fields: any = {};
    if (dto.status !== undefined) {
      const allowed: Record<ApplicationStatus, ApplicationStatus[]> = {
        [ApplicationStatus.DRAFT]: [ApplicationStatus.SUBMITTED, ApplicationStatus.WITHDRAWN],
        [ApplicationStatus.SUBMITTED]: [
          ApplicationStatus.UNDER_REVIEW,
          ApplicationStatus.WITHDRAWN,
        ],
        [ApplicationStatus.UNDER_REVIEW]: [ApplicationStatus.APPROVED, ApplicationStatus.REJECTED],
        [ApplicationStatus.APPROVED]: [],
        [ApplicationStatus.REJECTED]: [],
        [ApplicationStatus.WITHDRAWN]: [],
      };
      if (!isManager(user)) {
        if (![ApplicationStatus.SUBMITTED, ApplicationStatus.WITHDRAWN].includes(dto.status)) {
          throw new ForbiddenException('Employees can only submit or withdraw applications');
        }
      }
      if (!allowed[app.status].includes(dto.status)) {
        throw new BadRequestException(`Cannot transition from ${app.status} to ${dto.status}`);
      }
      fields.status = dto.status;
      if (dto.status === ApplicationStatus.APPROVED && !app.admissionDate && !dto.admissionDate) {
        fields.admissionDate = new Date();
      }
    }
    if (dto.notes !== undefined) fields.notes = dto.notes;
    if (dto.institution !== undefined) fields.institution = dto.institution;
    if (dto.academicYear !== undefined) fields.academicYear = dto.academicYear;

    if (
      dto.totalFee !== undefined ||
      dto.feeStatus !== undefined ||
      dto.admissionNumber !== undefined ||
      dto.admissionDate !== undefined
    ) {
      if (!isManager(user)) {
        throw new ForbiddenException('Only managers can modify fee or admission fields');
      }
      if (dto.totalFee !== undefined) fields.totalFee = dto.totalFee;
      if (dto.admissionNumber !== undefined) fields.admissionNumber = dto.admissionNumber;
      if (dto.admissionDate !== undefined) fields.admissionDate = new Date(dto.admissionDate);

      if (dto.feeStatus !== undefined) {
        fields.feeStatus = dto.feeStatus;
      } else if (dto.totalFee !== undefined) {
        fields.feeStatus = computeFeeStatus(dto.totalFee, app.paidAmount ?? 0, app.feeStatus);
      }
    }

    return this.appModel
      .findByIdAndUpdate(id, { $set: fields }, { new: true, runValidators: true })
      .populate('employeeId', 'name email')
      .exec();
  }

  async recordPayment(id: string, dto: RecordPaymentDto, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid application ID');
    const query: any = { _id: id };
    if (!isManager(user)) {
      Object.assign(
        query,
        await buildSharedAccessQuery({
          uid: uid(user),
          allocationModel: this.allocationModel,
          hasDirectSchoolId: true,
        }),
      );
    }
    const app = await this.appModel.findOne(query).exec();
    if (!app) throw new NotFoundException('Application not found');
    await assertEmployeeCanMutate({
      doc: app,
      user,
      allocationModel: this.allocationModel,
      schoolId: app.schoolId,
    });

    const payment = {
      amount: dto.amount,
      paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
      method: dto.method,
      reference: dto.reference,
      note: dto.note,
      recordedBy: uid(user),
    };

    const nextPaid = (app.paidAmount ?? 0) + dto.amount;
    const nextFeeStatus = computeFeeStatus(
      app.totalFee ?? 0,
      nextPaid,
      app.feeStatus === FeeStatus.WAIVED ? FeeStatus.UNPAID : app.feeStatus,
    );

    return this.appModel
      .findByIdAndUpdate(
        id,
        {
          $push: { payments: payment },
          $set: { paidAmount: nextPaid, feeStatus: nextFeeStatus },
        },
        { new: true, runValidators: true },
      )
      .populate({
        path: 'leadId',
        select: 'name phone schoolId',
        populate: { path: 'schoolId', select: 'name code' },
      })
      .populate('employeeId', 'name email')
      .exec();
  }

  async summary(user: User) {
    const match = isManager(user) ? {} : { employeeId: uid(user) };
    const [statusCounts, feeAgg] = await Promise.all([
      this.appModel
        .aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }])
        .exec(),
      this.appModel
        .aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              totalFee: { $sum: { $ifNull: ['$totalFee', 0] } },
              totalPaid: { $sum: { $ifNull: ['$paidAmount', 0] } },
              paidCount: {
                $sum: { $cond: [{ $eq: ['$feeStatus', FeeStatus.PAID] }, 1, 0] },
              },
              partialCount: {
                $sum: { $cond: [{ $eq: ['$feeStatus', FeeStatus.PARTIAL] }, 1, 0] },
              },
              unpaidCount: {
                $sum: {
                  $cond: [{ $in: ['$feeStatus', [FeeStatus.UNPAID, null]] }, 1, 0],
                },
              },
            },
          },
        ])
        .exec(),
    ]);
    const counts = Object.fromEntries(statusCounts.map((r: any) => [r._id, r.count]));
    const feeRow = feeAgg?.[0] ?? {};
    const totalFee = feeRow.totalFee ?? 0;
    const totalPaid = feeRow.totalPaid ?? 0;
    const feeTotals = {
      totalFee,
      totalPaid,
      totalPending: Math.max(0, totalFee - totalPaid),
      paidCount: feeRow.paidCount ?? 0,
      partialCount: feeRow.partialCount ?? 0,
      unpaidCount: feeRow.unpaidCount ?? 0,
    };
    const pendingRequests = isManager(user)
      ? await this.requestModel.countDocuments({ status: SecondRequestStatus.PENDING }).exec()
      : await this.requestModel
          .countDocuments({ requestedBy: uid(user), status: SecondRequestStatus.PENDING })
          .exec();
    return { counts, pendingRequests, feeTotals };
  }

  // ── Second application requests ────────────────────────────────────────────

  async submitSecondRequest(dto: CreateSecondRequestDto, user: User) {
    if (isManager(user))
      throw new ForbiddenException('Only employees can submit second-application requests');
    await this.accessibleLead(dto.leadId, user);
    if (!Types.ObjectId.isValid(dto.existingApplicationId))
      throw new BadRequestException('Invalid existingApplicationId');
    const existingApp = await this.appModel.findById(dto.existingApplicationId).exec();
    if (!existingApp || existingApp.leadId.toString() !== dto.leadId)
      throw new BadRequestException('Existing application not found for this lead');
    const pending = await this.requestModel
      .findOne({ leadId: new Types.ObjectId(dto.leadId), status: SecondRequestStatus.PENDING })
      .exec();
    if (pending)
      throw new ConflictException(
        'A pending second-application request already exists for this lead',
      );
    return new this.requestModel({
      leadId: new Types.ObjectId(dto.leadId),
      existingApplicationId: new Types.ObjectId(dto.existingApplicationId),
      requestedBy: uid(user),
      requestedCourse: dto.requestedCourse,
      requestedInstitution: dto.requestedInstitution,
      reason: dto.reason,
      status: SecondRequestStatus.PENDING,
    }).save();
  }

  async listRequests(
    user: User,
    params: { status?: SecondRequestStatus; skip?: number; limit?: number } = {},
  ) {
    const query: any = {};
    if (!isManager(user)) Object.assign(query, buildSecondRequestHistoryQuery(uid(user)));
    if (params.status) query.status = params.status;
    const skip = Math.max(0, params.skip ?? 0);
    const limit = Math.min(200, Math.max(1, params.limit ?? 50));
    const [docs, total, activeSchoolIds] = await Promise.all([
      this.requestModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({ path: 'leadId', select: 'name phone schoolId' })
        .populate('requestedBy', 'name email')
        .populate('reviewedBy', 'name email')
        .exec(),
      this.requestModel.countDocuments(query).exec(),
      !isManager(user)
        ? getActiveSchoolIdSet(this.allocationModel, uid(user))
        : Promise.resolve(null),
    ]);
    return { data: withReadOnlyFlag(docs, user, activeSchoolIds), total };
  }

  async getRequestById(id: string, user: User) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid request ID');
    const query: any = { _id: id };
    if (!isManager(user)) Object.assign(query, buildSecondRequestHistoryQuery(uid(user)));
    const req = await this.requestModel
      .findOne(query)
      .populate({ path: 'leadId', select: 'name phone' })
      .populate('requestedBy', 'name email')
      .populate('reviewedBy', 'name email')
      .exec();
    if (!req) throw new NotFoundException('Request not found');
    return req;
  }

  async approveRequest(id: string, dto: ReviewSecondRequestDto, user: User) {
    if (!isManager(user)) throw new ForbiddenException('Only managers can approve requests');
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid request ID');
    // Atomic update: only succeeds if still PENDING
    const req = await this.requestModel
      .findOneAndUpdate(
        { _id: id, status: SecondRequestStatus.PENDING },
        {
          $set: {
            status: SecondRequestStatus.APPROVED,
            reviewedBy: uid(user),
            reviewedAt: new Date(),
            decisionNote: dto.decisionNote,
          },
        },
        { new: true },
      )
      .exec();
    if (!req) throw new NotFoundException('Request not found or already processed');
    // Idempotent: skip if already has resulting app
    if (req.resultingApplicationId) return req;
    const lead = await this.leadModel.findById(req.leadId).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    const newApp = await new this.appModel({
      leadId: req.leadId,
      schoolId: lead.schoolId,
      employeeId: req.requestedBy,
      applicationRef: appRef(),
      course: req.requestedCourse,
      institution: req.requestedInstitution,
      status: ApplicationStatus.DRAFT,
      isInitial: false,
      approvedRequestId: req._id,
      createdBy: uid(user),
    }).save();
    await this.requestModel
      .findByIdAndUpdate(id, { $set: { resultingApplicationId: newApp._id } })
      .exec();
    return this.requestModel.findById(id).populate('requestedBy', 'name email').exec();
  }

  async rejectRequest(id: string, dto: ReviewSecondRequestDto, user: User) {
    if (!isManager(user)) throw new ForbiddenException('Only managers can reject requests');
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid request ID');
    const req = await this.requestModel
      .findOneAndUpdate(
        { _id: id, status: SecondRequestStatus.PENDING },
        {
          $set: {
            status: SecondRequestStatus.REJECTED,
            reviewedBy: uid(user),
            reviewedAt: new Date(),
            decisionNote: dto.decisionNote,
          },
        },
        { new: true },
      )
      .exec();
    if (!req) throw new NotFoundException('Request not found or already processed');
    return req;
  }
}
