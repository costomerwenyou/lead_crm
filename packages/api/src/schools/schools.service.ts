import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { School, SchoolContactPerson } from './schemas/school.schema';
import { SchoolAllocation } from './schemas/school-allocation.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { FollowUp } from '../follow-ups/schemas/follow-up.schema';
import { Meeting } from '../meetings/schemas/meeting.schema';
import { HomeVisit } from '../home-visits/schemas/home-visit.schema';
import { CollegeVisit } from '../college-visits/schemas/college-visit.schema';
import { Application } from '../applications/schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondRequestStatus,
} from '../applications/schemas/second-application-request.schema';
import { CreateSchoolDto } from './dto/create-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';

function normalizeContacts(
  contactPersons?: SchoolContactPerson[],
  contactPerson?: string,
  contactPhone?: string,
): { contactPersons: SchoolContactPerson[]; contactPerson?: string; contactPhone?: string } {
  if (Array.isArray(contactPersons)) {
    const cleaned = contactPersons
      .map((c) => ({ name: (c.name ?? '').trim(), phone: (c.phone ?? '').trim() }))
      .filter((c) => c.name.length > 0 || c.phone.length > 0);
    return {
      contactPersons: cleaned,
      contactPerson: cleaned[0]?.name,
      contactPhone: cleaned[0]?.phone,
    };
  }
  if (contactPerson?.trim()) {
    const cleaned = [{ name: contactPerson.trim(), phone: (contactPhone ?? '').trim() }];
    return {
      contactPersons: cleaned,
      contactPerson: cleaned[0].name,
      contactPhone: cleaned[0].phone,
    };
  }
  return { contactPersons: [], contactPerson, contactPhone };
}

function hydrateSchool(doc: any): Record<string, any> {
  const plain = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  const contacts: SchoolContactPerson[] =
    Array.isArray(plain.contactPersons) && plain.contactPersons.length > 0
      ? plain.contactPersons
      : plain.contactPerson
        ? [{ name: plain.contactPerson, phone: plain.contactPhone ?? '' }]
        : [];
  return { ...plain, contactPersons: contacts };
}

@Injectable()
export class SchoolsService implements OnModuleInit {
  private readonly logger = new Logger(SchoolsService.name);

  constructor(
    @InjectModel(School.name) private schoolModel: Model<School>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
    @InjectModel(Meeting.name) private meetingModel: Model<Meeting>,
    @InjectModel(HomeVisit.name) private homeVisitModel: Model<HomeVisit>,
    @InjectModel(CollegeVisit.name) private collegeVisitModel: Model<CollegeVisit>,
    @InjectModel(Application.name) private applicationModel: Model<Application>,
    @InjectModel(SecondApplicationRequest.name)
    private secondRequestModel: Model<SecondApplicationRequest>,
  ) {}

  async onModuleInit() {
    // Safe migration: replace legacy School text index if it lacks taluk/code
    try {
      if (this.schoolModel.collection?.indexes) {
        const indexes = await this.schoolModel.collection.indexes();
        const textIdx = indexes.find((idx) => idx.key && idx.key._fts === 'text');
        if (textIdx && textIdx.weights && !('taluk' in textIdx.weights)) {
          await this.schoolModel.collection.dropIndex(textIdx.name!);
          await this.schoolModel.syncIndexes();
          this.logger.log('Recreated School text index to include code and taluk');
        }
      }
    } catch {
      // Offline/unit-test environment
    }

    // Safe migration: ensure at most one active allocation per school before unique index enforcement
    try {
      if (typeof this.allocationModel.aggregate === 'function') {
        const dupes = await this.allocationModel
          .aggregate([
            { $match: { isActive: true } },
            { $sort: { allocatedDate: -1 } },
            { $group: { _id: '$schoolId', ids: { $push: '$_id' }, count: { $sum: 1 } } },
            { $match: { count: { $gt: 1 } } },
          ])
          .exec();
        for (const d of dupes) {
          const [, ...staleIds] = d.ids;
          if (staleIds.length > 0) {
            await this.allocationModel
              .updateMany(
                { _id: { $in: staleIds } },
                { $set: { isActive: false, deallocatedDate: new Date() } },
              )
              .exec();
          }
        }
        await this.allocationModel.syncIndexes();
      }
    } catch {
      // Offline/unit-test environment
    }
  }

  async create(dto: CreateSchoolDto): Promise<School> {
    const normalized = normalizeContacts(dto.contactPersons, dto.contactPerson, dto.contactPhone);
    try {
      return await new this.schoolModel({
        ...dto,
        ...normalized,
      }).save();
    } catch (error: any) {
      if (error.code === 11000) throw new ConflictException('School UDISE code already exists');
      throw error;
    }
  }

  async findAll(
    skip = 0,
    limit = 50,
    search?: string,
    schoolIds?: string[],
  ): Promise<{ data: any[]; total: number }> {
    const limit_ = Math.min(limit, 200); // ponytail: hard cap, lift if needed
    const query: any = {};

    if (search?.trim()) {
      const escaped = search
        .trim()
        .slice(0, 100)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(escaped, 'i');
      query.$or = [
        { name: pattern },
        { code: pattern },
        { taluk: pattern },
        { city: pattern },
        { contactPerson: pattern },
        { 'contactPersons.name': pattern },
        { 'contactPersons.phone': pattern },
      ];
    }

    if (schoolIds) {
      query._id = { $in: schoolIds.map((id) => new Types.ObjectId(id)) };
    }

    const [docs, total] = await Promise.all([
      this.schoolModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit_).exec(),
      this.schoolModel.countDocuments(query).exec(),
    ]);

    const ids = docs.map((d) => d._id);
    const activeAllocs =
      ids.length > 0
        ? await this.allocationModel
            .find({ schoolId: { $in: ids }, isActive: true })
            .populate('employeeId', 'name email role isActive')
            .exec()
        : [];

    const allocBySchool = new Map<string, any>();
    for (const a of activeAllocs) {
      allocBySchool.set((a.schoolId as Types.ObjectId).toString(), a);
    }

    const data = docs.map((doc) => {
      const hydrated = hydrateSchool(doc);
      const alloc = allocBySchool.get((doc._id as Types.ObjectId).toString());
      return {
        ...hydrated,
        assignedEmployee: alloc?.employeeId
          ? {
              _id: alloc.employeeId._id,
              name: alloc.employeeId.name,
              email: alloc.employeeId.email,
              isActive: alloc.employeeId.isActive,
              allocatedDate: alloc.allocatedDate,
            }
          : null,
      };
    });

    return { data, total };
  }

  async findById(id: string): Promise<School> {
    const school = await this.schoolModel.findById(id).exec();
    if (!school) throw new NotFoundException('School not found');
    return school;
  }

  async getDetails(id: string): Promise<Record<string, any>> {
    const school = await this.findById(id);
    const schoolOid = new Types.ObjectId(id);

    const [allocations, leadsCount, applicationsCount] = await Promise.all([
      this.allocationModel
        .find({ schoolId: schoolOid })
        .populate('employeeId', 'name email role isActive')
        .populate('allocatedBy', 'name email')
        .populate('transferredToEmployeeId', 'name email')
        .sort({ allocatedDate: -1 })
        .exec(),
      this.leadModel.countDocuments({ schoolId: schoolOid, isActive: true }).exec(),
      this.applicationModel.countDocuments({ schoolId: schoolOid }).exec(),
    ]);

    const activeAlloc = allocations.find((a) => a.isActive) ?? null;
    const emp = activeAlloc?.employeeId as any;

    return {
      ...hydrateSchool(school),
      assignedEmployee: emp
        ? {
            _id: emp._id,
            name: emp.name,
            email: emp.email,
            isActive: emp.isActive,
            allocatedDate: activeAlloc!.allocatedDate,
          }
        : null,
      allocations,
      stats: {
        leadsCount,
        applicationsCount,
      },
    };
  }

  async update(id: string, dto: UpdateSchoolDto): Promise<School> {
    const updatePayload: Record<string, any> = { ...dto };
    if (dto.contactPersons !== undefined || dto.contactPerson !== undefined) {
      const normalized = normalizeContacts(dto.contactPersons, dto.contactPerson, dto.contactPhone);
      updatePayload.contactPersons = normalized.contactPersons;
      updatePayload.contactPerson = normalized.contactPerson ?? '';
      updatePayload.contactPhone = normalized.contactPhone ?? '';
    }
    if (dto.code !== undefined) {
      updatePayload.code = dto.code.trim().toUpperCase();
    }

    try {
      const school = await this.schoolModel
        .findByIdAndUpdate(id, updatePayload, { new: true, runValidators: true })
        .exec();
      if (!school) throw new NotFoundException('School not found');
      return school;
    } catch (error: any) {
      if (error.code === 11000) throw new ConflictException('School UDISE code already exists');
      throw error;
    }
  }

  // ── Single-Employee Allocation & Data Transfer ──────────────────────────────

  private async transferModelRecords(
    model: Model<any>,
    filter: Record<string, any>,
    employeeField: string,
    newEmployeeOid: Types.ObjectId,
  ): Promise<number> {
    const docs = await model
      .find({ ...filter, [employeeField]: { $ne: newEmployeeOid } })
      .select(`_id ${employeeField}`)
      .lean()
      .exec();

    if (!docs.length) return 0;

    const byOldOwner = new Map<string, Types.ObjectId[]>();
    for (const d of docs) {
      const oldOwner = d[employeeField];
      if (!oldOwner) continue;
      const key = oldOwner.toString();
      const arr = byOldOwner.get(key) ?? [];
      arr.push(d._id as Types.ObjectId);
      byOldOwner.set(key, arr);
    }

    let modified = 0;
    for (const [oldOwnerId, ids] of byOldOwner.entries()) {
      const res = await model
        .updateMany(
          { _id: { $in: ids } },
          {
            $set: { [employeeField]: newEmployeeOid },
            $addToSet: { previousEmployeeIds: new Types.ObjectId(oldOwnerId) },
          },
        )
        .exec();
      modified += res.modifiedCount ?? ids.length;
    }
    return modified;
  }

  /**
   * Transfers all assigned records for a school (with their updated statuses intact)
   * to the newly assigned employee, while preserving `previousEmployeeIds` so old
   * employees retain read-only visibility of the data they made.
   */
  async transferSchoolData(schoolId: string, newEmployeeId: string) {
    const schoolOid = new Types.ObjectId(schoolId);
    const newEmpOid = new Types.ObjectId(newEmployeeId);

    const leads = await this.leadModel.find({ schoolId: schoolOid }).select('_id').lean().exec();
    const leadIds = leads.map((l) => l._id as Types.ObjectId);

    const leadFilter = leadIds.length > 0 ? { leadId: { $in: leadIds } } : null;

    const [followUps, meetings, homeVisits, collegeVisits, applications, secondRequests] =
      await Promise.all([
        leadFilter
          ? this.transferModelRecords(this.followUpModel, leadFilter, 'employeeId', newEmpOid)
          : 0,
        leadFilter
          ? this.transferModelRecords(this.meetingModel, leadFilter, 'employeeId', newEmpOid)
          : 0,
        leadFilter
          ? this.transferModelRecords(this.homeVisitModel, leadFilter, 'employeeId', newEmpOid)
          : 0,
        leadFilter
          ? this.transferModelRecords(this.collegeVisitModel, leadFilter, 'employeeId', newEmpOid)
          : 0,
        this.transferModelRecords(
          this.applicationModel,
          leadFilter ? { $or: [{ schoolId: schoolOid }, leadFilter] } : { schoolId: schoolOid },
          'employeeId',
          newEmpOid,
        ),
        leadFilter
          ? this.transferModelRecords(
              this.secondRequestModel,
              { ...leadFilter, status: SecondRequestStatus.PENDING },
              'requestedBy',
              newEmpOid,
            )
          : 0,
      ]);

    return {
      followUps,
      meetings,
      homeVisits,
      collegeVisits,
      applications,
      secondRequests,
    };
  }

  async allocate(
    schoolId: string,
    employeeId: string,
    allocatedById: string,
  ): Promise<SchoolAllocation> {
    const schoolOid = new Types.ObjectId(schoolId);
    const newEmpOid = new Types.ObjectId(employeeId);

    const activeAlloc = await this.allocationModel
      .findOne({ schoolId: schoolOid, isActive: true })
      .exec();

    if (activeAlloc && activeAlloc.employeeId.toString() === employeeId) {
      throw new ConflictException('Employee already actively allocated to this school');
    }

    // 1-to-1 per school: deactivate any existing active allocation before creating the new one
    if (activeAlloc) {
      await this.allocationModel
        .updateMany(
          { schoolId: schoolOid, isActive: true },
          {
            $set: {
              isActive: false,
              deallocatedDate: new Date(),
              transferredToEmployeeId: newEmpOid,
            },
          },
        )
        .exec();
    }

    const newAlloc = await new this.allocationModel({
      schoolId: schoolOid,
      employeeId: newEmpOid,
      allocatedBy: new Types.ObjectId(allocatedById),
      allocatedDate: new Date(),
      isActive: true,
    }).save();

    // Transfer all existing school data & statuses to the new employee
    await this.transferSchoolData(schoolId, employeeId);

    return newAlloc;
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
        { $set: { isActive: false, deallocatedDate: new Date() } },
      )
      .exec();
    if (!result) throw new NotFoundException('Active allocation not found');
  }

  async getSchoolEmployees(schoolId: string): Promise<SchoolAllocation[]> {
    return this.allocationModel
      .find({ schoolId: new Types.ObjectId(schoolId) })
      .populate('employeeId', 'name email role isActive')
      .populate('transferredToEmployeeId', 'name email')
      .sort({ allocatedDate: -1 })
      .exec();
  }

  async getEmployeeSchools(employeeId: string): Promise<SchoolAllocation[]> {
    return this.allocationModel
      .find({ employeeId: new Types.ObjectId(employeeId), isActive: true })
      .populate('schoolId', 'name code taluk city contactPersons isActive')
      .sort({ allocatedDate: -1 })
      .exec();
  }
}
