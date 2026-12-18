import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CallActivity, CallOutcome } from '../leads/schemas/call-activity.schema';
import { FollowUp, FollowUpStatus } from '../follow-ups/schemas/follow-up.schema';
import { Meeting, MeetingStatus } from '../meetings/schemas/meeting.schema';
import { HomeVisit, HomeVisitStatus } from '../home-visits/schemas/home-visit.schema';
import { CollegeVisit, CollegeVisitStatus } from '../college-visits/schemas/college-visit.schema';
import { Application, ApplicationStatus } from '../applications/schemas/application.schema';
import {
  SecondApplicationRequest,
  SecondRequestStatus,
} from '../applications/schemas/second-application-request.schema';
import { School } from '../schools/schemas/school.schema';
import { SchoolAllocation } from '../schools/schemas/school-allocation.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { User, Role } from '../users/schemas/user.schema';
import { DateRange, getISTDateRange, ReportPeriod, IST_OFFSET_MS } from '../common/ist-date.util';
import { ReportFilterDto } from './dto/report-filter.dto';

const isManager = (user: User) => user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN;

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(CallActivity.name) private callModel: Model<CallActivity>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
    @InjectModel(Meeting.name) private meetingModel: Model<Meeting>,
    @InjectModel(HomeVisit.name) private homeVisitModel: Model<HomeVisit>,
    @InjectModel(CollegeVisit.name) private collegeVisitModel: Model<CollegeVisit>,
    @InjectModel(Application.name) private appModel: Model<Application>,
    @InjectModel(SecondApplicationRequest.name)
    private requestModel: Model<SecondApplicationRequest>,
    @InjectModel(School.name) private schoolModel: Model<School>,
    @InjectModel(SchoolAllocation.name) private allocationModel: Model<SchoolAllocation>,
    @InjectModel(Lead.name) private leadModel: Model<Lead>,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  resolveRangeAndScope(
    filters: ReportFilterDto,
    currentUser: User,
  ): { range: DateRange; targetEmployeeId?: Types.ObjectId; targetSchoolId?: Types.ObjectId } {
    let targetEmployeeId: Types.ObjectId | undefined;
    if (!isManager(currentUser)) {
      targetEmployeeId = new Types.ObjectId((currentUser as any)._id.toString());
    } else if (filters.employeeId) {
      if (!Types.ObjectId.isValid(filters.employeeId)) {
        throw new BadRequestException('Invalid employeeId');
      }
      targetEmployeeId = new Types.ObjectId(filters.employeeId);
    }

    let targetSchoolId: Types.ObjectId | undefined;
    if (filters.schoolId) {
      if (!Types.ObjectId.isValid(filters.schoolId)) {
        throw new BadRequestException('Invalid schoolId');
      }
      targetSchoolId = new Types.ObjectId(filters.schoolId);
    }

    let range: DateRange;
    if (filters.startDate || filters.endDate) {
      if (!filters.startDate || !filters.endDate) {
        throw new BadRequestException('Both startDate and endDate are required for custom range');
      }
      const s = new Date(filters.startDate);
      const e = new Date(filters.endDate);
      if (isNaN(s.getTime()) || isNaN(e.getTime())) {
        throw new BadRequestException('Invalid date format for custom range');
      }
      range = { start: s, end: e };
    } else {
      range = getISTDateRange(filters.period || 'today');
    }

    return { range, targetEmployeeId, targetSchoolId };
  }

  private async getSchoolLeadIds(schoolId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const leads = await this.leadModel.find({ schoolId, isActive: true }, { _id: 1 }).lean().exec();
    return leads.map((l: any) => l._id as Types.ObjectId);
  }

  // ── A. DAILY CALLING REPORT ─────────────────────────────────────────────────

  async getDailyCallingReport(filters: ReportFilterDto, currentUser: User) {
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    const match: any = {
      calledAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) match.employeeId = targetEmployeeId;
    if (targetSchoolId) {
      const leadIds = await this.getSchoolLeadIds(targetSchoolId);
      match.leadId = { $in: leadIds };
    }

    const dailyCalls = await this.callModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: { $add: ['$calledAt', IST_OFFSET_MS] },
              },
            },
            employeeId: '$employeeId',
          },
          totalCalls: { $sum: 1 },
          leadsContacted: { $addToSet: '$leadId' },
          notReceived: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.NOT_RECEIVED] }, 1, 0] },
          },
          notInterested: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.NOT_INTERESTED] }, 1, 0] },
          },
          interested: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.INTERESTED] }, 1, 0] },
          },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id.employeeId',
          foreignField: '_id',
          as: 'employee',
        },
      },
      { $unwind: { path: '$employee', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          date: '$_id.date',
          employeeId: '$_id.employeeId',
          employeeName: { $ifNull: ['$employee.name', 'Unknown'] },
          employeeEmail: { $ifNull: ['$employee.email', ''] },
          totalCalls: 1,
          uniqueLeadsContacted: { $size: '$leadsContacted' },
          notReceived: 1,
          notInterested: 1,
          interested: 1,
        },
      },
      { $sort: { date: -1, employeeName: 1 } },
    ]);

    const fuMatch: any = {
      createdAt: { $gte: range.start, $lte: range.end },
      callActivityId: { $exists: true, $ne: null },
    };
    if (targetEmployeeId) fuMatch.employeeId = targetEmployeeId;
    if (targetSchoolId) {
      const leadIds = await this.getSchoolLeadIds(targetSchoolId);
      fuMatch.leadId = { $in: leadIds };
    }

    const fuCounts = await this.followUpModel.aggregate([
      { $match: fuMatch },
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: { $add: ['$createdAt', IST_OFFSET_MS] },
              },
            },
            employeeId: '$employeeId',
          },
          count: { $sum: 1 },
        },
      },
    ]);

    const fuMap = new Map<string, number>();
    fuCounts.forEach((r) => {
      fuMap.set(`${r._id.date}_${r._id.employeeId.toString()}`, r.count);
    });

    return dailyCalls.map((item) => ({
      ...item,
      followUpsGenerated: fuMap.get(`${item.date}_${item.employeeId.toString()}`) ?? 0,
    }));
  }

  // ── B. EMPLOYEE PERFORMANCE REPORT ──────────────────────────────────────────

  async getEmployeePerformanceReport(filters: ReportFilterDto, currentUser: User) {
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    const empQuery: any = { role: Role.EMPLOYEE, isActive: true };
    if (targetEmployeeId) empQuery._id = targetEmployeeId;
    const employees = await this.userModel.find(empQuery, { name: 1, email: 1 }).lean().exec();

    let schoolLeadIds: Types.ObjectId[] | undefined;
    if (targetSchoolId) {
      schoolLeadIds = await this.getSchoolLeadIds(targetSchoolId);
    }
    const leadFilter = schoolLeadIds ? { leadId: { $in: schoolLeadIds } } : {};

    const allocCounts = await this.allocationModel.aggregate([
      {
        $match: {
          isActive: true,
          ...(targetSchoolId ? { schoolId: targetSchoolId } : {}),
        },
      },
      { $group: { _id: '$employeeId', count: { $sum: 1 } } },
    ]);
    const allocMap = new Map(allocCounts.map((a) => [a._id.toString(), a.count]));

    const callAgg = await this.callModel.aggregate([
      {
        $match: {
          calledAt: { $gte: range.start, $lte: range.end },
          ...leadFilter,
        },
      },
      {
        $group: {
          _id: '$employeeId',
          totalCalls: { $sum: 1 },
          interested: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.INTERESTED] }, 1, 0] },
          },
          notInterested: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.NOT_INTERESTED] }, 1, 0] },
          },
          notReceived: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.NOT_RECEIVED] }, 1, 0] },
          },
          uniqueLeads: { $addToSet: '$leadId' },
        },
      },
    ]);
    const callMap = new Map(callAgg.map((c) => [c._id.toString(), c]));

    const fuAgg = await this.followUpModel.aggregate([
      {
        $match: {
          createdAt: { $gte: range.start, $lte: range.end },
          ...leadFilter,
        },
      },
      {
        $group: {
          _id: '$employeeId',
          pending: {
            $sum: { $cond: [{ $eq: ['$status', FollowUpStatus.PENDING] }, 1, 0] },
          },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', FollowUpStatus.COMPLETED] }, 1, 0] },
          },
        },
      },
    ]);
    const fuMap = new Map(fuAgg.map((f) => [f._id.toString(), f]));

    const meetAgg = await this.meetingModel.aggregate([
      {
        $match: {
          scheduledAt: { $gte: range.start, $lte: range.end },
          ...leadFilter,
        },
      },
      {
        $group: {
          _id: '$employeeId',
          scheduled: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', MeetingStatus.COMPLETED] }, 1, 0] },
          },
        },
      },
    ]);
    const meetMap = new Map(meetAgg.map((m) => [m._id.toString(), m]));

    const hvAgg = await this.homeVisitModel.aggregate([
      {
        $match: {
          scheduledAt: { $gte: range.start, $lte: range.end },
          ...leadFilter,
        },
      },
      {
        $group: {
          _id: '$employeeId',
          scheduled: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', HomeVisitStatus.COMPLETED] }, 1, 0] },
          },
        },
      },
    ]);
    const hvMap = new Map(hvAgg.map((h) => [h._id.toString(), h]));

    const cvAgg = await this.collegeVisitModel.aggregate([
      {
        $match: {
          scheduledAt: { $gte: range.start, $lte: range.end },
          ...leadFilter,
        },
      },
      {
        $group: {
          _id: '$employeeId',
          scheduled: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ['$status', CollegeVisitStatus.COMPLETED] }, 1, 0] },
          },
        },
      },
    ]);
    const cvMap = new Map(cvAgg.map((c) => [c._id.toString(), c]));

    const appAgg = await this.appModel.aggregate([
      {
        $match: {
          createdAt: { $gte: range.start, $lte: range.end },
          ...(targetSchoolId ? { schoolId: targetSchoolId } : {}),
        },
      },
      {
        $group: {
          _id: '$employeeId',
          total: { $sum: 1 },
          submitted: {
            $sum: { $cond: [{ $eq: ['$status', ApplicationStatus.SUBMITTED] }, 1, 0] },
          },
          approved: {
            $sum: { $cond: [{ $eq: ['$status', ApplicationStatus.APPROVED] }, 1, 0] },
          },
          rejected: {
            $sum: { $cond: [{ $eq: ['$status', ApplicationStatus.REJECTED] }, 1, 0] },
          },
        },
      },
    ]);
    const appMap = new Map(appAgg.map((a) => [a._id.toString(), a]));

    return employees.map((emp) => {
      const eid = emp._id.toString();
      const calls = callMap.get(eid);
      const fus = fuMap.get(eid);
      const meets = meetMap.get(eid);
      const hvs = hvMap.get(eid);
      const cvs = cvMap.get(eid);
      const apps = appMap.get(eid);

      return {
        employeeId: eid,
        name: emp.name,
        email: emp.email,
        assignedSchoolCount: allocMap.get(eid) ?? 0,
        totalCalls: calls?.totalCalls ?? 0,
        interestedLeads: calls?.interested ?? 0,
        notInterestedLeads: calls?.notInterested ?? 0,
        notReceivedCalls: calls?.notReceived ?? 0,
        uniqueLeadsContacted: calls?.uniqueLeads?.length ?? 0,
        pendingFollowUps: fus?.pending ?? 0,
        completedFollowUps: fus?.completed ?? 0,
        meetingsScheduled: meets?.scheduled ?? 0,
        meetingsCompleted: meets?.completed ?? 0,
        homeVisitsScheduled: hvs?.scheduled ?? 0,
        homeVisitsCompleted: hvs?.completed ?? 0,
        collegeVisitsScheduled: cvs?.scheduled ?? 0,
        collegeVisitsCompleted: cvs?.completed ?? 0,
        applicationsCreated: apps?.total ?? 0,
        applicationsSubmitted: apps?.submitted ?? 0,
        applicationsApproved: apps?.approved ?? 0,
        applicationsRejected: apps?.rejected ?? 0,
      };
    });
  }

  // ── C. SCHOOL-WISE REPORT ───────────────────────────────────────────────────

  async getSchoolWiseReport(filters: ReportFilterDto, currentUser: User) {
    if (!isManager(currentUser)) {
      throw new ForbiddenException('Only managers can access school-wise reports');
    }
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    const schoolQuery: any = { isActive: true };
    if (targetSchoolId) schoolQuery._id = targetSchoolId;
    const schools = await this.schoolModel
      .find(schoolQuery, { name: 1, code: 1, city: 1 })
      .lean()
      .exec();

    const allocs = await this.allocationModel.aggregate([
      {
        $match: {
          isActive: true,
          ...(targetEmployeeId ? { employeeId: targetEmployeeId } : {}),
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: 'employeeId',
          foreignField: '_id',
          as: 'employee',
        },
      },
      { $unwind: '$employee' },
      {
        $group: {
          _id: '$schoolId',
          employees: { $addToSet: '$employee.name' },
        },
      },
    ]);
    const allocMap = new Map(allocs.map((a) => [a._id.toString(), a.employees]));

    const leadCounts = await this.leadModel.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$schoolId', count: { $sum: 1 } } },
    ]);
    const leadMap = new Map(leadCounts.map((l) => [l._id.toString(), l.count]));

    const callMatch: any = { calledAt: { $gte: range.start, $lte: range.end } };
    if (targetEmployeeId) callMatch.employeeId = targetEmployeeId;

    const callAgg = await this.callModel.aggregate([
      { $match: callMatch },
      {
        $lookup: {
          from: 'leads',
          localField: 'leadId',
          foreignField: '_id',
          as: 'lead',
        },
      },
      { $unwind: '$lead' },
      {
        $group: {
          _id: '$lead.schoolId',
          totalCalls: { $sum: 1 },
          interested: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.INTERESTED] }, 1, 0] },
          },
          notInterested: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.NOT_INTERESTED] }, 1, 0] },
          },
          notReceived: {
            $sum: { $cond: [{ $eq: ['$outcome', CallOutcome.NOT_RECEIVED] }, 1, 0] },
          },
        },
      },
    ]);
    const callMap = new Map(callAgg.map((c) => [c._id.toString(), c]));

    const fuMatch: any = { createdAt: { $gte: range.start, $lte: range.end } };
    if (targetEmployeeId) fuMatch.employeeId = targetEmployeeId;

    const fuAgg = await this.followUpModel.aggregate([
      { $match: fuMatch },
      {
        $lookup: {
          from: 'leads',
          localField: 'leadId',
          foreignField: '_id',
          as: 'lead',
        },
      },
      { $unwind: '$lead' },
      { $group: { _id: '$lead.schoolId', count: { $sum: 1 } } },
    ]);
    const fuMap = new Map(fuAgg.map((f) => [f._id.toString(), f.count]));

    const meetMatch: any = { scheduledAt: { $gte: range.start, $lte: range.end } };
    if (targetEmployeeId) meetMatch.employeeId = targetEmployeeId;

    const meetAgg = await this.meetingModel.aggregate([
      { $match: meetMatch },
      {
        $lookup: {
          from: 'leads',
          localField: 'leadId',
          foreignField: '_id',
          as: 'lead',
        },
      },
      { $unwind: '$lead' },
      { $group: { _id: '$lead.schoolId', count: { $sum: 1 } } },
    ]);
    const meetMap = new Map(meetAgg.map((m) => [m._id.toString(), m.count]));

    const hvMatch: any = { scheduledAt: { $gte: range.start, $lte: range.end } };
    if (targetEmployeeId) hvMatch.employeeId = targetEmployeeId;

    const hvAgg = await this.homeVisitModel.aggregate([
      { $match: hvMatch },
      {
        $lookup: {
          from: 'leads',
          localField: 'leadId',
          foreignField: '_id',
          as: 'lead',
        },
      },
      { $unwind: '$lead' },
      { $group: { _id: '$lead.schoolId', count: { $sum: 1 } } },
    ]);
    const hvMap = new Map(hvAgg.map((h) => [h._id.toString(), h.count]));

    const cvMatch: any = { scheduledAt: { $gte: range.start, $lte: range.end } };
    if (targetEmployeeId) cvMatch.employeeId = targetEmployeeId;

    const cvAgg = await this.collegeVisitModel.aggregate([
      { $match: cvMatch },
      {
        $lookup: {
          from: 'leads',
          localField: 'leadId',
          foreignField: '_id',
          as: 'lead',
        },
      },
      { $unwind: '$lead' },
      { $group: { _id: '$lead.schoolId', count: { $sum: 1 } } },
    ]);
    const cvMap = new Map(cvAgg.map((c) => [c._id.toString(), c.count]));

    const appMatch: any = { createdAt: { $gte: range.start, $lte: range.end } };
    if (targetEmployeeId) appMatch.employeeId = targetEmployeeId;

    const appAgg = await this.appModel.aggregate([
      { $match: appMatch },
      { $group: { _id: '$schoolId', count: { $sum: 1 } } },
    ]);
    const appMap = new Map(appAgg.map((a) => [a._id.toString(), a.count]));

    return schools.map((sch) => {
      const sid = sch._id.toString();
      const calls = callMap.get(sid);

      return {
        schoolId: sid,
        name: sch.name,
        code: sch.code,
        city: sch.city,
        allocatedEmployees: allocMap.get(sid) ?? [],
        totalLeads: leadMap.get(sid) ?? 0,
        totalCalls: calls?.totalCalls ?? 0,
        interestedLeads: calls?.interested ?? 0,
        notInterestedLeads: calls?.notInterested ?? 0,
        notReceivedCalls: calls?.notReceived ?? 0,
        followUps: fuMap.get(sid) ?? 0,
        meetings: meetMap.get(sid) ?? 0,
        homeVisits: hvMap.get(sid) ?? 0,
        collegeVisits: cvMap.get(sid) ?? 0,
        applications: appMap.get(sid) ?? 0,
      };
    });
  }

  // ── D. CALL OUTCOME ANALYTICS ───────────────────────────────────────────────

  async getCallOutcomeAnalytics(filters: ReportFilterDto, currentUser: User) {
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    const match: any = {
      calledAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) match.employeeId = targetEmployeeId;
    if (targetSchoolId) {
      const leadIds = await this.getSchoolLeadIds(targetSchoolId);
      match.leadId = { $in: leadIds };
    }

    const [totals, dailyTrend, employeeComparison] = await Promise.all([
      this.callModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$outcome',
            count: { $sum: 1 },
          },
        },
      ]),

      this.callModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              date: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: { $add: ['$calledAt', IST_OFFSET_MS] },
                },
              },
              outcome: '$outcome',
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.date': 1 } },
      ]),

      this.callModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              employeeId: '$employeeId',
              outcome: '$outcome',
            },
            count: { $sum: 1 },
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id.employeeId',
            foreignField: '_id',
            as: 'employee',
          },
        },
        { $unwind: '$employee' },
        {
          $project: {
            employeeId: '$_id.employeeId',
            employeeName: '$employee.name',
            outcome: '$_id.outcome',
            count: 1,
          },
        },
      ]),
    ]);

    let total = 0;
    let interested = 0;
    let notInterested = 0;
    let notReceived = 0;

    totals.forEach((t) => {
      total += t.count;
      if (t._id === CallOutcome.INTERESTED) interested = t.count;
      if (t._id === CallOutcome.NOT_INTERESTED) notInterested = t.count;
      if (t._id === CallOutcome.NOT_RECEIVED) notReceived = t.count;
    });

    const percentages = {
      interested: total > 0 ? Number(((interested / total) * 100).toFixed(1)) : 0,
      notInterested: total > 0 ? Number(((notInterested / total) * 100).toFixed(1)) : 0,
      notReceived: total > 0 ? Number(((notReceived / total) * 100).toFixed(1)) : 0,
    };

    return {
      totals: { total, interested, notInterested, notReceived },
      percentages,
      dailyTrend,
      employeeComparison,
    };
  }

  // ── E. FOLLOW-UP REPORT ─────────────────────────────────────────────────────

  async getFollowUpReport(filters: ReportFilterDto, currentUser: User) {
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    const match: any = {
      scheduledAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) match.employeeId = targetEmployeeId;
    if (targetSchoolId) {
      const leadIds = await this.getSchoolLeadIds(targetSchoolId);
      match.leadId = { $in: leadIds };
    }

    const now = new Date();

    const [statusCounts, overdueCount, bySource, byEmployee] = await Promise.all([
      this.followUpModel.aggregate([
        { $match: match },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),

      this.followUpModel.countDocuments({
        ...match,
        status: FollowUpStatus.PENDING,
        scheduledAt: { $lt: now },
      }),

      this.followUpModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            calls: {
              $sum: { $cond: [{ $ifNull: ['$callActivityId', false] }, 1, 0] },
            },
            meetings: {
              $sum: { $cond: [{ $ifNull: ['$meetingId', false] }, 1, 0] },
            },
            homeVisits: {
              $sum: { $cond: [{ $ifNull: ['$homeVisitId', false] }, 1, 0] },
            },
            collegeVisits: {
              $sum: { $cond: [{ $ifNull: ['$collegeVisitId', false] }, 1, 0] },
            },
          },
        },
      ]),

      this.followUpModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$employeeId',
            total: { $sum: 1 },
            pending: {
              $sum: { $cond: [{ $eq: ['$status', FollowUpStatus.PENDING] }, 1, 0] },
            },
            completed: {
              $sum: { $cond: [{ $eq: ['$status', FollowUpStatus.COMPLETED] }, 1, 0] },
            },
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'employee',
          },
        },
        { $unwind: '$employee' },
        {
          $project: {
            employeeId: '$_id',
            employeeName: '$employee.name',
            total: 1,
            pending: 1,
            completed: 1,
          },
        },
      ]),
    ]);

    const counts: Record<string, number> = {};
    let total = 0;
    statusCounts.forEach((s) => {
      counts[s._id] = s.count;
      total += s.count;
    });

    const sources = bySource[0] || { calls: 0, meetings: 0, homeVisits: 0, collegeVisits: 0 };

    return {
      total,
      pending: counts[FollowUpStatus.PENDING] ?? 0,
      completed: counts[FollowUpStatus.COMPLETED] ?? 0,
      cancelled: counts[FollowUpStatus.CANCELLED] ?? 0,
      overduePending: overdueCount,
      bySource: {
        calls: sources.calls,
        meetings: sources.meetings,
        homeVisits: sources.homeVisits,
        collegeVisits: sources.collegeVisits,
      },
      byEmployee,
    };
  }

  // ── F. MEETINGS AND VISITS REPORTS ──────────────────────────────────────────

  async getMeetingsAndVisitsReport(filters: ReportFilterDto, currentUser: User) {
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    let schoolLeadIds: Types.ObjectId[] | undefined;
    if (targetSchoolId) {
      schoolLeadIds = await this.getSchoolLeadIds(targetSchoolId);
    }
    const leadFilter = schoolLeadIds ? { leadId: { $in: schoolLeadIds } } : {};

    const match: any = {
      scheduledAt: { $gte: range.start, $lte: range.end },
      ...leadFilter,
    };
    if (targetEmployeeId) match.employeeId = targetEmployeeId;

    const now = new Date();

    const [meetingsAgg, homeVisitsAgg, collegeVisitsAgg] = await Promise.all([
      this.meetingModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),

      this.homeVisitModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),

      this.collegeVisitModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const [overdueMeetings, upcomingMeetings, overdueHomeVisits, overdueCollegeVisits] =
      await Promise.all([
        this.meetingModel.countDocuments({
          ...match,
          status: MeetingStatus.SCHEDULED,
          scheduledAt: { $lt: now },
        }),
        this.meetingModel.countDocuments({
          ...match,
          status: MeetingStatus.SCHEDULED,
          scheduledAt: { $gte: now },
        }),
        this.homeVisitModel.countDocuments({
          ...match,
          status: HomeVisitStatus.SCHEDULED,
          scheduledAt: { $lt: now },
        }),
        this.collegeVisitModel.countDocuments({
          ...match,
          status: CollegeVisitStatus.SCHEDULED,
          scheduledAt: { $lt: now },
        }),
      ]);

    const mCounts = Object.fromEntries(meetingsAgg.map((m) => [m._id, m.count]));
    const hCounts = Object.fromEntries(homeVisitsAgg.map((h) => [h._id, h.count]));
    const cCounts = Object.fromEntries(collegeVisitsAgg.map((c) => [c._id, c.count]));

    return {
      meetings: {
        total: (Object.values(mCounts) as number[]).reduce((a, b) => a + b, 0),
        scheduled: mCounts[MeetingStatus.SCHEDULED] ?? 0,
        completed: mCounts[MeetingStatus.COMPLETED] ?? 0,
        cancelled: mCounts[MeetingStatus.CANCELLED] ?? 0,
        postponed: mCounts[MeetingStatus.POSTPONED] ?? 0,
        noShow: mCounts[MeetingStatus.NO_SHOW] ?? 0,
        upcoming: upcomingMeetings,
        overdueScheduled: overdueMeetings,
      },
      homeVisits: {
        total: (Object.values(hCounts) as number[]).reduce((a, b) => a + b, 0),
        scheduled: hCounts[HomeVisitStatus.SCHEDULED] ?? 0,
        completed: hCounts[HomeVisitStatus.COMPLETED] ?? 0,
        cancelled: hCounts[HomeVisitStatus.CANCELLED] ?? 0,
        overdueScheduled: overdueHomeVisits,
      },
      collegeVisits: {
        total: (Object.values(cCounts) as number[]).reduce((a, b) => a + b, 0),
        scheduled: cCounts[CollegeVisitStatus.SCHEDULED] ?? 0,
        completed: cCounts[CollegeVisitStatus.COMPLETED] ?? 0,
        cancelled: cCounts[CollegeVisitStatus.CANCELLED] ?? 0,
        overdueScheduled: overdueCollegeVisits,
      },
    };
  }

  // ── G. APPLICATION REPORT ───────────────────────────────────────────────────

  async getApplicationReport(filters: ReportFilterDto, currentUser: User) {
    const { range, targetEmployeeId, targetSchoolId } = this.resolveRangeAndScope(
      filters,
      currentUser,
    );

    const appMatch: any = {
      createdAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) appMatch.employeeId = targetEmployeeId;
    if (targetSchoolId) appMatch.schoolId = targetSchoolId;

    const reqMatch: any = {
      createdAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) reqMatch.requestedBy = targetEmployeeId;

    const [statusAgg, reqStatusAgg] = await Promise.all([
      this.appModel.aggregate([
        { $match: appMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.requestModel.aggregate([
        { $match: reqMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const counts = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
    const reqCounts = Object.fromEntries(reqStatusAgg.map((r) => [r._id, r.count]));

    return {
      applications: {
        total: (Object.values(counts) as number[]).reduce((a, b) => a + b, 0),
        draft: counts[ApplicationStatus.DRAFT] ?? 0,
        submitted: counts[ApplicationStatus.SUBMITTED] ?? 0,
        underReview: counts[ApplicationStatus.UNDER_REVIEW] ?? 0,
        approved: counts[ApplicationStatus.APPROVED] ?? 0,
        rejected: counts[ApplicationStatus.REJECTED] ?? 0,
        withdrawn: counts[ApplicationStatus.WITHDRAWN] ?? 0,
      },
      secondRequests: {
        total: (Object.values(reqCounts) as number[]).reduce((a, b) => a + b, 0),
        pending: reqCounts[SecondRequestStatus.PENDING] ?? 0,
        approved: reqCounts[SecondRequestStatus.APPROVED] ?? 0,
        rejected: reqCounts[SecondRequestStatus.REJECTED] ?? 0,
      },
    };
  }

  // ── H. CSV EXPORT ───────────────────────────────────────────────────────────

  async exportCsv(type: string, filters: ReportFilterDto, currentUser: User): Promise<string> {
    if (type === 'daily-calling') {
      const data = await this.getDailyCallingReport(filters, currentUser);
      const headers = [
        'Date',
        'Employee Name',
        'Total Calls',
        'Unique Leads Contacted',
        'Not Received',
        'Not Interested',
        'Interested',
        'Follow-ups Generated',
      ];
      const rows = data.map((d) => [
        `"${d.date}"`,
        `"${d.employeeName.replace(/"/g, '""')}"`,
        d.totalCalls,
        d.uniqueLeadsContacted,
        d.notReceived,
        d.notInterested,
        d.interested,
        d.followUpsGenerated,
      ]);
      return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    }

    if (type === 'employee-performance') {
      const data = await this.getEmployeePerformanceReport(filters, currentUser);
      const headers = [
        'Employee Name',
        'Email',
        'Assigned Schools',
        'Total Calls',
        'Unique Leads',
        'Interested',
        'Not Interested',
        'Not Received',
        'Pending Follow-ups',
        'Completed Follow-ups',
        'Meetings Scheduled',
        'Meetings Completed',
        'Home Visits Completed',
        'College Visits Completed',
        'Apps Created',
        'Apps Approved',
      ];
      const rows = data.map((d) => [
        `"${d.name.replace(/"/g, '""')}"`,
        `"${d.email}"`,
        d.assignedSchoolCount,
        d.totalCalls,
        d.uniqueLeadsContacted,
        d.interestedLeads,
        d.notInterestedLeads,
        d.notReceivedCalls,
        d.pendingFollowUps,
        d.completedFollowUps,
        d.meetingsScheduled,
        d.meetingsCompleted,
        d.homeVisitsCompleted,
        d.collegeVisitsCompleted,
        d.applicationsCreated,
        d.applicationsApproved,
      ]);
      return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    }

    if (type === 'school-wise') {
      const data = await this.getSchoolWiseReport(filters, currentUser);
      const headers = [
        'School Name',
        'Code',
        'City',
        'Allocated Employees',
        'Total Leads',
        'Total Calls',
        'Interested',
        'Follow-ups',
        'Meetings',
        'Home Visits',
        'College Visits',
        'Applications',
      ];
      const rows = data.map((d) => [
        `"${d.name.replace(/"/g, '""')}"`,
        `"${d.code}"`,
        `"${d.city || ''}"`,
        `"${d.allocatedEmployees.join('; ').replace(/"/g, '""')}"`,
        d.totalLeads,
        d.totalCalls,
        d.interestedLeads,
        d.followUps,
        d.meetings,
        d.homeVisits,
        d.collegeVisits,
        d.applications,
      ]);
      return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    }

    throw new BadRequestException('Unsupported export report type');
  }
}
