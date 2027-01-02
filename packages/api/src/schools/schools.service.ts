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

    // Safe migration: drop legacy 1-to-1 unique index on (schoolId, isActive) so multiple/all employees can share a school
    try {
      if (this.allocationModel.collection?.indexes) {
        const allocIndexes = await this.allocationModel.collection.indexes();
        const legacyUniqueIdx = allocIndexes.find(
          (idx) =>
            idx.unique &&
            idx.key &&
            idx.key.schoolId === 1 &&
            idx.key.isActive === 1 &&
            !('employeeId' in idx.key),
        );
        if (legacyUniqueIdx?.name) {
          await this.allocationModel.collection.dropIndex(legacyUniqueIdx.name);
          this.logger.log('Dropped legacy single-employee SchoolAllocation unique index');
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
            .populate('employeeId', 'name employeeId designation email role isActive')
            .sort({ allocatedDate: -1 })
            .exec()
        : [];

    const allocsBySchool = new Map<string, any[]>();
    for (const a of activeAllocs) {
      const key = (a.schoolId as Types.ObjectId).toString();
      const list = allocsBySchool.get(key) ?? [];
      list.push(a);
      allocsBySchool.set(key, list);
    }

    const data = docs.map((doc) => {
      const hydrated = hydrateSchool(doc);
      const schoolAllocs = allocsBySchool.get((doc._id as Types.ObjectId).toString()) ?? [];
      const assignedEmployees = schoolAllocs
        .filter((a) => a.employeeId)
        .map((a) => ({
          _id: a.employeeId._id,
          employeeId: a.employeeId.employeeId,
          name: a.employeeId.name,
          designation: a.employeeId.designation,
          email: a.employeeId.email,
          isActive: a.employeeId.isActive,
          allocatedDate: a.allocatedDate,
        }));
      return {
        ...hydrated,
        assignedEmployees,
        assignedEmployee: assignedEmployees[0] ?? null,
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
        .populate('employeeId', 'name employeeId designation email role isActive')
        .populate('allocatedBy', 'name employeeId email')
        .populate('transferredToEmployeeId', 'name employeeId email')
        .sort({ allocatedDate: -1 })
        .exec(),
      this.leadModel.countDocuments({ schoolId: schoolOid, isActive: true }).exec(),
      this.applicationModel.countDocuments({ schoolId: schoolOid }).exec(),
    ]);

    const assignedEmployees = allocations
      .filter((a) => a.isActive && a.employeeId)
      .map((a) => {
        const emp = a.employeeId as any;
        return {
          _id: emp._id,
          employeeId: emp.employeeId,
          name: emp.name,
          designation: emp.designation,
          email: emp.email,
          isActive: emp.isActive,
          allocatedDate: a.allocatedDate,
        };
      });

    return {
      ...hydrateSchool(school),
      assignedEmployees,
      assignedEmployee: assignedEmployees[0] ?? null,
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

  // ── Multi-Employee Allocation & Data Transfer ──────────────────────────────

  private async transferModelRecords(
    model: Model<any>,
    filter: Record<string, any>,
    employeeField: string,
    newEmployeeOid: Types.ObjectId,
    onlyFromEmployeeOid?: Types.ObjectId,
  ): Promise<number> {
    const docs = await model
      .find({
        ...filter,
        ...(onlyFromEmployeeOid
          ? { [employeeField]: onlyFromEmployeeOid }
          : { [employeeField]: { $ne: newEmployeeOid } }),
      })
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
  async transferSchoolData(schoolId: string, newEmployeeId: string, fromEmployeeId?: string) {
    const schoolOid = new Types.ObjectId(schoolId);
    const newEmpOid = new Types.ObjectId(newEmployeeId);
    const fromEmpOid = fromEmployeeId ? new Types.ObjectId(fromEmployeeId) : undefined;

    const leads = await this.leadModel.find({ schoolId: schoolOid }).select('_id').lean().exec();
    const leadIds = leads.map((l) => l._id as Types.ObjectId);

    const leadFilter = leadIds.length > 0 ? { leadId: { $in: leadIds } } : null;

    const [followUps, meetings, homeVisits, collegeVisits, applications, secondRequests] =
      await Promise.all([
        leadFilter
          ? this.transferModelRecords(
              this.followUpModel,
              leadFilter,
              'employeeId',
              newEmpOid,
              fromEmpOid,
            )
          : 0,
        leadFilter
          ? this.transferModelRecords(
              this.meetingModel,
              leadFilter,
              'employeeId',
              newEmpOid,
              fromEmpOid,
            )
          : 0,
        leadFilter
          ? this.transferModelRecords(
              this.homeVisitModel,
              leadFilter,
              'employeeId',
              newEmpOid,
              fromEmpOid,
            )
          : 0,
        leadFilter
          ? this.transferModelRecords(
              this.collegeVisitModel,
              leadFilter,
              'employeeId',
              newEmpOid,
              fromEmpOid,
            )
          : 0,
        this.transferModelRecords(
          this.applicationModel,
          leadFilter ? { $or: [{ schoolId: schoolOid }, leadFilter] } : { schoolId: schoolOid },
          'employeeId',
          newEmpOid,
          fromEmpOid,
        ),
        leadFilter
          ? this.transferModelRecords(
              this.secondRequestModel,
              { ...leadFilter, status: SecondRequestStatus.PENDING },
              'requestedBy',
              newEmpOid,
              fromEmpOid,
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

    const existing = await this.allocationModel
      .findOne({ schoolId: schoolOid, employeeId: newEmpOid, isActive: true })
      .exec();

    if (existing) {
      throw new ConflictException('Employee already actively allocated to this school');
    }

    return new this.allocationModel({
      schoolId: schoolOid,
      employeeId: newEmpOid,
      allocatedBy: new Types.ObjectId(allocatedById),
      allocatedDate: new Date(),
      isActive: true,
    }).save();
  }

  async allocateAll(
    schoolId: string,
    employeeIds: string[],
    allocatedById: string,
  ): Promise<{ assignedCount: number; alreadyAssignedCount: number; totalActiveOnSchool: number }> {
    const schoolOid = new Types.ObjectId(schoolId);
    const allocatedByOid = new Types.ObjectId(allocatedById);

    const activeAllocs = await this.allocationModel
      .find({ schoolId: schoolOid, isActive: true })
      .select('employeeId')
      .lean()
      .exec();

    const activeSet = new Set(activeAllocs.map((a) => (a.employeeId as Types.ObjectId).toString()));
    const toAssign = Array.from(new Set(employeeIds)).filter((id) => !activeSet.has(id));
    const alreadyAssignedCount = employeeIds.length - toAssign.length;

    const now = new Date();
    for (const empId of toAssign) {
      await new this.allocationModel({
        schoolId: schoolOid,
        employeeId: new Types.ObjectId(empId),
        allocatedBy: allocatedByOid,
        allocatedDate: now,
        isActive: true,
      }).save();
    }

    return {
      assignedCount: toAssign.length,
      alreadyAssignedCount,
      totalActiveOnSchool: activeSet.size + toAssign.length,
    };
  }

  async reassignEmployee(
    schoolId: string,
    fromEmployeeId: string,
    toEmployeeId: string,
    allocatedById: string,
  ): Promise<{ message: string }> {
    const schoolOid = new Types.ObjectId(schoolId);
    const fromEmpOid = new Types.ObjectId(fromEmployeeId);
    const toEmpOid = new Types.ObjectId(toEmployeeId);

    if (fromEmployeeId === toEmployeeId) {
      throw new ConflictException('Source and target employees must be different');
    }

    await this.allocationModel
      .updateMany(
        { schoolId: schoolOid, employeeId: fromEmpOid, isActive: true },
        {
          $set: {
            isActive: false,
            deallocatedDate: new Date(),
            transferredToEmployeeId: toEmpOid,
          },
        },
      )
      .exec();

    const existingTarget = await this.allocationModel
      .findOne({ schoolId: schoolOid, employeeId: toEmpOid, isActive: true })
      .exec();

    if (!existingTarget) {
      await new this.allocationModel({
        schoolId: schoolOid,
        employeeId: toEmpOid,
        allocatedBy: new Types.ObjectId(allocatedById),
        allocatedDate: new Date(),
        isActive: true,
      }).save();
    }

    await this.transferSchoolData(schoolId, toEmployeeId, fromEmployeeId);
    return { message: 'School assignment transferred successfully' };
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
