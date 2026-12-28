import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CallActivity, CallOutcome } from '../leads/schemas/call-activity.schema';
import { FollowUp, FollowUpStatus } from '../follow-ups/schemas/follow-up.schema';
import { User, Role } from '../users/schemas/user.schema';
import { getISTDateRange } from '../common/ist-date.util';

export interface PerformanceStats {
  period: 'today' | 'week' | 'month';
  startDate: Date;
  endDate: Date;
  totalCalls: number;
  interested: number;
  notInterested: number;
  notReceived: number;
  pendingFollowUps: number;
  completedFollowUps: number;
  byPeriod: {
    today: number;
    week: number;
    month: number;
  };
  employees?: Array<{
    employeeId: string;
    name: string;
    email: string;
    totalCalls: number;
    interested: number;
    notInterested: number;
    notReceived: number;
  }>;
}

export interface DailyReportItem {
  date: string;
  employeeId: string;
  employeeName: string;
  employeeEmail?: string;
  totalCalls: number;
  interested: number;
  notInterested: number;
  notReceived: number;
}

@Injectable()
export class CallsService {
  constructor(
    @InjectModel(CallActivity.name) private callModel: Model<CallActivity>,
    @InjectModel(FollowUp.name) private followUpModel: Model<FollowUp>,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  /**
   * Retrieves aggregated call performance statistics in Asia/Kolkata timezone.
   * Employees are strictly scoped to their own records.
   * Admins can inspect team-wide performance or individual employee stats.
   */
  async getStats(
    period: 'today' | 'week' | 'month' = 'today',
    requestedEmployeeId: string | undefined,
    currentUser: User,
  ): Promise<PerformanceStats> {
    // Authorization: Employee can NEVER see another employee's stats
    let targetEmployeeId: string | undefined;
    if (currentUser.role === Role.EMPLOYEE) {
      targetEmployeeId = (currentUser as any)._id.toString();
    } else if (requestedEmployeeId) {
      if (!Types.ObjectId.isValid(requestedEmployeeId)) {
        throw new BadRequestException('Invalid employeeId');
      }
      targetEmployeeId = requestedEmployeeId;
    }

    const range = getISTDateRange(period);
    const todayRange = getISTDateRange('today');
    const weekRange = getISTDateRange('week');
    const monthRange = getISTDateRange('month');

    // Build base match filter for selected period
    const periodMatch: any = {
      calledAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) {
      periodMatch.employeeId = new Types.ObjectId(targetEmployeeId);
    }

    // Aggregate outcome totals for the selected period
    const outcomeAgg = await this.callModel.aggregate([
      { $match: periodMatch },
      {
        $group: {
          _id: '$outcome',
          count: { $sum: 1 },
        },
      },
    ]);

    let interested = 0;
    let notInterested = 0;
    let notReceived = 0;
    for (const item of outcomeAgg) {
      if (item._id === CallOutcome.INTERESTED) interested = item.count;
      else if (item._id === CallOutcome.NOT_INTERESTED) notInterested = item.count;
      else if (item._id === CallOutcome.NOT_RECEIVED) notReceived = item.count;
    }
    const totalCalls = interested + notInterested + notReceived;

    // Aggregate calls count for byPeriod (today, week, month)
    const empFilter = targetEmployeeId ? { employeeId: new Types.ObjectId(targetEmployeeId) } : {};

    const [todayCalls, weekCalls, monthCalls, pendingFollowUps, completedFollowUps] =
      await Promise.all([
        this.callModel.countDocuments({
          ...empFilter,
          calledAt: { $gte: todayRange.start, $lte: todayRange.end },
        }),
        this.callModel.countDocuments({
          ...empFilter,
          calledAt: { $gte: weekRange.start, $lte: weekRange.end },
        }),
        this.callModel.countDocuments({
          ...empFilter,
          calledAt: { $gte: monthRange.start, $lte: monthRange.end },
        }),
        this.followUpModel.countDocuments({
          ...empFilter,
          status: FollowUpStatus.PENDING,
        }),
        this.followUpModel.countDocuments({
          ...empFilter,
          status: FollowUpStatus.COMPLETED,
        }),
      ]);

    const result: PerformanceStats = {
      period,
      startDate: range.start,
      endDate: range.end,
      totalCalls,
      interested,
      notInterested,
      notReceived,
      pendingFollowUps,
      completedFollowUps,
      byPeriod: {
        today: todayCalls,
        week: weekCalls,
        month: monthCalls,
      },
    };

    // If Admin/SuperAdmin and not filtering by a single employee, include employee breakdown
    if (currentUser.role !== Role.EMPLOYEE && !targetEmployeeId) {
      const empBreakdown = await this.callModel.aggregate([
        { $match: periodMatch },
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
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            employeeId: '$_id',
            name: { $ifNull: ['$user.name', 'Unknown'] },
            email: { $ifNull: ['$user.email', ''] },
            totalCalls: 1,
            interested: 1,
            notInterested: 1,
            notReceived: 1,
          },
        },
        { $sort: { totalCalls: -1 } },
      ]);

      result.employees = empBreakdown;
    }

    return result;
  }

  /**
   * Generates a date-wise historical report in Asia/Kolkata timezone.
   * Format: Date (YYYY-MM-DD), Employee, Total calls, Interested, Not Interested, Not Received.
   */
  async getDailyStats(
    days = 14,
    requestedEmployeeId: string | undefined,
    currentUser: User,
  ): Promise<DailyReportItem[]> {
    let targetEmployeeId: string | undefined;
    if (currentUser.role === Role.EMPLOYEE) {
      targetEmployeeId = (currentUser as any)._id.toString();
    } else if (requestedEmployeeId) {
      if (!Types.ObjectId.isValid(requestedEmployeeId)) {
        throw new BadRequestException('Invalid employeeId');
      }
      targetEmployeeId = requestedEmployeeId;
    }

    const safeDays = Math.min(60, Math.max(1, days));
    // Start of safeDays ago in IST
    const todayRange = getISTDateRange('today');
    const startMs = todayRange.end.getTime() - safeDays * 24 * 60 * 60 * 1000;
    const startDate = new Date(startMs);

    const matchQuery: any = {
      calledAt: { $gte: startDate, $lte: todayRange.end },
    };
    if (targetEmployeeId) {
      matchQuery.employeeId = new Types.ObjectId(targetEmployeeId);
    }

    const dailyAgg = await this.callModel.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: {
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$calledAt',
                timezone: '+05:30', // Asia/Kolkata timezone
              },
            },
            employeeId: '$employeeId',
          },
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
      {
        $lookup: {
          from: 'users',
          localField: '_id.employeeId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          date: '$_id.date',
          employeeId: '$_id.employeeId',
          employeeName: { $ifNull: ['$user.name', 'Unknown'] },
          employeeEmail: { $ifNull: ['$user.email', ''] },
          totalCalls: 1,
          interested: 1,
          notInterested: 1,
          notReceived: 1,
        },
      },
      { $sort: { date: -1, totalCalls: -1 } },
    ]);

    return dailyAgg;
  }

  /**
   * Lists INTERESTED calls for the requested period (today | week | month),
   * populated with lead and school details for school-segregated drill-downs.
   */
  async getInterestedCalls(
    period: 'today' | 'week' | 'month' = 'month',
    requestedEmployeeId: string | undefined,
    currentUser: User,
  ) {
    let targetEmployeeId: string | undefined;
    if (currentUser.role === Role.EMPLOYEE) {
      targetEmployeeId = (currentUser as any)._id.toString();
    } else if (requestedEmployeeId) {
      if (!Types.ObjectId.isValid(requestedEmployeeId)) {
        throw new BadRequestException('Invalid employeeId');
      }
      targetEmployeeId = requestedEmployeeId;
    }

    const range = getISTDateRange(period);
    const query: any = {
      outcome: CallOutcome.INTERESTED,
      calledAt: { $gte: range.start, $lte: range.end },
    };
    if (targetEmployeeId) {
      query.employeeId = new Types.ObjectId(targetEmployeeId);
    }

    const [data, total] = await Promise.all([
      this.callModel
        .find(query)
        .sort({ calledAt: -1 })
        .limit(500)
        .populate({
          path: 'leadId',
          select: 'name phone classSection schoolId',
          populate: { path: 'schoolId', select: 'name code' },
        })
        .populate('employeeId', 'name email')
        .exec(),
      this.callModel.countDocuments(query).exec(),
    ]);

    return { data, total };
  }
}
