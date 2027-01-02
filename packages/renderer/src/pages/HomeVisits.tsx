import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import SearchFilterBar from '../components/SearchFilterBar';

type Status = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
interface School {
  _id: string;
  name: string;
  code: string;
}
interface Lead {
  _id: string;
  name: string;
  phone?: string;
  isActive: boolean;
  schoolId?: School | string;
}
interface Employee {
  _id: string;
  name: string;
  email: string;
}
interface HomeVisit {
  _id: string;
  leadId: Lead;
  employeeId: Employee;
  scheduledAt: string;
  address: string;
  purpose?: string;
  notes?: string;
  status: Status;
  completedAt?: string;
  readOnly?: boolean;
}
interface Summary {
  counts: Partial<Record<Status, number>>;
  todayScheduled: number;
  upcoming: number;
  completed: number;
  byEmployee?: Array<{
    employeeId: string;
    name: string;
    scheduled: number;
    completed: number;
    total: number;
  }>;
}
interface HomeVisitsProps {
  token: string;
  role: string;
}

const isManager = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';
const inputClass = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';
const statusClass: Record<Status, string> = {
  SCHEDULED: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-slate-100 text-slate-600',
};
const toLocalInput = (value: string) => {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};
const schoolIdOf = (lead?: Lead) =>
  lead?.schoolId && typeof lead.schoolId === 'object'
    ? lead.schoolId._id
    : (lead?.schoolId as string | undefined);
const schoolNameOf = (lead?: Lead) =>
  lead?.schoolId && typeof lead.schoolId === 'object' ? lead.schoolId.name : '—';

export default function HomeVisits({ token, role }: HomeVisitsProps): React.JSX.Element {
  const manager = isManager(role);
  const { toast, confirmDialog } = useFeedback();
  const [visits, setVisits] = useState<HomeVisit[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [status, setStatus] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [leadId, setLeadId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<HomeVisit | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    leadId: '',
    employeeId: '',
    scheduledAt: '',
    address: '',
    purpose: '',
  });
  const [detail, setDetail] = useState({ scheduledAt: '', address: '', purpose: '', notes: '' });
  const [followUpAt, setFollowUpAt] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');

  const fetchVisits = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      if (manager && employeeId) params.set('employeeId', employeeId);
      if (schoolId) params.set('schoolId', schoolId);
      if (leadId) params.set('leadId', leadId);
      if (startDate) params.set('startDate', new Date(`${startDate}T00:00:00`).toISOString());
      if (endDate) params.set('endDate', new Date(`${endDate}T23:59:59.999`).toISOString());
      const result: any = await apiFetch(`/home-visits?${params}`, token);
      setVisits(result.data ?? []);
      setTotal(result.total ?? 0);
    } catch (e: any) {
      setVisits([]);
      setError(e.message ?? 'Could not load home visits');
    } finally {
      setLoading(false);
    }
  }, [token, search, status, employeeId, schoolId, leadId, startDate, endDate, manager]);

  const fetchSummary = useCallback(async () => {
    try {
      setSummary(await apiFetch('/home-visits/summary', token));
    } catch {
      setSummary(null);
    }
  }, [token]);

  useEffect(() => {
    void fetchVisits();
  }, [fetchVisits]);
  useEffect(() => {
    void fetchSummary();
    apiFetch('/leads?limit=200', token)
      .then((result: any) => setLeads((result.data ?? []).filter((lead: Lead) => lead.isActive)))
      .catch(() => setLeads([]));
    if (manager) {
      apiFetch('/employees?limit=200', token)
        .then((result: any) =>
          setEmployees(
            (result.data ?? []).filter((item: any) => item.role === 'EMPLOYEE' && item.isActive),
          ),
        )
        .catch(() => setEmployees([]));
    }
  }, [fetchSummary, manager, token]);

  const schools = Array.from(
    new Map(
      leads.flatMap((lead) =>
        lead.schoolId && typeof lead.schoolId === 'object'
          ? [[lead.schoolId._id, lead.schoolId] as const]
          : [],
      ),
    ).values(),
  );

  const openSchedule = () => {
    setForm({ leadId: '', employeeId: '', scheduledAt: '', address: '', purpose: '' });
    setFormError('');
    setShowForm(true);
  };
  const schedule = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    try {
      await apiFetch('/home-visits', token, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          scheduledAt: new Date(form.scheduledAt).toISOString(),
          employeeId: manager ? form.employeeId : undefined,
        }),
      });
      setShowForm(false);
      await Promise.all([fetchVisits(), fetchSummary()]);
    } catch (e: any) {
      setFormError(e.message ?? 'Could not schedule home visit');
    }
  };
  const openVisit = (visit: HomeVisit) => {
    setSelected(visit);
    setFormError('');
    setFollowUpAt('');
    setFollowUpNote('');
    setDetail({
      scheduledAt: toLocalInput(visit.scheduledAt),
      address: visit.address,
      purpose: visit.purpose ?? '',
      notes: visit.notes ?? '',
    });
  };
  const saveChanges = async (changes: Record<string, unknown>, confirmText?: string) => {
    if (!selected) return;
    if (confirmText) {
      const ok = await confirmDialog({
        title: 'Confirm Home Visit Update',
        message: confirmText,
      });
      if (!ok) return;
    }
    setFormError('');
    try {
      await apiFetch(`/home-visits/${selected._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });
      setSelected(null);
      toast.success('Home visit updated.');
      await Promise.all([fetchVisits(), fetchSummary()]);
    } catch (e: any) {
      setFormError(e.message ?? 'Could not update home visit');
    }
  };

  const saveVisit = () => {
    if (!detail.scheduledAt) {
      setFormError('Date and time are required.');
      return;
    }
    void saveChanges({ ...detail, scheduledAt: new Date(detail.scheduledAt).toISOString() });
  };
  const changeStatus = (next: Exclude<Status, 'SCHEDULED'>) => {
    const body: Record<string, unknown> = { status: next };
    if (next === 'COMPLETED' && followUpAt) {
      body.followUpDate = new Date(followUpAt).toISOString();
      if (followUpNote.trim()) body.followUpNote = followUpNote.trim();
    }
    void saveChanges(body, `Mark this home visit ${next.toLowerCase()}?`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Home Visit Management</h2>
          <p className="text-sm text-slate-500">
            {manager
              ? 'Schedule and track visits with student families.'
              : 'View and update your assigned home visits.'}
          </p>
        </div>
        {manager && (
          <button
            onClick={openSchedule}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            + Schedule home visit
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['Today scheduled', summary?.todayScheduled ?? 0, 'text-blue-700'],
          ['Upcoming', summary?.upcoming ?? 0, 'text-amber-700'],
          ['Completed', summary?.completed ?? 0, 'text-emerald-700'],
        ].map(([title, count, color]) => (
          <div key={title} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase text-slate-500">{title}</p>
            <p className={`mt-1 text-2xl font-bold ${color}`}>{count}</p>
          </div>
        ))}
      </div>

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search lead, phone, or email..."
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        hasActiveFilters={Boolean(status || schoolId || leadId || employeeId || startDate || endDate)}
        filterAriaLabel="Toggle home visit filters"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <select
            className={inputClass}
            value={schoolId}
            onChange={(e) => {
              setSchoolId(e.target.value);
              setLeadId('');
            }}
          >
            <option value="">All schools</option>
            {schools.map((school) => (
              <option key={school._id} value={school._id}>
                {school.name}
              </option>
            ))}
          </select>
          <select className={inputClass} value={leadId} onChange={(e) => setLeadId(e.target.value)}>
            <option value="">All leads</option>
            {leads
              .filter((lead) => !schoolId || schoolIdOf(lead) === schoolId)
              .map((lead) => (
                <option key={lead._id} value={lead._id}>
                  {lead.name}
                </option>
              ))}
          </select>
          {manager && (
            <select
              className={inputClass}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">All employees</option>
              {employees.map((employee) => (
                <option key={employee._id} value={employee._id}>
                  {employee.name}
                </option>
              ))}
            </select>
          )}
          <input
            className={inputClass}
            type="date"
            aria-label="From date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <input
              className={inputClass}
              type="date"
              aria-label="To date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            {(status || schoolId || leadId || employeeId || startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStatus('');
                  setSchoolId('');
                  setLeadId('');
                  setEmployeeId('');
                  setStartDate('');
                  setEndDate('');
                }}
                className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </SearchFilterBar>

      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading home visits…</div>
      ) : (
        <div className="overflow-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                {[
                  'Lead / contact',
                  'School',
                  ...(manager ? ['Assigned employee'] : []),
                  'Date & time',
                  'Address',
                  'Purpose',
                  'Status',
                ].map((title) => (
                  <th
                    key={title}
                    className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500"
                  >
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visits.map((visit) => (
                <tr
                  key={visit._id}
                  onClick={() => openVisit(visit)}
                  className="cursor-pointer hover:bg-slate-50"
                >
                  <td className="px-4 py-3 text-sm font-medium text-blue-700">
                    {visit.leadId?.name ?? 'Unknown lead'}
                    <span className="block text-xs font-normal text-slate-500">
                      {visit.leadId?.phone ?? 'No phone'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">{schoolNameOf(visit.leadId)}</td>
                  {manager && (
                    <td className="px-4 py-3 text-sm text-slate-600">
                      {visit.employeeId?.name ?? '—'}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700">
                    {new Date(visit.scheduledAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="max-w-xs px-4 py-3 text-sm text-slate-600">{visit.address}</td>
                  <td className="max-w-xs px-4 py-3 text-sm text-slate-600">
                    {visit.purpose ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${statusClass[visit.status]}`}
                    >
                      {visit.status.toLowerCase()}
                    </span>
                  </td>
                </tr>
              ))}
              {visits.length === 0 && (
                <tr>
                  <td
                    colSpan={manager ? 7 : 6}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No home visits match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {manager && summary?.byEmployee?.length ? (
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Home visits by employee</h3>
          <div className="flex flex-wrap gap-2">
            {summary.byEmployee.map((employee) => (
              <div key={employee.employeeId} className="rounded bg-slate-50 px-3 py-2 text-sm">
                <span className="font-medium">{employee.name}</span>
                <span className="ml-2 text-slate-500">
                  {employee.scheduled} scheduled · {employee.completed} completed
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {manager && showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={schedule}
            className="max-h-[90dvh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex justify-between">
              <h3 className="text-lg font-semibold">Schedule home visit</h3>
              <button type="button" onClick={() => setShowForm(false)} aria-label="Close">
                ✕
              </button>
            </div>
            {formError && (
              <p role="alert" className="text-sm text-red-600">
                {formError}
              </p>
            )}
            <div>
              <label className={labelClass}>Lead *</label>
              <select
                required
                className={inputClass}
                value={form.leadId}
                onChange={(e) => setForm({ ...form, leadId: e.target.value })}
              >
                <option value="">Select an accessible lead</option>
                {leads.map((lead) => (
                  <option key={lead._id} value={lead._id}>
                    {lead.name} · {schoolNameOf(lead)}
                  </option>
                ))}
              </select>
            </div>
            {manager && (
              <div>
                <label className={labelClass}>Assigned employee *</label>
                <select
                  required
                  className={inputClass}
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                >
                  <option value="">Select employee</option>
                  {employees.map((employee) => (
                    <option key={employee._id} value={employee._id}>
                      {employee.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Date & time *</label>
                <input
                  required
                  type="datetime-local"
                  className={inputClass}
                  value={form.scheduledAt}
                  onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass}>Purpose</label>
                <input
                  className={inputClass}
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Home address *</label>
              <textarea
                required
                rows={3}
                className={inputClass}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-md border px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button className="rounded-md bg-blue-600 px-4 py-2 text-sm text-white">
                Save home visit
              </button>
            </div>
          </form>
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
          role="dialog"
          aria-modal="true"
        >
          <div className="h-full w-full max-w-xl space-y-4 overflow-y-auto bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold">
                  {selected.leadId?.name ?? 'Home visit details'}
                </h3>
                <p className="text-sm text-slate-500">
                  {schoolNameOf(selected.leadId)} · {selected.leadId?.phone ?? 'No phone'}
                </p>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-1 text-xs font-semibold ${statusClass[selected.status]}`}
              >
                {selected.status.toLowerCase()}
              </span>
              {selected.readOnly && (
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  Read-only (Transferred)
                </span>
              )}
            </div>
            {manager && (
              <p className="text-sm text-slate-600">
                Assigned to {selected.employeeId?.name ?? '—'}
              </p>
            )}
            {formError && (
              <p role="alert" className="text-sm text-red-600">
                {formError}
              </p>
            )}
            {selected.readOnly ? (
              <div className="space-y-2 rounded bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">
                  Read-only: This home visit belongs to a transferred school and cannot be modified.
                </p>
                <p>Scheduled: {new Date(selected.scheduledAt).toLocaleString()}</p>
                <p>Address: {selected.address}</p>
                {selected.purpose && <p>Purpose: {selected.purpose}</p>}
                {selected.notes && <p>Notes: {selected.notes}</p>}
              </div>
            ) : selected.status === 'SCHEDULED' ? (
              <>
                <div>
                  <label className={labelClass}>Date & time</label>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={detail.scheduledAt}
                    onChange={(e) => setDetail({ ...detail, scheduledAt: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Home address</label>
                  <textarea
                    rows={3}
                    className={inputClass}
                    value={detail.address}
                    onChange={(e) => setDetail({ ...detail, address: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Purpose</label>
                  <input
                    className={inputClass}
                    value={detail.purpose}
                    onChange={(e) => setDetail({ ...detail, purpose: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Visit notes</label>
                  <textarea
                    rows={4}
                    className={inputClass}
                    value={detail.notes}
                    onChange={(e) => setDetail({ ...detail, notes: e.target.value })}
                  />
                </div>
                <button
                  onClick={saveVisit}
                  className="w-full rounded-md bg-blue-600 py-2 text-sm font-medium text-white"
                >
                  Save changes
                </button>
                <div className="rounded-lg border border-slate-200 p-3">
                  <h4 className="mb-2 text-xs font-semibold text-slate-600">
                    Optional: schedule a follow-up when completing
                  </h4>
                  <label className={labelClass}>Follow-up date &amp; time</label>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={followUpAt}
                    onChange={(e) => setFollowUpAt(e.target.value)}
                  />
                  <label className={`${labelClass} mt-2`}>Follow-up note</label>
                  <input
                    className={inputClass}
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    placeholder="Optional note"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => changeStatus('COMPLETED')}
                    className="rounded-md bg-emerald-600 py-2 text-sm text-white"
                  >
                    Mark completed
                  </button>
                  <button
                    onClick={() => changeStatus('CANCELLED')}
                    className="rounded-md border border-slate-300 py-2 text-sm text-slate-700"
                  >
                    Cancel visit
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded bg-slate-50 p-3 text-sm text-slate-600">
                {selected.status === 'COMPLETED'
                  ? `Completed ${selected.completedAt ? new Date(selected.completedAt).toLocaleString() : ''}`
                  : 'This visit was cancelled.'}
                <p className="mt-2">{selected.address}</p>
                {selected.purpose && <p className="mt-2">Purpose: {selected.purpose}</p>}
                {selected.notes && <p className="mt-2">Notes: {selected.notes}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
