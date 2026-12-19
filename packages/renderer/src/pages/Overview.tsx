import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';
import type { Page } from '../App';
import DemoDataControls from '../components/DemoDataControls';
import { CallTrendChart, DonutChart, FunnelBars } from '../components/Charts';

interface OverviewProps {
  token: string;
  role: string;
  onNavigate?: (page: Page) => void;
  onOpenProfile?: (leadId: string) => void;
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
}

interface HomeVisitSummary {
  counts: Record<string, number>;
  todayScheduled: number;
  upcoming: number;
  completed: number;
}

interface CollegeVisitSummary {
  todayScheduled: number;
  upcoming: number;
  completed: number;
}

interface ApplicationSummary {
  counts: Record<string, number>;
  pendingRequests: number;
  feeTotals?: {
    totalFee: number;
    totalPaid: number;
    totalPending: number;
    paidCount: number;
    partialCount: number;
    unpaidCount: number;
  };
}

const formatINR = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);

export default function Overview({
  token,
  role,
  onNavigate,
  onOpenProfile,
}: OverviewProps): React.JSX.Element {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';

  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('month');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [stats, setStats] = useState<PerformanceStats | null>(null);
  const [dailyReport, setDailyReport] = useState<DailyReportItem[]>([]);
  const [pendingFollowUps, setPendingFollowUps] = useState<PendingFollowUpItem[]>([]);
  const [totalLeads, setTotalLeads] = useState<number>(0);
  const [meetingSummary, setMeetingSummary] = useState<MeetingSummary | null>(null);
  const [homeVisitSummary, setHomeVisitSummary] = useState<HomeVisitSummary | null>(null);
  const [collegeVisitSummary, setCollegeVisitSummary] = useState<CollegeVisitSummary | null>(null);
  const [applicationSummary, setApplicationSummary] = useState<ApplicationSummary | null>(null);
  const [loading, setLoading] = useState(true);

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

  const fetchFollowUps = useCallback(async () => {
    try {
      const data: any = await apiFetch('/follow-ups?status=PENDING&limit=6', token);
      setPendingFollowUps(data.data ?? []);
    } catch {
      setPendingFollowUps([]);
    }
  }, [token]);

  const fetchExtras = useCallback(async () => {
    const [leadsRes, meet, hv, cv, apps] = await Promise.all([
      apiFetch('/leads?limit=1', token).catch(() => ({ total: 0 })),
      apiFetch('/meetings/summary', token).catch(() => null),
      apiFetch('/home-visits/summary', token).catch(() => null),
      apiFetch('/college-visits/summary', token).catch(() => null),
      apiFetch('/applications/summary', token).catch(() => null),
    ]);
    setTotalLeads(leadsRes?.total ?? 0);
    setMeetingSummary(meet);
    setHomeVisitSummary(hv);
    setCollegeVisitSummary(cv);
    setApplicationSummary(apps);
  }, [token]);

  useEffect(() => {
    void fetchStats();
    void fetchDaily();
    void fetchFollowUps();
    void fetchExtras();
  }, [fetchStats, fetchDaily, fetchFollowUps, fetchExtras]);

  const handleCompleteFollowUp = async (id: string) => {
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      void fetchFollowUps();
      void fetchStats();
    } catch (e: any) {
      alert(e.message ?? 'Failed to update follow-up');
    }
  };

  // Aggregate dailyReport by date for the 14-day trend chart
  const trendData = useMemo(() => {
    const byDate = new Map<string, { total: number; interested: number }>();
    for (const row of dailyReport) {
      const prev = byDate.get(row.date) ?? { total: 0, interested: 0 };
      prev.total += row.totalCalls;
      prev.interested += row.interested;
      byDate.set(row.date, prev);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([date, vals]) => ({
        label: date.slice(5), // MM-DD
        total: vals.total,
        interested: vals.interested,
      }));
  }, [dailyReport]);

  const totalApps = applicationSummary
    ? Object.values(applicationSummary.counts).reduce((sum, val) => sum + val, 0)
    : 0;
  const approvedApps = applicationSummary?.counts.APPROVED ?? 0;

  const totalEngagements =
    (meetingSummary
      ? Object.values(meetingSummary.counts).reduce((s, v) => s + v, 0)
      : 0) +
    (homeVisitSummary ? homeVisitSummary.upcoming + homeVisitSummary.completed : 0) +
    (collegeVisitSummary ? collegeVisitSummary.upcoming + collegeVisitSummary.completed : 0);

  const interestedRate =
    stats && stats.totalCalls > 0 ? Math.round((stats.interested / stats.totalCalls) * 100) : 0;

  const feeTotals = applicationSummary?.feeTotals;
  const collectionPct =
    feeTotals && feeTotals.totalFee > 0
      ? Math.round((feeTotals.totalPaid / feeTotals.totalFee) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Period Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            {isManager ? 'Executive Admissions Dashboard' : 'My Admissions Workspace'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {isManager
              ? selectedEmpId
                ? 'Inspecting individual counsellor metrics.'
                : 'Real-time enquiry funnel, call analytics, visits, and fee collections.'
              : 'Track your daily calls, scheduled follow-ups, visits, and applications.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isManager && selectedEmpId && (
            <button
              type="button"
              onClick={() => setSelectedEmpId('')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              ← Back to Team
            </button>
          )}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {(['today', 'week', 'month'] as const).map((p) => {
              const labels = { today: 'Today', week: 'This Week', month: 'This Month' };
              const isActive = period === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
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

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Leads
            </p>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
              {stats?.byPeriod.today ?? 0} calls today
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">{totalLeads}</p>
          <p className="mt-1 text-xs text-slate-500">
            {stats?.byPeriod.month ?? 0} calls logged this month
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Interest Rate ({period})
            </p>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              {stats?.interested ?? 0} interested
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">{interestedRate}%</p>
          <p className="mt-1 text-xs text-slate-500">
            Out of {stats?.totalCalls ?? 0} calls in selected period
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Pipeline &amp; Admissions
            </p>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
              {approvedApps} approved
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">{totalApps}</p>
          <p className="mt-1 text-xs text-slate-500">
            {applicationSummary?.pendingRequests ?? 0} pending 2nd-app request(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Fee Collected
            </p>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
              {collectionPct}% collected
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {formatINR(feeTotals?.totalPaid ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Pending: {formatINR(feeTotals?.totalPending ?? 0)}
          </p>
        </div>
      </div>

      {/* Analytics & Charts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Call Activity Trend</h3>
              <p className="text-xs text-slate-500">Daily total vs interested calls (recent 10 active days)</p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Full reports →
              </button>
            )}
          </div>
          <CallTrendChart data={trendData} />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Call Outcomes ({period.toUpperCase()})
              </h3>
              <p className="text-xs text-slate-500">Outcome distribution &amp; pickup conversion</p>
            </div>
          </div>
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading chart…</div>
          ) : (
            <DonutChart
              centerLabel="Interest Rate"
              centerValue={`${interestedRate}%`}
              segments={[
                { label: 'Interested', value: stats?.interested ?? 0, color: '#10b981' },
                { label: 'Not Received', value: stats?.notReceived ?? 0, color: '#64748b' },
                { label: 'Not Interested', value: stats?.notInterested ?? 0, color: '#ef4444' },
              ]}
            />
          )}
        </section>
      </div>

      {/* Admission Funnel + Field Engagements + Application Stage Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Admission Conversion Funnel</h3>
              <p className="text-xs text-slate-500">Enquiry to confirmed admission progression</p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('pipeline')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Open pipeline →
              </button>
            )}
          </div>
          <FunnelBars
            stages={[
              { label: 'Total Student Leads', value: totalLeads, colorClass: 'bg-blue-500' },
              {
                label: `Interested Calls (${period})`,
                value: stats?.interested ?? 0,
                colorClass: 'bg-emerald-500',
              },
              {
                label: 'Meetings & Visits',
                value: totalEngagements,
                colorClass: 'bg-indigo-500',
              },
              { label: 'Applications Created', value: totalApps, colorClass: 'bg-violet-500' },
              {
                label: 'Approved Admissions',
                value: approvedApps,
                colorClass: 'bg-teal-600',
              },
            ]}
          />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Field Activity &amp; Pipeline Snapshot</h3>
              <p className="text-xs text-slate-500">Scheduled engagements and application stages</p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Fee tracking →
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onNavigate?.('meetings')}
              className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
            >
              <p className="text-xs text-slate-500">Meetings</p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {meetingSummary?.upcoming ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {meetingSummary?.today ?? 0} today · {meetingSummary?.counts.COMPLETED ?? 0} done
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('home-visits')}
              className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
            >
              <p className="text-xs text-slate-500">Home Visits</p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {homeVisitSummary?.upcoming ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {homeVisitSummary?.todayScheduled ?? 0} today · {homeVisitSummary?.completed ?? 0} done
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('college-visits')}
              className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-left transition hover:border-blue-200 hover:bg-blue-50/40"
            >
              <p className="text-xs text-slate-500">College Visits</p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {collegeVisitSummary?.upcoming ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {collegeVisitSummary?.todayScheduled ?? 0} today · {collegeVisitSummary?.completed ?? 0} done
              </p>
            </button>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Pending Follow-ups</p>
              <p className="mt-1 text-xl font-bold text-amber-600">
                {stats?.pendingFollowUps ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {stats?.completedFollowUps ?? 0} completed
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Under Review</p>
              <p className="mt-1 text-xl font-bold text-indigo-700">
                {applicationSummary?.counts.UNDER_REVIEW ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {applicationSummary?.counts.SUBMITTED ?? 0} submitted
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Fee Status</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {feeTotals?.paidCount ?? 0} paid
              </p>
              <p className="text-[11px] text-slate-500">
                {feeTotals?.partialCount ?? 0} partial · {feeTotals?.unpaidCount ?? 0} unpaid
              </p>
            </div>
          </div>
        </section>
      </div>

      {isManager && <DemoDataControls token={token} />}

      {/* Admin View: Individual Employee Performance */}
      {isManager && !selectedEmpId && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Counsellor Performance Leaderboard ({period.toUpperCase()})
            </h3>
            <span className="text-xs text-slate-400">Click Inspect to filter dashboard by counsellor</span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                    Counsellor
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
                        type="button"
                        onClick={() => setSelectedEmpId(emp.employeeId)}
                        className="rounded-md px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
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

      {/* Pending Follow-ups Quick View */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {isManager ? 'Upcoming Follow-ups' : 'My Pending Follow-ups'}
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">{pendingFollowUps.length} shown</span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('follow-ups')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Calendar view →
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          {pendingFollowUps.map((fu) => (
            <div
              key={fu._id}
              className="flex flex-col gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">
                  {fu.leadId?._id && onOpenProfile ? (
                    <button
                      type="button"
                      onClick={() => onOpenProfile(fu.leadId._id)}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      {fu.leadId.name}
                    </button>
                  ) : (
                    fu.leadId?.name ?? 'Unknown Lead'
                  )}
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

              <div className="flex items-center gap-2">
                {fu.leadId?._id && onOpenProfile && (
                  <button
                    type="button"
                    onClick={() => onOpenProfile(fu.leadId._id)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCompleteFollowUp(fu._id)}
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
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
