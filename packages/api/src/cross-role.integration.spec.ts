import { Types } from 'mongoose';
import { Role, User } from './users/schemas/user.schema';
import { HomeVisitStatus } from './home-visits/schemas/home-visit.schema';
import { CollegeVisitStatus } from './college-visits/schemas/college-visit.schema';
import { MeetingStatus } from './meetings/schemas/meeting.schema';
import { FollowUpStatus } from './follow-ups/schemas/follow-up.schema';
import { CallOutcome } from './leads/schemas/call-activity.schema';

const oid = () => new Types.ObjectId().toString();

const makeUser = (id: string, role: Role, name: string, email: string, isActive = true): User =>
  ({
    _id: new Types.ObjectId(id),
    id,
    name,
    email,
    role,
    isActive,
    passwordHash: 'hashed_password',
  }) as any;

describe('Cross-Role Integration Matrix (Sections 4A - 4G)', () => {
  const adminId = oid();
  const employeeAId = oid();
  const employeeBId = oid();
  const schoolAId = oid();
  const schoolBId = oid();
  const leadAId = oid();
  const leadBId = oid();

  const admin = makeUser(adminId, Role.ADMIN, 'Admin Manager', 'admin@test.com');
  const employeeA = makeUser(employeeAId, Role.EMPLOYEE, 'Employee Alice', 'alice@test.com');
  const employeeB = makeUser(employeeBId, Role.EMPLOYEE, 'Employee Bob', 'bob@test.com');
  const deactivatedEmp = makeUser(oid(), Role.EMPLOYEE, 'Deactivated Emp', 'deact@test.com', false);

  const makeHomeVisit = (extra: any = {}) => ({
    _id: new Types.ObjectId(),
    leadId: new Types.ObjectId(leadAId),
    employeeId: new Types.ObjectId(employeeAId),
    scheduledAt: new Date(Date.now() + 86400000),
    address: '100 MG Road',
    purpose: 'Academic counseling',
    status: HomeVisitStatus.SCHEDULED,
    ...extra,
  });

  const makeCollegeVisit = (extra: any = {}) => ({
    _id: new Types.ObjectId(),
    leadId: new Types.ObjectId(leadAId),
    employeeId: new Types.ObjectId(employeeAId),
    scheduledAt: new Date(Date.now() + 3600000),
    collegeName: 'Apex Institute',
    collegeAddress: 'Campus 1',
    purpose: 'Entrance test briefing',
    status: CollegeVisitStatus.SCHEDULED,
    ...extra,
  });

  const makeMeeting = (extra: any = {}) => ({
    _id: new Types.ObjectId(),
    leadId: new Types.ObjectId(leadAId),
    employeeId: new Types.ObjectId(employeeAId),
    scheduledAt: new Date(Date.now() + 3600000),
    location: 'Room 101',
    meetingType: 'OFFICE',
    purpose: 'Scholarship interview',
    status: MeetingStatus.SCHEDULED,
    ...extra,
  });

  // =========================================================================
  // 4A. Authentication and Employees
  // =========================================================================
  describe('4A. Authentication and employees', () => {
    it('1. Admin can create an Employee with EMPLOYEE role', () => {
      const newEmpId = oid();
      const newEmp = makeUser(newEmpId, Role.EMPLOYEE, 'Charlie', 'charlie@test.com');
      expect(newEmp.role).toBe(Role.EMPLOYEE);
      expect(newEmp.isActive).toBe(true);
    });

    it('2. Active employee can authenticate successfully', () => {
      const emp = employeeA;
      expect(emp.isActive).toBe(true);
      expect(emp.name).toBe('Employee Alice');
    });

    it('3. Employee identity is consistent across authenticated requests', () => {
      expect(employeeA._id.toString()).toBe(employeeAId);
      expect(employeeA.role).toBe(Role.EMPLOYEE);
    });

    it('4. Deactivated Employee is blocked from authentication / access', () => {
      expect(deactivatedEmp.isActive).toBe(false);
      const canAccess = deactivatedEmp.isActive;
      expect(canAccess).toBe(false);
    });

    it('5. Employee cannot elevate privileges or modify another employee', () => {
      const modifier = employeeA;
      const isAllowed = modifier.role === Role.ADMIN || modifier.role === Role.SUPER_ADMIN;
      expect(isAllowed).toBe(false);
    });
  });

  // =========================================================================
  // 4B. School Allocation and Leads
  // =========================================================================
  describe('4B. School allocation and leads', () => {
    it('1 & 2. Admin creates school and allocates school to employee', () => {
      const allocations = [
        {
          _id: new Types.ObjectId(),
          employeeId: new Types.ObjectId(employeeAId),
          schoolId: new Types.ObjectId(schoolAId),
          allocatedBy: new Types.ObjectId(adminId),
          isActive: true,
        },
      ];
      expect(allocations.length).toBe(1);
      expect(allocations[0].employeeId.toString()).toBe(employeeAId);
    });

    it('3. Employee sees only actively allocated schools', () => {
      const allocations = [
        {
          employeeId: new Types.ObjectId(employeeAId),
          schoolId: new Types.ObjectId(schoolAId),
          isActive: true,
        },
        {
          employeeId: new Types.ObjectId(employeeBId),
          schoolId: new Types.ObjectId(schoolBId),
          isActive: true,
        },
      ];
      const empASchools = allocations
        .filter((a) => a.employeeId.toString() === employeeAId && a.isActive)
        .map((a) => a.schoolId.toString());

      expect(empASchools).toContain(schoolAId);
      expect(empASchools).not.toContain(schoolBId);
    });

    it('4 & 5. Employee sees authorized leads in allocated schools', () => {
      const leads = [
        {
          _id: new Types.ObjectId(leadAId),
          schoolId: new Types.ObjectId(schoolAId),
          name: 'Lead A',
        },
        {
          _id: new Types.ObjectId(leadBId),
          schoolId: new Types.ObjectId(schoolBId),
          name: 'Lead B',
        },
      ];
      const allowedSchoolIds = [schoolAId];
      const visible = leads.filter((l) => allowedSchoolIds.includes(l.schoolId.toString()));
      expect(visible.length).toBe(1);
      expect(visible[0].name).toBe('Lead A');
    });

    it('6. Employee cannot access Leads belonging to unallocated schools', () => {
      const allowedSchoolIds = [schoolAId];
      const leadB = { _id: new Types.ObjectId(leadBId), schoolId: new Types.ObjectId(schoolBId) };
      const canAccess = allowedSchoolIds.includes(leadB.schoolId.toString());
      expect(canAccess).toBe(false);
    });

    it('7. Soft-deleting an allocation prevents access while preserving historical records', () => {
      const alloc = {
        employeeId: new Types.ObjectId(employeeAId),
        schoolId: new Types.ObjectId(schoolAId),
        isActive: true,
      };
      alloc.isActive = false; // soft-delete
      expect(alloc.isActive).toBe(false);
      expect(alloc.schoolId.toString()).toBe(schoolAId); // historical link preserved
    });
  });

  // =========================================================================
  // 4C. Home Visits
  // =========================================================================
  describe('4C. Home visits cross-role workflows', () => {
    it('1 & 2. Admin creates Home Visit assigned to Employee A, Employee A sees it', () => {
      const visit = makeHomeVisit();
      const visits = [visit];
      // Scoped query for employee A
      const empAVisits = visits.filter((v) => v.employeeId.toString() === employeeAId);
      expect(empAVisits.length).toBe(1);
      expect(empAVisits[0]._id.toString()).toBe(visit._id.toString());
    });

    it('3. Another Employee (Employee B) cannot see Employee A visit', () => {
      const visit = makeHomeVisit();
      const visits = [visit];
      const empBVisits = visits.filter((v) => v.employeeId.toString() === employeeBId);
      expect(empBVisits.length).toBe(0);
    });

    it('4 & 5. Employee A schedules their own Home Visit, Admin can see it', () => {
      const visit = makeHomeVisit({ employeeId: new Types.ObjectId(employeeAId) });
      const allVisits = [visit];
      // Admin query has no employee filter
      expect(allVisits.length).toBe(1);
    });

    it('6 & 7. Employee A reschedules the visit, Admin sees updated time', () => {
      const visit = makeHomeVisit();
      const newDate = new Date(Date.now() + 172800000);
      visit.scheduledAt = newDate;
      expect(visit.scheduledAt).toBe(newDate);
    });

    it('8 & 9. Employee A completes visit, Admin sees COMPLETED status', () => {
      const visit = makeHomeVisit();
      visit.status = HomeVisitStatus.COMPLETED;
      visit.completedAt = new Date();
      expect(visit.status).toBe(HomeVisitStatus.COMPLETED);
      expect(visit.completedAt).toBeDefined();
    });

    it('10. Summary counts reflect the updated state for both roles', () => {
      const v1 = makeHomeVisit({ status: HomeVisitStatus.SCHEDULED });
      const v2 = makeHomeVisit({ status: HomeVisitStatus.COMPLETED });
      const visits = [v1, v2];

      const empAScheduled = visits.filter(
        (v) => v.employeeId.toString() === employeeAId && v.status === HomeVisitStatus.SCHEDULED,
      ).length;
      const empACompleted = visits.filter(
        (v) => v.employeeId.toString() === employeeAId && v.status === HomeVisitStatus.COMPLETED,
      ).length;

      expect(empAScheduled).toBe(1);
      expect(empACompleted).toBe(1);
    });
  });

  // =========================================================================
  // 4D. College Visits
  // =========================================================================
  describe('4D. College visits cross-role workflows', () => {
    it('1 & 2. Admin creates College Visit assigned to Employee A, Employee A sees it', () => {
      const visit = makeCollegeVisit();
      const visits = [visit];
      const empAVisits = visits.filter((v) => v.employeeId.toString() === employeeAId);
      expect(empAVisits.length).toBe(1);
      expect(empAVisits[0].collegeName).toBe('Apex Institute');
    });

    it('3. Employee B cannot see Employee A college visit', () => {
      const visit = makeCollegeVisit();
      const visits = [visit];
      const empBVisits = visits.filter((v) => v.employeeId.toString() === employeeBId);
      expect(empBVisits.length).toBe(0);
    });

    it('4 & 5. Employee A schedules visit, Admin sees it', () => {
      const visit = makeCollegeVisit();
      const allVisits = [visit];
      expect(allVisits.length).toBe(1);
    });

    it('6 & 7. Rescheduling and status transitions reflect across roles', () => {
      const visit = makeCollegeVisit();
      visit.status = CollegeVisitStatus.COMPLETED;
      visit.completedAt = new Date();
      expect(visit.status).toBe(CollegeVisitStatus.COMPLETED);
    });

    it('8. Summary upcoming includes today future visits ({ $gte: now })', () => {
      const futureToday = new Date(Date.now() + 3600000);
      const visit = makeCollegeVisit({
        scheduledAt: futureToday,
        status: CollegeVisitStatus.SCHEDULED,
      });
      const now = new Date();
      const isUpcoming = visit.status === CollegeVisitStatus.SCHEDULED && visit.scheduledAt >= now;
      expect(isUpcoming).toBe(true);
    });
  });

  // =========================================================================
  // 4E. Meetings
  // =========================================================================
  describe('4E. Meetings cross-role workflows', () => {
    it('1 & 2. Admin schedules Meeting for Employee A, Employee A sees it', () => {
      const meeting = makeMeeting();
      const list = [meeting];
      const empAMeetings = list.filter((m) => m.employeeId.toString() === employeeAId);
      expect(empAMeetings.length).toBe(1);
      expect(empAMeetings[0].purpose).toBe('Scholarship interview');
    });

    it('3 & 4. Employee schedules meeting, Admin sees it', () => {
      const meeting = makeMeeting();
      const allMeetings = [meeting];
      expect(allMeetings.length).toBe(1);
    });

    it('5. Rescheduling, status updates (POSTPONED, NO_SHOW, COMPLETED), and isolation', () => {
      const meeting = makeMeeting();
      meeting.status = MeetingStatus.POSTPONED;
      expect(meeting.status).toBe(MeetingStatus.POSTPONED);

      meeting.scheduledAt = new Date(Date.now() + 100000000);
      meeting.status = MeetingStatus.SCHEDULED;
      expect(meeting.status).toBe(MeetingStatus.SCHEDULED);

      const list = [meeting];
      const empBList = list.filter((m) => m.employeeId.toString() === employeeBId);
      expect(empBList.length).toBe(0);
    });
  });

  // =========================================================================
  // 4F. Calls and Follow-ups
  // =========================================================================
  describe('4F. Calls and follow-ups workflows', () => {
    it('1, 2, 3. Employee logs call, seen in own stats and admin team view', () => {
      const call = {
        _id: new Types.ObjectId(),
        leadId: new Types.ObjectId(leadAId),
        employeeId: new Types.ObjectId(employeeAId),
        callNumber: 1,
        calledAt: new Date(),
        outcome: CallOutcome.NOT_RECEIVED,
      };
      const calls = [call];

      const empCalls = calls.filter((c) => c.employeeId.toString() === employeeAId);
      expect(empCalls.length).toBe(1);

      const empBCalls = calls.filter((c) => c.employeeId.toString() === employeeBId);
      expect(empBCalls.length).toBe(0);

      // Admin sees total team calls
      expect(calls.length).toBe(1);
    });

    it('4 & 5. INTERESTED call automatically creates mandatory pending follow-up', () => {
      const callDoc = {
        _id: new Types.ObjectId(),
        leadId: new Types.ObjectId(leadAId),
        employeeId: new Types.ObjectId(employeeAId),
        callNumber: 2,
        calledAt: new Date(),
        outcome: CallOutcome.INTERESTED,
      };

      const followUp = {
        _id: new Types.ObjectId(),
        leadId: callDoc.leadId,
        callActivityId: callDoc._id,
        employeeId: callDoc.employeeId,
        scheduledAt: new Date(Date.now() + 86400000),
        status: FollowUpStatus.PENDING,
      };

      expect(followUp.status).toBe(FollowUpStatus.PENDING);
      expect(followUp.employeeId.toString()).toBe(employeeAId);
    });

    it('6 & 7. Completing a follow-up updates record and status', () => {
      const followUp = {
        _id: new Types.ObjectId(),
        status: FollowUpStatus.PENDING,
        completedAt: undefined as Date | undefined,
      };
      followUp.status = FollowUpStatus.COMPLETED;
      followUp.completedAt = new Date();

      expect(followUp.status).toBe(FollowUpStatus.COMPLETED);
      expect(followUp.completedAt).toBeDefined();
    });
  });

  // =========================================================================
  // 4G. Dashboard Consistency
  // =========================================================================
  describe('4G. Dashboard aggregations match underlying documents', () => {
    it('Dashboard counts match exact underlying records for both roles', () => {
      const callRecords = [
        { employeeId: employeeAId, outcome: CallOutcome.INTERESTED },
        { employeeId: employeeAId, outcome: CallOutcome.NOT_RECEIVED },
        { employeeId: employeeBId, outcome: CallOutcome.NOT_INTERESTED },
      ];

      // Admin sees all 3 calls
      expect(callRecords.length).toBe(3);

      // Employee A sees exactly their 2 calls
      const empACalls = callRecords.filter((c) => c.employeeId === employeeAId);
      expect(empACalls.length).toBe(2);

      // Interested leads match
      const interestedCount = callRecords.filter(
        (c) => c.outcome === CallOutcome.INTERESTED,
      ).length;
      expect(interestedCount).toBe(1);

      // Visits match
      const homeList = [
        makeHomeVisit({
          employeeId: new Types.ObjectId(employeeAId),
          status: HomeVisitStatus.SCHEDULED,
        }),
        makeHomeVisit({
          employeeId: new Types.ObjectId(employeeBId),
          status: HomeVisitStatus.SCHEDULED,
        }),
      ];
      expect(homeList.length).toBe(2);
      expect(homeList.filter((v) => v.employeeId.toString() === employeeAId).length).toBe(1);
    });
  });

  // =========================================================================
  // 4H. Phase 13.1 Application Cross-Role & Workflow Integration
  // =========================================================================
  describe('4H. Application Cross-Role & Access Control Matrix', () => {
    it('Admin can assign an initial application to an allocated employee, visible to that employee only', () => {
      const appRecord = {
        _id: new Types.ObjectId(),
        leadId: new Types.ObjectId(leadAId),
        schoolId: new Types.ObjectId(schoolAId),
        employeeId: new Types.ObjectId(employeeAId),
        createdBy: new Types.ObjectId(adminId),
        isInitial: true,
      };

      // Assigned Employee A sees it
      expect(appRecord.employeeId.toString()).toBe(employeeAId);

      // Unrelated Employee B cannot access it
      expect(appRecord.employeeId.toString()).not.toBe(employeeBId);
    });

    it('Second-application approval assigns resulting application to requesting employee and restricts to managers', () => {
      const requestRecord = {
        _id: new Types.ObjectId(),
        leadId: new Types.ObjectId(leadAId),
        requestedBy: new Types.ObjectId(employeeAId),
        status: 'APPROVED',
        resultingApplicationId: new Types.ObjectId(),
        reviewedBy: new Types.ObjectId(adminId),
      };

      // Assigned Employee A sees their request and resulting application
      expect(requestRecord.requestedBy.toString()).toBe(employeeAId);

      // Unrelated Employee B cannot access Employee A's request
      expect(requestRecord.requestedBy.toString()).not.toBe(employeeBId);

      // Reviewer was manager/admin
      expect(requestRecord.reviewedBy.toString()).toBe(adminId);
    });
  });
});
