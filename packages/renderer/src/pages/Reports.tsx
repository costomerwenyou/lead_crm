import React, { useCallback, useEffect, useState } from 'react';
import { API_URL, apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import SearchFilterBar from '../components/SearchFilterBar';

interface ReportsProps {
  token: string;
  role: string;
}

type TabKey =
  | 'daily-calling'
  | 'employee-performance'
  | 'school-wise'
  | 'call-outcomes'
  | 'follow-ups'
  | 'meetings-visits'
  | 'applications';

export default function Reports({ token, role }: ReportsProps): React.JSX.Element {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const { toast } = useFeedback();

  const [activeTab, setActiveTab] = useState<TabKey>('daily-calling');
  const [period, setPeriod] = useState<string>('today');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(false);

  const [employees, setEmployees] = useState<Array<{ _id: string; name: string }>>([]);
  const [schools, setSchools] = useState<Array<{ _id: string; name: string }>>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');

  const [dailyData, setDailyData] = useState<any[]>([]);
  const [employeeData, setEmployeeData] = useState<any[]>([]);
  const [schoolData, setSchoolData] = useState<any[]>([]);
  const [outcomeData, setOutcomeData] = useState<any>(null);
  const [followUpData, setFollowUpData] = useState<any>(null);
  const [visitsData, setVisitsData] = useState<any>(null);
  const [appData, setAppData] = useState<any>(null);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (startDate && endDate) {
      p.set('startDate', startDate);
      p.set('endDate', endDate);
    } else if (period) {
      p.set('period', period);
    }
    if (isManager && selectedEmpId) p.set('employeeId', selectedEmpId);
    if (selectedSchoolId) p.set('schoolId', selectedSchoolId);
    return p.toString();
  }, [startDate, endDate, period, isManager, selectedEmpId, selectedSchoolId]);

  const fetchDropdowns = useCallback(async () => {
    if (!isManager) return;
    try {
      const [empRes, schRes] = await Promise.all([
        apiFetch('/employees', token) as Promise<any>,
        apiFetch('/schools', token) as Promise<any>,
      ]);
      setEmployees(empRes?.data ?? empRes ?? []);
      setSchools(schRes?.data ?? schRes ?? []);
    } catch {
      // non-blocking
    }
  }, [isManager, token]);

  const loadActiveReport = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = buildQuery();
    try {
      if (activeTab === 'daily-calling') {
        const res = await apiFetch(`/reports/daily-calling?${query}`, token);
        setDailyData(Array.isArray(res) ? res : []);
      } else if (activeTab === 'employee-performance') {
        const res = await apiFetch(`/reports/employee-performance?${query}`, token);
        setEmployeeData(Array.isArray(res) ? res : []);
      } else if (activeTab === 'school-wise') {
        const res = await apiFetch(`/reports/school-wise?${query}`, token);
        setSchoolData(Array.isArray(res) ? res : []);
      } else if (activeTab === 'call-outcomes') {
        const res = await apiFetch(`/reports/call-outcomes?${query}`, token);
        setOutcomeData(res);
      } else if (activeTab === 'follow-ups') {
        const res = await apiFetch(`/reports/follow-ups?${query}`, token);
        setFollowUpData(res);
      } else if (activeTab === 'meetings-visits') {
        const res = await apiFetch(`/reports/meetings-visits?${query}`, token);
        setVisitsData(res);
      } else if (activeTab === 'applications') {
        const res = await apiFetch(`/reports/applications?${query}`, token);
        setAppData(res);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, [activeTab, buildQuery, token]);

  useEffect(() => {
    fetchDropdowns();
  }, [fetchDropdowns]);

  useEffect(() => {
    loadActiveReport();
  }, [loadActiveReport]);

  const handleExport = async (type: string) => {
    const query = buildQuery();
    try {
      if (!API_URL) throw new Error('VITE_API_URL is not configured.');
      const res = await fetch(`${API_URL}/reports/export/${type}?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Export request failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-report-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Report exported.');
    } catch (err: any) {
      toast.error(err.message || 'CSV export failed');
    }
  };

  const downloadClientCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleExportActiveTab = () => {
    if (['daily-calling', 'employee-performance', 'school-wise'].includes(activeTab) && isManager) {
      void handleExport(activeTab);
      return;
    }
    if (activeTab === 'daily-calling') {
      downloadClientCsv(
        'daily-calling',
        ['Date', 'Employee', 'Total Calls', 'Unique Leads', 'Not Received', 'Not Interested', 'Interested'],
        dailyData.map((d) => [
          d.date,
          d.employeeName,
          d.totalCalls,
          d.uniqueLeads ?? 0,
          d.notReceived,
          d.notInterested,
          d.interested,
        ]),
      );
    } else if (activeTab === 'employee-performance') {
      downloadClientCsv(
        'employee-performance',
        ['Employee', 'Calls', 'Interested', 'Pending Follow-ups', 'Meetings', 'Applications'],
        employeeData.map((e) => [
          e.name,
          e.totalCalls,
          e.interestedLeads,
          e.pendingFollowUps,
          e.meetingsScheduled,
          e.applicationsCreated,
        ]),
      );
    } else if (activeTab === 'call-outcomes' && outcomeData) {
      downloadClientCsv(
        'call-outcomes',
        ['Outcome', 'Count'],
        [
          ['Total Calls', outcomeData.totalCalls ?? 0],
          ['Interested', outcomeData.interested ?? 0],
          ['Not Interested', outcomeData.notInterested ?? 0],
          ['Not Received', outcomeData.notReceived ?? 0],
        ],
      );
    } else if (activeTab === 'follow-ups' && followUpData) {
      downloadClientCsv(
        'follow-ups-report',
        ['Metric', 'Count'],
        [
          ['Total Follow-ups', followUpData.total ?? 0],
          ['Pending', followUpData.pending ?? 0],
          ['Completed', followUpData.completed ?? 0],
          ['Cancelled', followUpData.cancelled ?? 0],
          ['Overdue', followUpData.overdue ?? 0],
        ],
      );
    } else if (activeTab === 'meetings-visits' && visitsData) {
      downloadClientCsv(
        'meetings-visits-report',
        ['Type', 'Total', 'Scheduled', 'Completed'],
        [
          ['Meetings', visitsData.meetings?.total ?? 0, visitsData.meetings?.scheduled ?? 0, visitsData.meetings?.completed ?? 0],
          ['Home Visits', visitsData.homeVisits?.total ?? 0, visitsData.homeVisits?.scheduled ?? 0, visitsData.homeVisits?.completed ?? 0],
          ['School Visits', visitsData.collegeVisits?.total ?? 0, visitsData.collegeVisits?.scheduled ?? 0, visitsData.collegeVisits?.completed ?? 0],
        ],
      );
    } else if (activeTab === 'applications' && appData) {
      downloadClientCsv(
        'applications-report',
        ['Status / Metric', 'Count'],
        Object.entries(appData.counts ?? appData ?? {}).map(([k, v]) => [k, Number(v ?? 0)]),
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reports &amp; Exports</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {isManager
              ? 'Organization-wide calling performance, school allocations, visits, and application metrics.'
              : 'Your individual calling, follow-up, and application activity reports.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportActiveTab}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Print / PDF
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search employee, school, code, or date..."
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        hasActiveFilters={Boolean(
          period !== 'today' || startDate || endDate || selectedEmpId || selectedSchoolId,
        )}
        filterAriaLabel="Toggle report filters"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Period</label>
            <select
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setStartDate('');
                setEndDate('');
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">This Week (Mon-Sun)</option>
              <option value="last7days">Last 7 Days</option>
              <option value="month">This Month</option>
              <option value="last30days">Last 30 Days</option>
              <option value="prev_month">Previous Month</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          {isManager && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Employee</label>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-slate-600">School</label>
              <select
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">All Schools</option>
                {schools.map((sch) => (
                  <option key={sch._id} value={sch._id}>
                    {sch.name}
                  </option>
                ))}
              </select>
            </div>
            {(period !== 'today' || startDate || endDate || selectedEmpId || selectedSchoolId) && (
              <button
                type="button"
                onClick={() => {
                  setPeriod('today');
                  setStartDate('');
                  setEndDate('');
                  setSelectedEmpId('');
                  setSelectedSchoolId('');
                }}
                className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </SearchFilterBar>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200">
        {[
          ['daily-calling', 'Daily Calling'],
          ['employee-performance', 'Employee Performance'],
          ['school-wise', 'School-Wise'],
          ['call-outcomes', 'Call Outcomes'],
          ['follow-ups', 'Follow-Ups'],
          ['meetings-visits', 'Meetings & Visits'],
          ['applications', 'Applications'],
        ].map(([key, label]) => {
          if (key === 'school-wise' && !isManager) return null;
          return (
            <button
              key={key}
              onClick={() => setActiveTab(key as TabKey)}
              className={`border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${activeTab === key
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* States */}
      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {loading && (
        <div className="py-8 text-center text-xs text-slate-400">Loading report data…</div>
      )}

      {/* Content */}
      {!loading && (
        <>
          {/* TAB 1: Daily Calling */}
          {activeTab === 'daily-calling' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Date</th>
                    <th className="px-4 py-3 text-left font-medium">Employee</th>
                    <th className="px-4 py-3 text-right font-medium">Total Calls</th>
                    <th className="px-4 py-3 text-right font-medium">Unique Leads</th>
                    <th className="px-4 py-3 text-right font-medium">Not Received</th>
                    <th className="px-4 py-3 text-right font-medium">Not Interested</th>
                    <th className="px-4 py-3 text-right font-medium text-emerald-600">
                      Interested
                    </th>
                    <th className="px-4 py-3 text-right font-medium text-blue-600">
                      Follow-ups Gen
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {dailyData
                    .filter((d) => {
                      if (!search.trim()) return true;
                      const q = search.trim().toLowerCase();
                      return `${d.date} ${d.employeeName}`.toLowerCase().includes(q);
                    })
                    .map((d, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-medium text-slate-700">{d.date}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{d.employeeName}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">
                        {d.totalCalls}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {d.uniqueLeadsContacted}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">{d.notReceived}</td>
                      <td className="px-4 py-3 text-right text-amber-700">{d.notInterested}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {d.interested}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-blue-700">
                        {d.followUpsGenerated}
                      </td>
                    </tr>
                  ))}
                  {dailyData.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                        No call activity recorded for this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 2: Employee Performance */}
          {activeTab === 'employee-performance' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Employee</th>
                    <th className="px-4 py-3 text-right font-medium">Schools</th>
                    <th className="px-4 py-3 text-right font-medium">Calls</th>
                    <th className="px-4 py-3 text-right font-medium">Unique Leads</th>
                    <th className="px-4 py-3 text-right font-medium text-emerald-600">
                      Interested
                    </th>
                    <th className="px-4 py-3 text-right font-medium">Pending F/U</th>
                    <th className="px-4 py-3 text-right font-medium">Meetings</th>
                    <th className="px-4 py-3 text-right font-medium">Home Visits</th>
                    <th className="px-4 py-3 text-right font-medium">School Visits</th>
                    <th className="px-4 py-3 text-right font-medium text-blue-600">Apps Created</th>
                    <th className="px-4 py-3 text-right font-medium text-emerald-600">
                      Apps Approved
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {employeeData
                    .filter((e) => {
                      if (!search.trim()) return true;
                      const q = search.trim().toLowerCase();
                      return `${e.name} ${e.email}`.toLowerCase().includes(q);
                    })
                    .map((e) => (
                    <tr key={e.employeeId} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{e.name}</p>
                        <p className="text-[10px] text-slate-400">{e.email}</p>
                      </td>
                      <td className="px-4 py-3 text-right">{e.assignedSchoolCount}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">
                        {e.totalCalls}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {e.uniqueLeadsContacted}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {e.interestedLeads}
                      </td>
                      <td className="px-4 py-3 text-right text-purple-700">{e.pendingFollowUps}</td>
                      <td className="px-4 py-3 text-right">
                        {e.meetingsScheduled} ({e.meetingsCompleted} done)
                      </td>
                      <td className="px-4 py-3 text-right">{e.homeVisitsCompleted}</td>
                      <td className="px-4 py-3 text-right">{e.collegeVisitsCompleted}</td>
                      <td className="px-4 py-3 text-right font-medium text-blue-700">
                        {e.applicationsCreated}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        {e.applicationsApproved}
                      </td>
                    </tr>
                  ))}
                  {employeeData.length === 0 && (
                    <tr>
                      <td colSpan={11} className="px-4 py-8 text-center text-slate-400">
                        No employee performance data recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: School-Wise */}
          {activeTab === 'school-wise' && isManager && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">School</th>
                    <th className="px-4 py-3 text-left font-medium">Allocated Employees</th>
                    <th className="px-4 py-3 text-right font-medium">Leads</th>
                    <th className="px-4 py-3 text-right font-medium">Calls</th>
                    <th className="px-4 py-3 text-right font-medium text-emerald-600">
                      Interested
                    </th>
                    <th className="px-4 py-3 text-right font-medium">F/U</th>
                    <th className="px-4 py-3 text-right font-medium">Meetings</th>
                    <th className="px-4 py-3 text-right font-medium">Home Visits</th>
                    <th className="px-4 py-3 text-right font-medium">School Visits</th>
                    <th className="px-4 py-3 text-right font-medium text-blue-600">Apps</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {schoolData
                    .filter((s) => {
                      if (!search.trim()) return true;
                      const q = search.trim().toLowerCase();
                      return `${s.name} ${s.code} ${s.city ?? ''} ${(s.allocatedEmployees ?? []).join(' ')}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .map((s) => (
                    <tr key={s.schoolId} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{s.name}</p>
                        <p className="text-[10px] text-slate-400">
                          {s.code} · {s.city || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {s.allocatedEmployees?.length > 0
                          ? s.allocatedEmployees.join(', ')
                          : 'None'}
                      </td>
                      <td className="px-4 py-3 text-right">{s.totalLeads}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">
                        {s.totalCalls}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {s.interestedLeads}
                      </td>
                      <td className="px-4 py-3 text-right">{s.followUps}</td>
                      <td className="px-4 py-3 text-right">{s.meetings}</td>
                      <td className="px-4 py-3 text-right">{s.homeVisits}</td>
                      <td className="px-4 py-3 text-right">{s.collegeVisits}</td>
                      <td className="px-4 py-3 text-right font-bold text-blue-700">
                        {s.applications}
                      </td>
                    </tr>
                  ))}
                  {schoolData.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                        No schools registered.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: Call Outcome Analytics */}
          {activeTab === 'call-outcomes' && outcomeData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-semibold uppercase text-slate-400">Total Calls</p>
                  <p className="mt-1 text-2xl font-bold text-slate-800">
                    {outcomeData.totals.total}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <p className="text-xs font-semibold uppercase text-emerald-600">Interested</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-900">
                    {outcomeData.totals.interested} ({outcomeData.percentages.interested}%)
                  </p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
                  <p className="text-xs font-semibold uppercase text-amber-600">Not Interested</p>
                  <p className="mt-1 text-2xl font-bold text-amber-900">
                    {outcomeData.totals.notInterested} ({outcomeData.percentages.notInterested}%)
                  </p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase text-slate-500">Not Received</p>
                  <p className="mt-1 text-2xl font-bold text-slate-700">
                    {outcomeData.totals.notReceived} ({outcomeData.percentages.notReceived}%)
                  </p>
                </div>
              </div>

              {/* Outcome Visual Bars */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-slate-800">Outcome Proportions</h3>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                      <span>Interested</span>
                      <span>{outcomeData.percentages.interested}%</span>
                    </div>
                    <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${outcomeData.percentages.interested}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                      <span>Not Interested</span>
                      <span>{outcomeData.percentages.notInterested}%</span>
                    </div>
                    <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{ width: `${outcomeData.percentages.notInterested}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                      <span>Not Received</span>
                      <span>{outcomeData.percentages.notReceived}%</span>
                    </div>
                    <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-400 rounded-full"
                        style={{ width: `${outcomeData.percentages.notReceived}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: Follow-Up Report */}
          {activeTab === 'follow-ups' && followUpData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-semibold uppercase text-slate-400">Total Follow-Ups</p>
                  <p className="mt-1 text-2xl font-bold text-slate-800">{followUpData.total}</p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
                  <p className="text-xs font-semibold uppercase text-amber-600">Pending</p>
                  <p className="mt-1 text-2xl font-bold text-amber-900">{followUpData.pending}</p>
                </div>
                <div className="rounded-xl border border-red-100 bg-red-50 p-4">
                  <p className="text-xs font-semibold uppercase text-red-600">Overdue Pending</p>
                  <p className="mt-1 text-2xl font-bold text-red-900">
                    {followUpData.overduePending}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                  <p className="text-xs font-semibold uppercase text-emerald-600">Completed</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-900">
                    {followUpData.completed}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-3">
                  Originating Activity Source
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">From Calls</p>
                    <p className="mt-1 text-xl font-bold text-slate-800">
                      {followUpData.bySource.calls}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">From Meetings</p>
                    <p className="mt-1 text-xl font-bold text-slate-800">
                      {followUpData.bySource.meetings}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">From Home Visits</p>
                    <p className="mt-1 text-xl font-bold text-slate-800">
                      {followUpData.bySource.homeVisits}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">From School Visits</p>
                    <p className="mt-1 text-xl font-bold text-slate-800">
                      {followUpData.bySource.collegeVisits}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: Meetings & Visits */}
          {activeTab === 'meetings-visits' && visitsData && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                {/* Meetings */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold text-slate-800 border-b pb-2">Meetings</h3>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Total</span>
                    <span className="font-bold text-slate-800">{visitsData.meetings.total}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Scheduled / Upcoming</span>
                    <span className="font-semibold text-blue-600">
                      {visitsData.meetings.upcoming}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Overdue</span>
                    <span className="font-semibold text-red-600">
                      {visitsData.meetings.overdueScheduled}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Completed</span>
                    <span className="font-semibold text-emerald-600">
                      {visitsData.meetings.completed}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Cancelled / No Show</span>
                    <span className="text-slate-600">
                      {visitsData.meetings.cancelled + visitsData.meetings.noShow}
                    </span>
                  </div>
                </div>

                {/* Home Visits */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold text-slate-800 border-b pb-2">Home Visits</h3>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Total</span>
                    <span className="font-bold text-slate-800">{visitsData.homeVisits.total}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Scheduled</span>
                    <span className="font-semibold text-blue-600">
                      {visitsData.homeVisits.scheduled}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Overdue</span>
                    <span className="font-semibold text-red-600">
                      {visitsData.homeVisits.overdueScheduled}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Completed</span>
                    <span className="font-semibold text-emerald-600">
                      {visitsData.homeVisits.completed}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Cancelled</span>
                    <span className="text-slate-600">{visitsData.homeVisits.cancelled}</span>
                  </div>
                </div>

                {/* School Visits */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold text-slate-800 border-b pb-2">School Visits</h3>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Total</span>
                    <span className="font-bold text-slate-800">
                      {visitsData.collegeVisits.total}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Scheduled</span>
                    <span className="font-semibold text-blue-600">
                      {visitsData.collegeVisits.scheduled}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Overdue</span>
                    <span className="font-semibold text-red-600">
                      {visitsData.collegeVisits.overdueScheduled}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Completed</span>
                    <span className="font-semibold text-emerald-600">
                      {visitsData.collegeVisits.completed}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Cancelled</span>
                    <span className="text-slate-600">{visitsData.collegeVisits.cancelled}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: Applications */}
          {activeTab === 'applications' && appData && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-slate-800">Application Lifecycle</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 text-xs">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">Total</p>
                    <p className="mt-1 text-xl font-bold text-slate-800">
                      {appData.applications.total}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">Draft</p>
                    <p className="mt-1 text-xl font-bold text-slate-700">
                      {appData.applications.draft}
                    </p>
                  </div>
                  <div className="rounded-lg bg-blue-50 p-3">
                    <p className="text-blue-600">Submitted</p>
                    <p className="mt-1 text-xl font-bold text-blue-900">
                      {appData.applications.submitted}
                    </p>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-3">
                    <p className="text-amber-600">Under Review</p>
                    <p className="mt-1 text-xl font-bold text-amber-900">
                      {appData.applications.underReview}
                    </p>
                  </div>
                  <div className="rounded-lg bg-emerald-50 p-3">
                    <p className="text-emerald-600">Approved</p>
                    <p className="mt-1 text-xl font-bold text-emerald-900">
                      {appData.applications.approved}
                    </p>
                  </div>
                  <div className="rounded-lg bg-red-50 p-3">
                    <p className="text-red-600">Rejected</p>
                    <p className="mt-1 text-xl font-bold text-red-900">
                      {appData.applications.rejected}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-purple-100 bg-purple-50 p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-purple-900">Second-Application Requests</h3>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-white p-3 border border-purple-100">
                    <p className="text-purple-600">Total Requests</p>
                    <p className="mt-1 text-xl font-bold text-purple-900">
                      {appData.secondRequests.total}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-3 border border-purple-100">
                    <p className="text-purple-600">Pending Review</p>
                    <p className="mt-1 text-xl font-bold text-amber-700">
                      {appData.secondRequests.pending}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-3 border border-purple-100">
                    <p className="text-purple-600">Approved</p>
                    <p className="mt-1 text-xl font-bold text-emerald-700">
                      {appData.secondRequests.approved}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
