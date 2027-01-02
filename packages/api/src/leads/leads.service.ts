import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Lead } from './schemas/lead.schema';
import { GuardianPhone } from './schemas/guardian-phone.schema';
import { CallActivity, CallOutcome } from './schemas/call-activity.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { FollowUp, FollowUpStatus } from '../follow-ups/schemas/follow-up.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import { HomeVisit } from '../home-visits/schemas/home-visit.schema';
import { CollegeVisit } from '../college-visits/schemas/college-visit.schema';
import { Application } from '../applications/schemas/application.schema';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { CreateCallDto } from './dto/create-call.dto';
import { normalizePhone, normalizeStudentName } from '../common/phone.util';
import { buildEmployeeHistoryQuery, extractObjectIdString } from '../common/employee-access.util';

@Injectable()
export class LeadsService implements OnModuleInit {
  private readonly logger = new Logger(LeadsService.name);

  constructor(
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(GuardianPhone.name) private guardianPhoneModel: Model<GuardianPhone>,
    @InjectModel(CallActivity.name) private callModel: Model<CallActivity>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
    @Optional() @InjectModel(Meeting.name) private meetingModel?: Model<Meeting>,
    @Optional() @InjectModel(HomeVisit.name) private homeVisitModel?: Model<HomeVisit>,
    @Optional() @InjectModel(CollegeVisit.name) private collegeVisitModel?: Model<CollegeVisit>,
    @Optional() @InjectModel(Application.name) private applicationModel?: Model<Application>,
  ) {}

  async onModuleInit() {
    // Safe migration: drop obsolete unique index { schoolId: 1, phone: 1 } if present
    try {
      if (this.guardianPhoneModel.collection?.indexes) {
        const indexes = await this.guardianPhoneModel.collection.indexes();
        if (indexes.some((idx) => idx.name === 'schoolId_1_phone_1')) {
          await this.guardianPhoneModel.collection.dropIndex('schoolId_1_phone_1');
          this.logger.log('Dropped obsolete index schoolId_1_phone_1 from GuardianPhone');
        }
      }
    } catch {
      // Offline/unit-test environment or collection not created yet
    }

    // Safe backfill of active leads into composite GuardianPhone collection:
    // Duplicate composite key: schoolId + normalizedName + primary phone
    try {
      const leads = await this.leadModel
        .find({
          isActive: true,
          phone: { $exists: true, $ne: null },
        })
        .select('_id schoolId name phone')
        .lean()
        .exec();

      for (const l of leads) {
        const normName = normalizeStudentName(l.name);
        const p1 = normalizePhone(l.phone);
        if (!normName || !p1) continue;

        try {
          await this.guardianPhoneModel.updateOne(
            { schoolId: l.schoolId, normalizedName: normName, phone: p1 },
            {
              $setOnInsert: {
                schoolId: l.schoolId,
                normalizedName: normName,
                phone: p1,
                leadId: l._id,
              },
            },
            { upsert: true },
          );
        } catch (err: any) {
          if (err.code === 11000) {
            this.logger.warn(
              `Existing composite duplicate detected in database: School ${l.schoolId}, Student "${normName}", Phone ${p1} (Lead ${l._id}). Preserving lead data without duplicate identity overwrite.`,
            );
          }
        }
      }
    } catch {
      // Offline/unit-test environment
    }
  }

  // ── Authorization helper ─────────────────────────────────────────────────────

  /** Returns the active allocated schoolIds for an employee. */
  async getEmployeeSchoolIds(employeeId: string): Promise<string[]> {
    const allocs = await this.allocationModel
      .find({ employeeId: new Types.ObjectId(employeeId), isActive: true })
      .select('schoolId')
      .lean()
      .exec();
    return allocs.map((a) => (a.schoolId as Types.ObjectId).toString());
  }

  /** Throws ForbiddenException if employeeId does not have active access to schoolId. */
  async assertEmployeeAccessToSchool(employeeId: string, schoolId: string): Promise<void> {
    const has = await this.allocationModel.exists({
      employeeId: new Types.ObjectId(employeeId),
      schoolId: new Types.ObjectId(schoolId),
      isActive: true,
    });
    if (!has) throw new ForbiddenException('No active allocation for this school');
  }

  /** Returns leadIds for which the employee has historical records they made/handled. */
  async getHistoricalLeadIds(employeeId: string): Promise<string[]> {
    const uid = new Types.ObjectId(employeeId);
    const historyQuery = buildEmployeeHistoryQuery(uid);

    const distinctCalls: Array<Promise<any[]>> = [
      typeof this.callModel?.distinct === 'function'
        ? this.callModel.distinct('leadId', { employeeId: uid }).exec()
        : Promise.resolve([]),
      typeof this.followUpModel?.distinct === 'function'
        ? this.followUpModel.distinct('leadId', historyQuery).exec()
        : Promise.resolve([]),
      typeof this.meetingModel?.distinct === 'function'
        ? this.meetingModel.distinct('leadId', historyQuery).exec()
        : Promise.resolve([]),
      typeof this.homeVisitModel?.distinct === 'function'
        ? this.homeVisitModel.distinct('leadId', historyQuery).exec()
        : Promise.resolve([]),
      typeof this.collegeVisitModel?.distinct === 'function'
        ? this.collegeVisitModel.distinct('leadId', historyQuery).exec()
        : Promise.resolve([]),
      typeof this.applicationModel?.distinct === 'function'
        ? this.applicationModel.distinct('leadId', historyQuery).exec()
        : Promise.resolve([]),
    ];

    const results = await Promise.all(distinctCalls);
    const set = new Set<string>();
    for (const list of results) {
      for (const id of list ?? []) {
        if (id) set.add(id.toString());
      }
    }
    return Array.from(set);
  }

  /** Checks whether an employee has at least one historical record they created/handled on this lead. */
  async hasHistoricalAccessToLead(employeeId: string, leadId: string): Promise<boolean> {
    const uid = new Types.ObjectId(employeeId);
    const leadOid = new Types.ObjectId(leadId);
    const historyQuery = { leadId: leadOid, ...buildEmployeeHistoryQuery(uid) };

    const checks: Array<Promise<any>> = [
      typeof this.callModel?.exists === 'function'
        ? this.callModel.exists({ leadId: leadOid, employeeId: uid })
        : Promise.resolve(null),
      typeof this.followUpModel?.exists === 'function'
        ? this.followUpModel.exists(historyQuery)
        : Promise.resolve(null),
      typeof this.meetingModel?.exists === 'function'
        ? this.meetingModel.exists(historyQuery)
        : Promise.resolve(null),
      typeof this.homeVisitModel?.exists === 'function'
        ? this.homeVisitModel.exists(historyQuery)
        : Promise.resolve(null),
      typeof this.collegeVisitModel?.exists === 'function'
        ? this.collegeVisitModel.exists(historyQuery)
        : Promise.resolve(null),
      typeof this.applicationModel?.exists === 'function'
        ? this.applicationModel.exists(historyQuery)
        : Promise.resolve(null),
    ];

    const hits = await Promise.all(checks);
    return hits.some(Boolean);
  }

  // ── Leads ────────────────────────────────────────────────────────────────────

  async create(dto: CreateLeadDto): Promise<Lead> {
    const schoolOid = new Types.ObjectId(dto.schoolId);
    const normName = normalizeStudentName(dto.name);
    const p1 = normalizePhone(dto.phone);

    // Pre-check for duplicate student enquiry (same school + normalized student name + primary phone)
    if (normName && p1) {
      const existing = await this.guardianPhoneModel
        .findOne({
          schoolId: schoolOid,
          normalizedName: normName,
          phone: p1,
        })
        .exec();
      if (existing) {
        throw new ConflictException(
          'A student with this name and primary phone number already exists at this school',
        );
      }
    }

    const lead = new this.leadModel({
      ...dto,
      schoolId: schoolOid,
    });

    try {
      await lead.save();
    } catch (err: any) {
      if (err.code === 11000) {
        throw new ConflictException(
          'A student with this name and primary phone number already exists at this school',
        );
      }
      throw err;
    }

    // Register primary guardian phone composite identity with database-enforced unique index
    if (normName && p1) {
      try {
        await new this.guardianPhoneModel({
          schoolId: schoolOid,
          normalizedName: normName,
          phone: p1,
          leadId: lead._id,
        }).save();
      } catch (err: any) {
        // Compensating rollback: remove lead to prevent orphaned record
        await this.leadModel.findByIdAndDelete(lead._id).exec();
        if (err.code === 11000) {
          throw new ConflictException(
            'A student with this name and primary phone number already exists at this school',
          );
        }
        throw err;
      }
    }

    return lead;
  }

  async findAll(
    skip = 0,
    limit = 50,
    schoolId?: string,
    search?: string,
    allowedSchoolIds?: string[], // undefined = no filter (admin); [] = no access
    historicalLeadIds?: string[],
  ): Promise<{ data: Array<Record<string, any>>; total: number }> {
    const limit_ = Math.min(limit, 200); // ponytail: hard cap
    const query: any = {};

    if (search) {
      query.$text = { $search: search };
    }

    if (allowedSchoolIds !== undefined) {
      const allowed = allowedSchoolIds.map((id) => new Types.ObjectId(id));
      const histOids = (historicalLeadIds ?? [])
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));

      const visibilityFilter =
        histOids.length > 0
          ? { $or: [{ schoolId: { $in: allowed } }, { _id: { $in: histOids } }] }
          : null;

      if (schoolId && visibilityFilter) {
        query.$and = [{ schoolId: new Types.ObjectId(schoolId) }, visibilityFilter];
      } else if (visibilityFilter) {
        query.$or = visibilityFilter.$or;
      } else if (schoolId) {
        query.schoolId = { $in: allowed, $eq: new Types.ObjectId(schoolId) };
      } else {
        query.schoolId = { $in: allowed };
      }
    } else if (schoolId) {
      query.schoolId = new Types.ObjectId(schoolId);
    }

    const [docs, total] = await Promise.all([
      this.leadModel.find(query).skip(skip).limit(limit_).populate('schoolId', 'name code').exec(),
      this.leadModel.countDocuments(query).exec(),
    ]);

    const leadIds = docs.map((d) => d._id);
    const latestCalls =
      leadIds.length > 0 && typeof this.callModel.aggregate === 'function'
        ? await this.callModel
          .aggregate([
            { $match: { leadId: { $in: leadIds } } },
            { $sort: { callNumber: -1, calledAt: -1 } },
            {
              $group: {
                _id: '$leadId',
                outcome: { $first: '$outcome' },
                calledAt: { $first: '$calledAt' },
                callCount: { $sum: 1 },
              },
            },
          ])
          .exec()
        : [];

    const outcomeMap = new Map<
      string,
      { outcome: CallOutcome; calledAt: Date; callCount: number }
    >();
    for (const c of latestCalls) {
      outcomeMap.set(c._id.toString(), {
        outcome: c.outcome,
        calledAt: c.calledAt,
        callCount: c.callCount,
      });
    }

    const allowedSet = allowedSchoolIds !== undefined ? new Set(allowedSchoolIds) : null;

    const data = docs.map((doc) => {
      const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
      const callInfo = outcomeMap.get((doc._id as Types.ObjectId).toString());
      const docSchoolId = extractObjectIdString(plain.schoolId);
      const readOnly = allowedSet !== null ? !allowedSet.has(docSchoolId) : false;
      return {
        ...plain,
        latestOutcome: callInfo?.outcome ?? null,
        lastCalledAt: callInfo?.calledAt ?? null,
        callCount: callInfo?.callCount ?? 0,
        readOnly,
      };
    });

    return { data, total };
  }

  async findById(id: string): Promise<Lead> {
    const lead = await this.leadModel
      .findById(id)
      .populate('schoolId', 'name code city isActive')
      .exec();
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async update(id: string, dto: UpdateLeadDto): Promise<Lead> {
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Lead not found');

    const targetSchoolId = dto.schoolId
      ? new Types.ObjectId(dto.schoolId)
      : (lead.schoolId as Types.ObjectId);
    const targetName = dto.name !== undefined ? dto.name : lead.name;
    const targetPhone = dto.phone !== undefined ? dto.phone : lead.phone;
    const targetIsActive = dto.isActive !== undefined ? dto.isActive : lead.isActive;

    const normName = normalizeStudentName(targetName);
    const p1 = normalizePhone(targetPhone);

    const isDeactivating = lead.isActive && targetIsActive === false;
    const isReactivating = !lead.isActive && targetIsActive === true;
    const identityChanged =
      dto.name !== undefined || dto.phone !== undefined || dto.schoolId !== undefined;

    // 1. Deactivation: remove duplicate identity so it does not block future valid enquiries
    if (isDeactivating) {
      await this.guardianPhoneModel.deleteMany({ leadId: lead._id }).exec();
    }

    // 2. Reactivation: ensure no other active student conflicts before restoring identity
    else if (isReactivating) {
      if (normName && p1) {
        const conflicting = await this.guardianPhoneModel
          .findOne({
            schoolId: targetSchoolId,
            normalizedName: normName,
            phone: p1,
            leadId: { $ne: lead._id },
          })
          .exec();
        if (conflicting) {
          throw new ConflictException(
            'Cannot reactivate lead: another active student with this name and primary phone number already exists at this school',
          );
        }
        try {
          await this.guardianPhoneModel.updateOne(
            { leadId: lead._id },
            {
              $set: {
                schoolId: targetSchoolId,
                normalizedName: normName,
                phone: p1,
                leadId: lead._id,
              },
            },
            { upsert: true },
          );
        } catch (err: any) {
          if (err.code === 11000) {
            throw new ConflictException(
              'Cannot reactivate lead: another active student with this name and primary phone number already exists at this school',
            );
          }
          throw err;
        }
      }
    }

    // 3. Active lead updated with new identity (school, name, or primary phone changed)
    else if (targetIsActive && identityChanged) {
      if (normName && p1) {
        const conflicting = await this.guardianPhoneModel
          .findOne({
            schoolId: targetSchoolId,
            normalizedName: normName,
            phone: p1,
            leadId: { $ne: lead._id },
          })
          .exec();
        if (conflicting) {
          throw new ConflictException(
            'A student with this name and primary phone number already exists at this school',
          );
        }

        try {
          await this.guardianPhoneModel.deleteMany({ leadId: lead._id }).exec();
          await new this.guardianPhoneModel({
            schoolId: targetSchoolId,
            normalizedName: normName,
            phone: p1,
            leadId: lead._id,
          }).save();
        } catch (err: any) {
          if (err.code === 11000) {
            throw new ConflictException(
              'A student with this name and primary phone number already exists at this school',
            );
          }
          throw err;
        }
      } else {
        // If primary phone or name was cleared, remove identity
        await this.guardianPhoneModel.deleteMany({ leadId: lead._id }).exec();
      }
    }

    // Note: Updating Phone No. 2 (dto.phone2) does NOT affect the primary-phone duplicate identity.
    Object.assign(lead, dto);
    return lead.save();
  }

  async delete(id: string): Promise<Lead> {
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    lead.isActive = false;
    await this.guardianPhoneModel.deleteMany({ leadId: lead._id }).exec();
    return lead.save();
  }

  // ── Calls ────────────────────────────────────────────────────────────────────

  async createCall(leadId: string, employeeId: string, dto: CreateCallDto): Promise<CallActivity> {
    // Backend cross-field validation: NOT_INTERESTED requires reason + note
    CreateCallDto.validateOutcomeFields(dto);

    const leadOid = new Types.ObjectId(leadId);
    const empOid = new Types.ObjectId(employeeId);

    // Retry up to 5 times on duplicate callNumber (concurrent inserts).
    // The unique (leadId, callNumber) index is the safety net; count+1 is a
    // best-effort start. In practice concurrency is very low for a single lead,
    // so retry count > 1 is rare.
    // ponytail: up to 5 retries; use a DB-level atomic counter if this CRM
    //           scales to concurrent multi-employee calling on the same lead.
    for (let attempt = 1; attempt <= 5; attempt++) {
      const count = await this.callModel.countDocuments({ leadId: leadOid });
      const callNumber = count + 1;

      try {
        const savedCall = await new this.callModel({
          leadId: leadOid,
          employeeId: empOid,
          callNumber,
          calledAt: new Date(),
          outcome: dto.outcome,
          reason: dto.reason,
          note: dto.note,
        }).save();

        // Business rule — Mandatory follow-up for INTERESTED calls:
        if (dto.outcome === CallOutcome.INTERESTED) {
          try {
            await new this.followUpModel({
              leadId: leadOid,
              callActivityId: savedCall._id,
              employeeId: empOid,
              createdBy: empOid,
              scheduledAt: new Date(dto.followUpDate!),
              note: dto.followUpNote,
              status: FollowUpStatus.PENDING,
            }).save();
          } catch (followUpErr) {
            // Compensating action: roll back the call activity so an INTERESTED call is never saved without its follow-up
            await this.callModel.findByIdAndDelete(savedCall._id).exec();
            throw followUpErr;
          }
        }

        return savedCall;
      } catch (err: any) {
        if (err.code === 11000 && attempt < 5) {
          // Another request won the race for this callNumber — retry with fresh count
          continue;
        }
        throw err;
      }
    }

    // Unreachable in normal operation; satisfies TypeScript return path
    throw new Error('Failed to assign call number after retries');
  }

  async getCallHistory(leadId: string, onlyEmployeeId?: string): Promise<CallActivity[]> {
    const query: any = { leadId: new Types.ObjectId(leadId) };
    if (onlyEmployeeId) {
      query.employeeId = new Types.ObjectId(onlyEmployeeId);
    }
    return this.callModel
      .find(query)
      .populate('employeeId', 'name email')
      .sort({ callNumber: -1, calledAt: -1 })
      .exec();
  }
}
