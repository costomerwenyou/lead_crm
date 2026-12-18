import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import DemoDataControls from '../components/DemoDataControls';

interface OverviewProps {
  token: string;
  role: string;
}

interface PerformanceStats {
  period: 'today' | 'week' | 'month';
  startDate: string;
  endDate: string;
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

interface DailyReportItem {
  date: string;
  employeeId: string;
  employeeName: string;
  totalCalls: number;
  interested: number;
  notInterested: number;
  notReceived: number;
}

interface PendingFollowUpItem {
  _id: string;
  leadId: {
    _id: string;
    name: string;
    phone?: string;
    schoolId?: { name: string };
  };
  scheduledAt: string;
  note?: string;
  status: string;
}

interface MeetingSummary {
  counts: Record<string, number>;
  today: number;
  upcoming: number;
  attention: number;
  byEmployee?: Array<{ employeeId: string; name: string; total: number; scheduled: number }>;
}

interface HomeVisitSummary {
  counts: Record<string, number>;
  todayScheduled: number;
  upcoming: number;
  completed: number;
  byEmployee?: Array<{ employeeId: string; name: string; scheduled: number; completed: number }>;
}

interface CollegeVisitSummary {
  todayScheduled: number;
  upcoming: number;
  completed: number;
  byEmployee?: Array<{ employeeId: string; name: string; scheduled: number; completed: number }>;
}

interface ApplicationSummary {
  counts: Record<string, number>;
  pendingRequests: number;
}

export default function Overview({ token, role }: OverviewProps): React.JSX.Element {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';

  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [stats, setStats] = useState<PerformanceStats | null>(null);
  const [dailyReport, setDailyReport] = useState<DailyReportItem[]>([]);
  const [pendingFollowUps, setPendingFollowUps] = useState<PendingFollowUpItem[]>([]);
  const [meetingSummary, setMeetingSummary] = useState<MeetingSummary | null>(null);
  const [homeVisitSummary, setHomeVisitSummary] = useState<HomeVisitSummary | null>(null);
  const [collegeVisitSummary, setCollegeVisitSummary] = useState<CollegeVisitSummary | null>(null);
  const [applicationSummary, setApplicationSummary] = useState<ApplicationSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch performance stats
  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (isManager && selectedEmpId) params.set('employeeId', selectedEmpId);

      const data: PerformanceStats = await apiFetch(`/calls/stats?${params}`, token);
      setStats(data);
    } catch {
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [token, period, selectedEmpId, isManager]);

  // Fetch historical daily report
  const fetchDaily = useCallback(async () => {
    try {
      const params = new URLSearchParams({ days: '14' });
      if (isManager && selectedEmpId) params.set('employeeId', selectedEmpId);

      const data: DailyReportItem[] = await apiFetch(`/calls/stats/daily?${params}`, token);
      setDailyReport(data ?? []);
    } catch {
      setDailyReport([]);
    }
  }, [token, selectedEmpId, isManager]);

  // Fetch pending follow-ups for quick preview
  const fetchFollowUps = useCallback(async () => {
    try {
      const params = new URLSearchParams({ status: 'PENDING', limit: '5' });
      const data: any = await apiFetch(`/follow-ups?${params}`, token);
      setPendingFollowUps(data.data ?? []);
    } catch {
      setPendingFollowUps([]);
    }
  }, [token]);

  const fetchMeetingSummary = useCallback(async () => {
    try {
      setMeetingSummary(await apiFetch('/meetings/summary', token));
    } catch {
      setMeetingSummary(null);
    }
  }, [token]);

  const fetchHomeVisitSummary = useCallback(async () => {
    try {
      setHomeVisitSummary(await apiFetch('/home-visits/summary', token));
    } catch {
      setHomeVisitSummary(null);
    }
  }, [token]);

  const fetchCollegeVisitSummary = useCallback(async () => {
    try {
      setCollegeVisitSummary(await apiFetch('/college-visits/summary', token));
    } catch {
      setCollegeVisitSummary(null);
    }
  }, [token]);

  const fetchApplicationSummary = useCallback(async () => {
    try {
      setApplicationSummary(await apiFetch('/applications/summary', token));
    } catch {
      setApplicationSummary(null);
    }
  }, [token]);

  useEffect(() => {
    fetchStats();
    fetchDaily();
    fetchFollowUps();
    fetchMeetingSummary();
    fetchHomeVisitSummary();
    fetchCollegeVisitSummary();
    fetchApplicationSummary();
  }, [
    fetchStats,
    fetchDaily,
    fetchFollowUps,
    fetchMeetingSummary,
    fetchHomeVisitSummary,
    fetchCollegeVisitSummary,
    fetchApplicationSummary,
  ]);

  const handleCompleteFollowUp = async (id: string) => {
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      fetchFollowUps();
      fetchStats();
    } catch (e: any) {
      alert(e.message ?? 'Failed to update follow-up');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Period Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">
            {isManager ? 'Team Performance Dashboard' : 'My Call Performance'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {isManager
              ? selectedEmpId
                ? 'Inspecting individual employee performance.'
                : 'Team-wide call activity and follow-up metrics.'
              : 'Track your daily calls and scheduled follow-ups.'}
          </p>
        </div>

        {/* Period Selector Tabs */}
        <div className="flex items-center gap-2">
          {isManager && selectedEmpId && (
            <button
              onClick={() => setSelectedEmpId('')}
              className="mr-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              ← Back to Team
            </button>
          )}

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            {(['today', 'week', 'month'] as const).map((p) => {
              const labels = { today: 'Today', week: 'This Week', month: 'This Month' };
              const isActive = period === p;
              return (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {labels[p]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Summary Cards (Always Visible: Today, Week, Month totals) */}
      {meetingSummary && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              {isManager ? 'Team meetings' : 'My meetings'}
            </h3>
            <span className="text-xs text-slate-500">{meetingSummary.upcoming} upcoming</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(isManager
              ? [
                  [
                    'Total team meetings',
                    Object.values(meetingSummary.counts).reduce((sum, value) => sum + value, 0),
                  ],
                  ['Scheduled today', meetingSummary.today],
                  ['Upcoming', meetingSummary.upcoming],
                  ['Completed', meetingSummary.counts.COMPLETED ?? 0],
                ]
              : [
                  ['My scheduled meetings', meetingSummary.counts.SCHEDULED ?? 0],
                  ['My completed meetings', meetingSummary.counts.COMPLETED ?? 0],
                  ['Upcoming meetings', meetingSummary.upcoming],
                  ['Requiring attention', meetingSummary.attention],
                ]
            ).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-800">{value}</p>
              </div>
            ))}
          </div>
          {isManager && meetingSummary.byEmployee?.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {meetingSummary.byEmployee.map((emp) => (
                <span
                  key={emp.employeeId}
                  className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-800"
                >
                  {emp.name}: {emp.scheduled} scheduled
                </span>
              ))}
            </div>
          ) : null}
          {isManager && (
            <p className="mt-2 text-xs text-slate-500">
              Postponed: {meetingSummary.counts.POSTPONED ?? 0} · No-show:{' '}
              {meetingSummary.counts.NO_SHOW ?? 0}
            </p>
          )}
        </section>
      )}

      {homeVisitSummary && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              {isManager ? 'Team home visits' : 'My home visits'}
            </h3>
            <span className="text-xs text-slate-500">{homeVisitSummary.upcoming} upcoming</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Today scheduled', homeVisitSummary.todayScheduled],
              ['Upcoming', homeVisitSummary.upcoming],
              ['Completed', homeVisitSummary.completed],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-800">{value}</p>
              </div>
            ))}
          </div>
          {isManager && homeVisitSummary.byEmployee?.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {homeVisitSummary.byEmployee.map((employee) => (
                <span
                  key={employee.employeeId}
                  className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800"
                >
                  {employee.name}: {employee.scheduled} scheduled · {employee.completed} completed
                </span>
              ))}
            </div>
          ) : null}
        </section>
      )}

      {collegeVisitSummary && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              {isManager ? 'Team college visits' : 'My college visits'}
            </h3>
            <span className="text-xs text-slate-500">{collegeVisitSummary.upcoming} upcoming</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Today scheduled', collegeVisitSummary.todayScheduled],
              ['Upcoming', collegeVisitSummary.upcoming],
              ['Completed', collegeVisitSummary.completed],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-800">{value}</p>
              </div>
            ))}
          </div>
          {isManager && collegeVisitSummary.byEmployee?.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {collegeVisitSummary.byEmployee.map((employee) => (
                <span
                  key={employee.employeeId}
                  className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-800"
                >
                  {employee.name}: {employee.scheduled} scheduled · {employee.completed} completed
                </span>
              ))}
            </div>
          ) : null}
        </section>
      )}

      {applicationSummary && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              {isManager ? 'Team applications' : 'My applications'}
            </h3>
            <span className="text-xs text-purple-600 font-semibold">
              {applicationSummary.pendingRequests} pending 2nd app request(s)
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [
                'Total Applications',
                Object.values(applicationSummary.counts).reduce((sum, val) => sum + val, 0),
              ],
              ['Submitted', applicationSummary.counts.SUBMITTED ?? 0],
              ['Under Review', applicationSummary.counts.UNDER_REVIEW ?? 0],
              ['Approved', applicationSummary.counts.APPROVED ?? 0],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-800">{value}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Today's Calls
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-800">{stats?.byPeriod.today ?? 0}</p>
          <p className="mt-1 text-xs text-slate-500">Total calls recorded today (IST)</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            This Week's Calls
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-800">{stats?.byPeriod.week ?? 0}</p>
          <p className="mt-1 text-xs text-slate-500">Monday through Sunday (IST)</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            This Month's Calls
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-800">{stats?.byPeriod.month ?? 0}</p>
          <p className="mt-1 text-xs text-slate-500">Calendar month (IST)</p>
        </div>
      </div>

      {isManager && <DemoDataControls token={token} />}

      {/* Outcome Breakdown Cards for Selected Period */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-slate-800">
          Calls Outcome Breakdown ({period.toUpperCase()})
        </h3>
        {loading ? (
          <div className="py-6 text-center text-sm text-slate-400">Loading metrics…</div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <div className="rounded-lg bg-blue-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                Total Calls
              </p>
              <p className="mt-2 text-2xl font-bold text-blue-900">{stats?.totalCalls ?? 0}</p>
            </div>

            <div className="rounded-lg bg-emerald-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
                Interested
              </p>
              <p className="mt-2 text-2xl font-bold text-emerald-900">{stats?.interested ?? 0}</p>
            </div>

            <div className="rounded-lg bg-red-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
                Not Interested
              </p>
              <p className="mt-2 text-2xl font-bold text-red-900">{stats?.notInterested ?? 0}</p>
            </div>

            <div className="rounded-lg bg-slate-100 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Not Received
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{stats?.notReceived ?? 0}</p>
            </div>

            <div className="rounded-lg bg-amber-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-600">
                Pending Follow-ups
              </p>
              <p className="mt-2 text-2xl font-bold text-amber-900">
                {stats?.pendingFollowUps ?? 0}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Admin View: Individual Employee Performance Table */}
      {isManager && !selectedEmpId && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              Individual Employee Performance ({period.toUpperCase()})
            </h3>
            <span className="text-xs text-slate-400">Click employee to inspect details</span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                    Employee
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">
                    Total Calls
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-emerald-600">
                    Interested
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-red-600">
                    Not Interested
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">
                    Not Received
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium uppercase tracking-wider text-slate-500">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {(stats?.employees ?? []).map((emp) => (
                  <tr key={emp.employeeId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">
                      {emp.name}
                      <span className="block text-xs font-normal text-slate-400">{emp.email}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold text-slate-800">
                      {emp.totalCalls}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-semibold text-emerald-700">
                      {emp.interested}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-semibold text-red-700">
                      {emp.notInterested}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-medium text-slate-600">
                      {emp.notReceived}
                    </td>
                    <td className="px-4 py-3 text-center text-sm">
                      <button
                        onClick={() => setSelectedEmpId(emp.employeeId)}
                        className="rounded px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
                {(!stats?.employees || stats.employees.length === 0) && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                      No calls recorded for this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historical Daily Performance Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-4 text-sm font-semibold text-slate-800">
          Historical Daily Performance (Past 14 Days)
        </h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Date (IST)
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Employee
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">
                  Total Calls
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-emerald-600">
                  Interested
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-red-600">
                  Not Interested
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">
                  Not Received
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {dailyReport.map((row, idx) => (
                <tr key={`${row.date}-${row.employeeId}-${idx}`} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-sm font-mono text-slate-700">{row.date}</td>
                  <td className="px-4 py-3 text-sm font-medium text-slate-800">
                    {row.employeeName}
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-bold text-slate-800">
                    {row.totalCalls}
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-semibold text-emerald-700">
                    {row.interested}
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-semibold text-red-700">
                    {row.notInterested}
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-medium text-slate-600">
                    {row.notReceived}
                  </td>
                </tr>
              ))}
              {dailyReport.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                    No historical calls recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Follow-ups Quick View */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">
            {isManager ? 'Upcoming Follow-ups (Recent)' : 'My Pending Follow-ups'}
          </h3>
          <span className="text-xs text-slate-500">{pendingFollowUps.length} upcoming</span>
        </div>

        <div className="space-y-2">
          {pendingFollowUps.map((fu) => (
            <div
              key={fu._id}
              className="flex flex-col gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-sm font-medium text-slate-900">
                  {fu.leadId?.name ?? 'Unknown Lead'}
                  {fu.leadId?.schoolId && (
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      ({fu.leadId.schoolId.name})
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  Phone: {fu.leadId?.phone ?? '—'} · Scheduled:{' '}
                  <span className="font-semibold text-slate-700">
                    {new Date(fu.scheduledAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </p>
                {fu.note && <p className="mt-1 text-xs text-slate-600">Note: {fu.note}</p>}
              </div>

              <div>
                <button
                  onClick={() => handleCompleteFollowUp(fu._id)}
                  className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Mark Completed
                </button>
              </div>
            </div>
          ))}
          {pendingFollowUps.length === 0 && (
            <p className="py-4 text-center text-xs text-slate-400">
              No pending follow-ups scheduled.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
