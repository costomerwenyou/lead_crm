import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';
import type { Page } from '../App';
import DemoDataControls from '../components/DemoDataControls';
import { CallTrendChart, DonutChart, FunnelBars } from '../components/Charts';
import { DirectCallButton, toTelHref } from '../components/DirectCallButton';
import { useFeedback } from '../components/FeedbackProvider';
import OverviewTagDrawer, { type OverviewTagKey } from '../components/OverviewTagDrawer';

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
  const { toast } = useFeedback();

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
  const [activeTag, setActiveTag] = useState<OverviewTagKey | null>(null);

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
      toast.success('Follow-up marked completed.');
      void fetchFollowUps();
      void fetchStats();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to update follow-up');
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

  const pipelineRows = [
    { label: 'Leads', value: totalLeads, barClass: 'bg-blue-600 text-white' },
    { label: 'Called', value: stats?.totalCalls ?? 0, barClass: 'bg-blue-500 text-white' },
    { label: 'Interested', value: stats?.interested ?? 0, barClass: 'bg-blue-400 text-white' },
    { label: 'Approved', value: approvedApps, barClass: 'bg-blue-200 text-blue-950' },
  ];
  const pipelineMax = Math.max(1, ...pipelineRows.map((r) => r.value));
  const periodLabel = period === 'today' ? 'Today' : period === 'week' ? 'This week' : 'This month';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Mobile Period + Compact Pipeline */}
      <div className="space-y-4 md:hidden">
        {/* Full-width Mobile Segmented Period Switch */}
        <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1">
          {(['today', 'week', 'month'] as const).map((p) => {
            const labels = { today: 'Today', week: 'Week', month: 'Month' };
            const isActive = period === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${isActive ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
                  }`}
              >
                {labels[p]}
              </button>
            );
          })}
        </div>

        {/* Compact Mobile Pipeline Card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Your pipeline</h3>
            <span className="text-xs font-medium text-slate-500">{periodLabel}</span>
          </div>
          <div className="space-y-2.5">
            {pipelineRows.map((row) => {
              const pct = row.value > 0 ? Math.max(18, Math.round((row.value / pipelineMax) * 100)) : 12;
              return (
                <div key={row.label} className="flex items-center gap-3">
                  <span className="w-20 flex-shrink-0 text-xs font-medium text-slate-600">
                    {row.label}
                  </span>
                  <div className="h-7 flex-1 overflow-hidden rounded-full bg-blue-50/70">
                    <div
                      className={`flex h-full items-center rounded-full px-3 text-xs font-bold transition-all duration-300 ${row.barClass}`}
                      style={{ width: `${pct}%` }}
                    >
                      {row.value}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Desktop/Tablet Header & Period Controls */}
      <div className="hidden flex-col gap-3 sm:flex-row sm:items-center sm:justify-between md:flex">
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
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${isActive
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
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTag('active-leads')}
          className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/40 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:text-xs">
              Active Leads
            </p>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 sm:text-[11px]">
              {stats?.byPeriod.today ?? 0} today
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{totalLeads}</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">
            {stats?.byPeriod.month ?? 0} calls this month
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTag('interested')}
          className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-emerald-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-500/40 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:text-xs">
              Interest Rate
            </p>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 sm:text-[11px]">
              {stats?.interested ?? 0} interested
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{interestedRate}%</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">
            Of {stats?.totalCalls ?? 0} calls ({period})
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTag('pipeline')}
          className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-500/40 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:text-xs">
              Pipeline
            </p>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 sm:text-[11px]">
              {approvedApps} approved
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{totalApps}</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">
            {applicationSummary?.pendingRequests ?? 0} pending 2nd app
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTag('fees')}
          className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-amber-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-amber-500/40 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:text-xs">
              Fee Collected
            </p>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 sm:text-[11px]">
              {collectionPct}%
            </span>
          </div>
          <p className="mt-2 truncate text-2xl font-bold text-slate-900 sm:text-3xl">
            {formatINR(feeTotals?.totalPaid ?? 0)}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500 sm:text-xs">
            Due: {formatINR(feeTotals?.totalPending ?? 0)}
          </p>
        </button>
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
            {/* Fee Tracking link commented out for future update
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Fee tracking →
              </button>
            )}
            */}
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
                  Phone:{' '}
                  {toTelHref(fu.leadId?.phone) ? (
                    <a
                      href={toTelHref(fu.leadId?.phone)!}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      {fu.leadId?.phone}
                    </a>
                  ) : (
                    fu.leadId?.phone ?? '—'
                  )}{' '}
                  · Scheduled:{' '}
                  <span className="font-semibold text-slate-700">
                    {new Date(fu.scheduledAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </p>
                {fu.note && <p className="mt-1 text-xs text-slate-600">Note: {fu.note}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <DirectCallButton phone={fu.leadId?.phone} />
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

      <OverviewTagDrawer
        activeTag={activeTag}
        period={period}
        employeeId={isManager && selectedEmpId ? selectedEmpId : undefined}
        token={token}
        onClose={() => setActiveTag(null)}
        onOpenProfile={onOpenProfile}
      />
    </div>
  );
}
