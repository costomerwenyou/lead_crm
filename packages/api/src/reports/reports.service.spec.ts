/**
 * Phase 14 — ReportsService unit & authorization tests
 * ALL TESTS USE MOCKED MODELS — no live MongoDB connection required.
 * Live MongoDB tests: NOT TESTED (require Atlas connection, run manually against dev DB).
 */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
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
import { ReportsService } from './reports.service';

const EMP_A_ID = '507f1f77bcf86cd799439011';
const EMP_B_ID = '507f1f77bcf86cd799439012';
const ADMIN_ID = '507f1f77bcf86cd799439013';
const SCHOOL_A_ID = '507f1f77bcf86cd799439014';
const LEAD_A_ID = '507f1f77bcf86cd799439015';

const employeeA: any = { _id: { toString: () => EMP_A_ID }, role: Role.EMPLOYEE };
const admin: any = { _id: { toString: () => ADMIN_ID }, role: Role.ADMIN };

describe('ReportsService', () => {
  let service: ReportsService;
  let callModel: any;
  let followUpModel: any;
  let meetingModel: any;
  let homeVisitModel: any;
  let collegeVisitModel: any;
  let appModel: any;
  let requestModel: any;
  let schoolModel: any;
  let allocationModel: any;
  let leadModel: any;
  let userModel: any;

  beforeEach(async () => {
    callModel = {
      aggregate: jest.fn().mockResolvedValue([]),
    };
    followUpModel = {
      aggregate: jest.fn().mockResolvedValue([]),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    meetingModel = {
      aggregate: jest.fn().mockResolvedValue([]),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    homeVisitModel = {
      aggregate: jest.fn().mockResolvedValue([]),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    collegeVisitModel = {
      aggregate: jest.fn().mockResolvedValue([]),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    appModel = {
      aggregate: jest.fn().mockResolvedValue([]),
    };
    requestModel = {
      aggregate: jest.fn().mockResolvedValue([]),
    };
    schoolModel = {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: SCHOOL_A_ID, name: 'Delhi Public School', code: 'DPS01' }]),
        }),
      }),
    };
    allocationModel = {
      aggregate: jest.fn().mockResolvedValue([]),
    };
    leadModel = {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([{ _id: LEAD_A_ID }]),
        }),
      }),
      aggregate: jest.fn().mockResolvedValue([]),
    };
    userModel = {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue([
              { _id: EMP_A_ID, name: 'Alice Employee', email: 'alice@test.com' },
            ]),
        }),
      }),
    };

    const module = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: getModelToken(CallActivity.name), useValue: callModel },
        { provide: getModelToken(FollowUp.name), useValue: followUpModel },
        { provide: getModelToken(Meeting.name), useValue: meetingModel },
        { provide: getModelToken(HomeVisit.name), useValue: homeVisitModel },
        { provide: getModelToken(CollegeVisit.name), useValue: collegeVisitModel },
        { provide: getModelToken(Application.name), useValue: appModel },
        { provide: getModelToken(SecondApplicationRequest.name), useValue: requestModel },
        { provide: getModelToken(School.name), useValue: schoolModel },
        { provide: getModelToken(SchoolAllocation.name), useValue: allocationModel },
        { provide: getModelToken(Lead.name), useValue: leadModel },
        { provide: getModelToken(User.name), useValue: userModel },
      ],
    }).compile();

    service = module.get(ReportsService);
  });

  // ── 1. Date Range & Scope Resolution ──────────────────────────────────────

  describe('resolveRangeAndScope', () => {
    it('scopes employee strictly to their own ID regardless of query param tampering', () => {
      const scope = service.resolveRangeAndScope({ employeeId: EMP_B_ID }, employeeA);
      expect(scope.targetEmployeeId?.toString()).toBe(EMP_A_ID);
    });

    it('allows manager to filter by specific employeeId', () => {
      const scope = service.resolveRangeAndScope({ employeeId: EMP_B_ID }, admin);
      expect(scope.targetEmployeeId?.toString()).toBe(EMP_B_ID);
    });

    it('rejects invalid employeeId for manager', () => {
      expect(() => service.resolveRangeAndScope({ employeeId: 'invalid-id' }, admin)).toThrow(
        BadRequestException,
      );
    });

    it('handles custom date range correctly', () => {
      const scope = service.resolveRangeAndScope(
        { startDate: '2026-10-01', endDate: '2026-10-15' },
        admin,
      );
      expect(scope.range.start).toEqual(new Date('2026-10-01'));
      expect(scope.range.end).toEqual(new Date('2026-10-15'));
    });

    it('throws error if custom date range is incomplete', () => {
      expect(() => service.resolveRangeAndScope({ startDate: '2026-10-01' }, admin)).toThrow(
        BadRequestException,
      );
    });
  });

  // ── 2. Daily Calling Report ────────────────────────────────────────────────

  describe('getDailyCallingReport', () => {
    it('returns formatted calling report distinguishing total calls from unique leads', async () => {
      callModel.aggregate.mockResolvedValueOnce([
        {
          _id: { date: '2026-10-24', employeeId: EMP_A_ID },
          date: '2026-10-24',
          employeeId: EMP_A_ID,
          employeeName: 'Alice Employee',
          employeeEmail: 'alice@test.com',
          totalCalls: 10,
          uniqueLeadsContacted: 6,
          notReceived: 4,
          notInterested: 3,
          interested: 3,
        },
      ]);
      followUpModel.aggregate.mockResolvedValueOnce([
        { _id: { date: '2026-10-24', employeeId: EMP_A_ID }, count: 2 },
      ]);

      const result = await service.getDailyCallingReport({}, admin);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        totalCalls: 10,
        uniqueLeadsContacted: 6,
        followUpsGenerated: 2,
      });
    });

    it('handles empty datasets safely without errors', async () => {
      callModel.aggregate.mockResolvedValueOnce([]);
      followUpModel.aggregate.mockResolvedValueOnce([]);

      const result = await service.getDailyCallingReport({}, admin);
      expect(result).toEqual([]);
    });
  });

  // ── 3. Employee Performance Report ─────────────────────────────────────────

  describe('getEmployeePerformanceReport', () => {
    it('aggregates calls, followups, meetings, visits, and apps per employee', async () => {
      allocationModel.aggregate.mockResolvedValueOnce([{ _id: EMP_A_ID, count: 3 }]);
      callModel.aggregate.mockResolvedValueOnce([
        {
          _id: EMP_A_ID,
          totalCalls: 15,
          interested: 5,
          notInterested: 4,
          notReceived: 6,
          uniqueLeads: ['l1', 'l2', 'l3'],
        },
      ]);
      followUpModel.aggregate.mockResolvedValueOnce([{ _id: EMP_A_ID, pending: 2, completed: 8 }]);
      meetingModel.aggregate.mockResolvedValueOnce([{ _id: EMP_A_ID, scheduled: 4, completed: 2 }]);
      homeVisitModel.aggregate.mockResolvedValueOnce([
        { _id: EMP_A_ID, scheduled: 1, completed: 1 },
      ]);
      collegeVisitModel.aggregate.mockResolvedValueOnce([
        { _id: EMP_A_ID, scheduled: 2, completed: 2 },
      ]);
      appModel.aggregate.mockResolvedValueOnce([
        { _id: EMP_A_ID, total: 3, submitted: 2, approved: 1, rejected: 0 },
      ]);

      const report = await service.getEmployeePerformanceReport({}, admin);
      expect(report).toHaveLength(1);
      expect(report[0]).toMatchObject({
        name: 'Alice Employee',
        assignedSchoolCount: 3,
        totalCalls: 15,
        interestedLeads: 5,
        uniqueLeadsContacted: 3,
        pendingFollowUps: 2,
        meetingsScheduled: 4,
        meetingsCompleted: 2,
        applicationsCreated: 3,
        applicationsApproved: 1,
      });
    });
  });

  // ── 4. School-Wise Report & Double-Counting Prevention ──────────────────────

  describe('getSchoolWiseReport', () => {
    it('restricts employee access with ForbiddenException', async () => {
      await expect(service.getSchoolWiseReport({}, employeeA)).rejects.toThrow(ForbiddenException);
    });

    it('aggregates activities by school and avoids double counting across multiple allocated employees', async () => {
      allocationModel.aggregate.mockResolvedValueOnce([
        { _id: SCHOOL_A_ID, employees: ['Alice', 'Bob'] },
      ]);
      leadModel.aggregate.mockResolvedValueOnce([{ _id: SCHOOL_A_ID, count: 20 }]);
      callModel.aggregate.mockResolvedValueOnce([
        { _id: SCHOOL_A_ID, totalCalls: 8, interested: 4, notInterested: 2, notReceived: 2 },
      ]);
      followUpModel.aggregate.mockResolvedValueOnce([{ _id: SCHOOL_A_ID, count: 3 }]);
      meetModelMock();
      appModel.aggregate.mockResolvedValueOnce([{ _id: SCHOOL_A_ID, count: 2 }]);

      const report = await service.getSchoolWiseReport({}, admin);
      expect(report).toHaveLength(1);
      expect(report[0]).toMatchObject({
        name: 'Delhi Public School',
        totalLeads: 20,
        totalCalls: 8,
        allocatedEmployees: ['Alice', 'Bob'],
        applications: 2,
      });
    });

    function meetModelMock() {
      meetingModel.aggregate.mockResolvedValueOnce([{ _id: SCHOOL_A_ID, count: 1 }]);
      homeVisitModel.aggregate.mockResolvedValueOnce([{ _id: SCHOOL_A_ID, count: 0 }]);
      collegeVisitModel.aggregate.mockResolvedValueOnce([{ _id: SCHOOL_A_ID, count: 1 }]);
    }
  });

  // ── 5. Call Outcome Analytics ──────────────────────────────────────────────

  describe('getCallOutcomeAnalytics', () => {
    it('computes exact totals and percentage distribution', async () => {
      callModel.aggregate
        .mockResolvedValueOnce([
          { _id: CallOutcome.INTERESTED, count: 50 },
          { _id: CallOutcome.NOT_INTERESTED, count: 30 },
          { _id: CallOutcome.NOT_RECEIVED, count: 20 },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await service.getCallOutcomeAnalytics({}, admin);
      expect(result.totals).toEqual({
        total: 100,
        interested: 50,
        notInterested: 30,
        notReceived: 20,
      });
      expect(result.percentages).toEqual({
        interested: 50.0,
        notInterested: 30.0,
        notReceived: 20.0,
      });
    });
  });

  // ── 6. Follow-Up Report & Source Attribution ───────────────────────────────

  describe('getFollowUpReport', () => {
    it('breaks down followups by status, overdue, and originating activity source', async () => {
      followUpModel.aggregate
        .mockResolvedValueOnce([
          { _id: FollowUpStatus.PENDING, count: 8 },
          { _id: FollowUpStatus.COMPLETED, count: 12 },
          { _id: FollowUpStatus.CANCELLED, count: 1 },
        ])
        .mockResolvedValueOnce([
          { _id: null, calls: 14, meetings: 5, homeVisits: 1, collegeVisits: 1 },
        ])
        .mockResolvedValueOnce([]);

      followUpModel.countDocuments.mockResolvedValueOnce(3); // 3 overdue

      const result = await service.getFollowUpReport({}, admin);
      expect(result.total).toBe(21);
      expect(result.pending).toBe(8);
      expect(result.completed).toBe(12);
      expect(result.overduePending).toBe(3);
      expect(result.bySource).toEqual({
        calls: 14,
        meetings: 5,
        homeVisits: 1,
        collegeVisits: 1,
      });
    });
  });

  // ── 7. Meetings and Visits Report ──────────────────────────────────────────

  describe('getMeetingsAndVisitsReport', () => {
    it('separately counts meetings, home visits, and college visits', async () => {
      meetingModel.aggregate.mockResolvedValueOnce([
        { _id: MeetingStatus.SCHEDULED, count: 5 },
        { _id: MeetingStatus.COMPLETED, count: 10 },
      ]);
      homeVisitModel.aggregate.mockResolvedValueOnce([
        { _id: HomeVisitStatus.SCHEDULED, count: 2 },
        { _id: HomeVisitStatus.COMPLETED, count: 3 },
      ]);
      collegeVisitModel.aggregate.mockResolvedValueOnce([
        { _id: CollegeVisitStatus.SCHEDULED, count: 1 },
        { _id: CollegeVisitStatus.COMPLETED, count: 4 },
      ]);

      meetingModel.countDocuments.mockResolvedValueOnce(1).mockResolvedValueOnce(4);
      homeVisitModel.countDocuments.mockResolvedValueOnce(0);
      collegeVisitModel.countDocuments.mockResolvedValueOnce(0);

      const result = await service.getMeetingsAndVisitsReport({}, admin);
      expect(result.meetings.total).toBe(15);
      expect(result.meetings.completed).toBe(10);
      expect(result.homeVisits.total).toBe(5);
      expect(result.collegeVisits.total).toBe(5);
    });
  });

  // ── 8. Application & Second Request Report ─────────────────────────────────

  describe('getApplicationReport', () => {
    it('maintains strict distinction between application status and second request status', async () => {
      appModel.aggregate.mockResolvedValueOnce([
        { _id: ApplicationStatus.DRAFT, count: 2 },
        { _id: ApplicationStatus.SUBMITTED, count: 5 },
        { _id: ApplicationStatus.APPROVED, count: 4 },
      ]);
      requestModel.aggregate.mockResolvedValueOnce([
        { _id: SecondRequestStatus.PENDING, count: 3 },
        { _id: SecondRequestStatus.APPROVED, count: 2 },
      ]);

      const result = await service.getApplicationReport({}, admin);
      expect(result.applications.total).toBe(11);
      expect(result.applications.submitted).toBe(5);
      expect(result.applications.approved).toBe(4);
      expect(result.secondRequests.total).toBe(5);
      expect(result.secondRequests.pending).toBe(3);
    });
  });

  // ── 9. CSV Export ──────────────────────────────────────────────────────────

  describe('exportCsv', () => {
    it('generates valid CSV string for daily-calling', async () => {
      callModel.aggregate.mockResolvedValueOnce([
        {
          _id: { date: '2026-10-24', employeeId: EMP_A_ID },
          date: '2026-10-24',
          employeeId: EMP_A_ID,
          employeeName: 'Alice Employee',
          totalCalls: 5,
          uniqueLeadsContacted: 4,
          notReceived: 1,
          notInterested: 1,
          interested: 3,
        },
      ]);
      followUpModel.aggregate.mockResolvedValueOnce([]);

      const csv = await service.exportCsv('daily-calling', {}, admin);
      expect(csv).toContain('Date,Employee Name,Total Calls');
      expect(csv).toContain('"2026-10-24","Alice Employee",5,4,1,1,3,0');
    });

    it('rejects unsupported export report type with BadRequestException', async () => {
      await expect(service.exportCsv('unknown-type', {}, admin)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
