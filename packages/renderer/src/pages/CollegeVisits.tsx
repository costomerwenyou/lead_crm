import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import SearchFilterBar from '../components/SearchFilterBar';

type Status = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
type Lead = {
  _id: string;
  name: string;
  phone?: string;
  isActive: boolean;
  schoolId?: { _id: string; name: string } | string;
};
type SchoolOption = {
  _id: string;
  name: string;
  code?: string;
  taluk?: string;
  city?: string;
  address?: string;
  isActive?: boolean;
};
type Employee = {
  _id: string;
  employeeId?: string;
  name: string;
  email?: string;
  role?: string;
  isActive?: boolean;
};
type Visit = {
  _id: string;
  leadId: Lead;
  employeeId: Employee;
  scheduledAt: string;
  collegeName: string;
  collegeAddress: string;
  purpose: string;
  notes?: string;
  status: Status;
  completedAt?: string;
  readOnly?: boolean;
};
type Props = { token: string; role: string };
type Summary = {
  todayScheduled: number;
  upcoming: number;
  completed: number;
  byEmployee?: Array<{ employeeId: string; name: string; scheduled: number; completed: number }>;
};
const managerRole = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';
const input = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm';
const label = 'mb-1 block text-xs font-medium text-slate-600';
const schoolOf = (lead?: Lead) =>
  lead?.schoolId && typeof lead.schoolId === 'object' ? lead.schoolId.name : '—';
const formatSchoolAddress = (s?: SchoolOption) =>
  s ? [s.address, s.taluk, s.city].filter((v) => v && v.trim()).join(', ') : '';
const getSelfFromToken = (token: string): Employee | null => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    if (!payload?.sub) return null;
    return {
      _id: payload.sub,
      employeeId: payload.employeeId,
      name: payload.name || payload.employeeId || payload.email || 'Current User',
      email: payload.email,
    };
  } catch {
    return null;
  }
};
const toLocalInput = (value: string) => {
  const d = new Date(value);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export default function CollegeVisits({ token, role }: Props): React.JSX.Element {
  const manager = managerRole(role);
  const { toast, confirmDialog } = useFeedback();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [schoolList, setSchoolList] = useState<SchoolOption[]>([]);
  const [schoolLeads, setSchoolLeads] = useState<Lead[]>([]);
  const [schoolLeadsLoading, setSchoolLeadsLoading] = useState(false);
  const [modalSchoolId, setModalSchoolId] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [status, setStatus] = useState('');
  const [college, setCollege] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [schoolId, setSchoolId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [leadId, setLeadId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Visit | null>(null);
  const selfUser = getSelfFromToken(token);
  const [form, setForm] = useState({
    leadId: '',
    employeeId: !manager && selfUser ? selfUser._id : '',
    scheduledAt: '',
    collegeName: '',
    collegeAddress: '',
    purpose: '',
    notes: '',
  });
  const [edit, setEdit] = useState({
    scheduledAt: '',
    collegeName: '',
    collegeAddress: '',
    purpose: '',
    notes: '',
  });
  const [followUpAt, setFollowUpAt] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams({ limit: '200' });
      if (status) q.set('status', status);
      if (college.trim()) q.set('collegeName', college.trim());
      if (manager && employeeId) q.set('employeeId', employeeId);
      if (schoolId) q.set('schoolId', schoolId);
      if (leadId) q.set('leadId', leadId);
      if (startDate) q.set('startDate', new Date(`${startDate}T00:00:00`).toISOString());
      if (endDate) q.set('endDate', new Date(`${endDate}T23:59:59.999`).toISOString());
      const result: any = await apiFetch(`/college-visits?${q}`, token);
      setVisits(result.data ?? []);
      setTotal(result.total ?? 0);
    } catch (e: any) {
      setVisits([]);
      setError(e.message ?? 'Could not load school visits');
    } finally {
      setLoading(false);
    }
  }, [token, status, college, manager, employeeId, schoolId, leadId, startDate, endDate]);
  const refreshSummary = useCallback(async () => {
    try {
      setSummary(await apiFetch('/college-visits/summary', token));
    } catch {
      setSummary(null);
    }
  }, [token]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    void refreshSummary();
    apiFetch('/leads?limit=200', token)
      .then((r: any) => setLeads((r.data ?? []).filter((l: Lead) => l.isActive)))
      .catch(() => setLeads([]));
    apiFetch('/schools?limit=200', token)
      .then((r: any) =>
        setSchoolList((r.data ?? []).filter((s: SchoolOption) => s.isActive !== false)),
      )
      .catch(() => setSchoolList([]));
    if (manager)
      apiFetch('/employees?limit=200', token)
        .then((r: any) =>
          setEmployees((r.data ?? []).filter((e: Employee) => e.role === 'EMPLOYEE' && e.isActive)),
        )
        .catch(() => setEmployees([]));
  }, [token, manager, refreshSummary]);
  const schools =
    schoolList.length > 0
      ? schoolList
      : Array.from(
          new Map(
            leads.flatMap((l) =>
              l.schoolId && typeof l.schoolId === 'object'
                ? [[l.schoolId._id, l.schoolId] as const]
                : [],
            ),
          ).values(),
        );

  const handleModalSchoolChange = async (nextSchoolId: string) => {
    setModalSchoolId(nextSchoolId);
    const chosen = schoolList.find((s) => s._id === nextSchoolId);
    setForm((prev) => ({
      ...prev,
      leadId: '',
      collegeName: chosen?.name ?? '',
      collegeAddress: formatSchoolAddress(chosen),
    }));
    if (!nextSchoolId) {
      setSchoolLeads([]);
      return;
    }
    setSchoolLeadsLoading(true);
    try {
      const res: any = await apiFetch(`/leads?schoolId=${nextSchoolId}&limit=200`, token);
      setSchoolLeads((res.data ?? []).filter((l: Lead) => l.isActive));
    } catch {
      setSchoolLeads(
        leads.filter(
          (l) =>
            (typeof l.schoolId === 'object' ? l.schoolId?._id : l.schoolId) === nextSchoolId,
        ),
      );
    } finally {
      setSchoolLeadsLoading(false);
    }
  };

  const resetScheduleModal = () => {
    setFormError('');
    setModalSchoolId('');
    setSchoolLeads([]);
    setForm({
      leadId: '',
      employeeId: !manager && selfUser ? selfUser._id : '',
      scheduledAt: '',
      collegeName: '',
      collegeAddress: '',
      purpose: '',
      notes: '',
    });
  };

  const schedule = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!modalSchoolId) {
      setFormError('Please select a school.');
      return;
    }
    if (!form.leadId) {
      setFormError('Please select a student.');
      return;
    }
    if (form.collegeAddress.trim().length < 3) {
      setFormError('School address must be at least 3 characters.');
      return;
    }
    if (manager && !form.employeeId) {
      setFormError('Please select a responsible employee.');
      return;
    }
    if (!form.scheduledAt) {
      setFormError('Please select a date and time.');
      return;
    }
    if (!form.purpose.trim()) {
      setFormError('Please enter the visit purpose.');
      return;
    }
    try {
      await apiFetch('/college-visits', token, {
        method: 'POST',
        body: JSON.stringify({
          leadId: form.leadId,
          collegeName: form.collegeName.trim(),
          collegeAddress: form.collegeAddress.trim(),
          scheduledAt: new Date(form.scheduledAt).toISOString(),
          purpose: form.purpose.trim(),
          ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
          employeeId: manager ? form.employeeId : undefined,
        }),
      });
      setCreating(false);
      resetScheduleModal();
      toast.success('School visit scheduled.');
      await Promise.all([refresh(), refreshSummary()]);
    } catch (e: any) {
      setFormError(e.message ?? 'Could not schedule visit');
    }
  };
  const open = (v: Visit) => {
    setSelected(v);
    setFormError('');
    setFollowUpAt('');
    setFollowUpNote('');
    setEdit({
      scheduledAt: toLocalInput(v.scheduledAt),
      collegeName: v.collegeName,
      collegeAddress: v.collegeAddress,
      purpose: v.purpose,
      notes: v.notes ?? '',
    });
  };
  const save = async (body: Record<string, unknown>, ask?: string) => {
    if (!selected) return;
    if (ask) {
      const ok = await confirmDialog({
        title: 'Confirm School Visit Update',
        message: ask,
      });
      if (!ok) return;
    }
    setFormError('');
    try {
      await apiFetch(`/college-visits/${selected._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setSelected(null);
      toast.success('School visit updated.');
      await Promise.all([refresh(), refreshSummary()]);
    } catch (e: any) {
      setFormError(e.message ?? 'Could not update visit');
    }
  };
  const cards: Array<[string, number, string]> = [
    ['Today scheduled', summary?.todayScheduled ?? 0, 'text-blue-700'],
    ['Upcoming', summary?.upcoming ?? 0, 'text-amber-700'],
    ['Completed', summary?.completed ?? 0, 'text-emerald-700'],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">School Visit Management</h2>
          <p className="text-sm text-slate-500">
            {manager
              ? 'Schedule and track school visits for prospective students.'
              : 'View and update your assigned school visits.'}
          </p>
        </div>
        {manager && (
          <button
            onClick={() => {
              resetScheduleModal();
              setCreating(true);
            }}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white"
          >
            + Schedule school visit
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {cards.map(([title, count, color]) => (
          <div key={title} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase text-slate-500">{title}</p>
            <p className={`mt-1 text-2xl font-bold ${color}`}>{count}</p>
          </div>
        ))}
      </div>
      <SearchFilterBar
        search={college}
        onSearchChange={setCollege}
        placeholder="Search visited school name..."
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        hasActiveFilters={Boolean(status || schoolId || leadId || employeeId || startDate || endDate)}
        filterAriaLabel="Toggle school visit filters"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {(['SCHEDULED', 'COMPLETED', 'CANCELLED'] as Status[]).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            className={input}
            value={schoolId}
            onChange={(e) => {
              setSchoolId(e.target.value);
              setLeadId('');
            }}
          >
            <option value="">All schools</option>
            {schools.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </select>
          <select className={input} value={leadId} onChange={(e) => setLeadId(e.target.value)}>
            <option value="">All leads</option>
            {leads
              .filter(
                (l) =>
                  !schoolId ||
                  (l.schoolId && typeof l.schoolId === 'object' && l.schoolId._id === schoolId),
              )
              .map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name}
                </option>
              ))}
          </select>
          {manager && (
            <select
              className={input}
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">All employees</option>
              {employees.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.name}
                </option>
              ))}
            </select>
          )}
          <input
            className={input}
            type="date"
            aria-label="From date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <input
              className={input}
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
        <p className="py-10 text-center text-sm text-slate-500">Loading school visits…</p>
      ) : (
        <div className="overflow-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                {[
                  'Lead',
                  'Lead School',
                  'Visited School',
                  ...(manager ? ['Employee'] : []),
                  'Date & time',
                  'Status',
                ].map((h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visits.map((v) => (
                <tr
                  key={v._id}
                  onClick={() => open(v)}
                  className="cursor-pointer hover:bg-slate-50"
                >
                  <td className="px-4 py-3 text-sm font-medium text-blue-700">
                    {v.leadId?.name ?? 'Unknown lead'}
                    <span className="block text-xs font-normal text-slate-500">
                      {v.leadId?.phone ?? ''}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">{schoolOf(v.leadId)}</td>
                  <td className="px-4 py-3 text-sm text-slate-700">{v.collegeName}</td>
                  {manager && (
                    <td className="px-4 py-3 text-sm text-slate-600">
                      {v.employeeId?.name ?? '—'}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700">
                    {new Date(v.scheduledAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold">{v.status}</td>
                </tr>
              ))}
              {!visits.length && (
                <tr>
                  <td
                    colSpan={manager ? 6 : 5}
                    className="px-4 py-8 text-center text-sm text-slate-400"
                  >
                    No school visits found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {manager && creating && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setCreating(false)}
        >
          <form
            onSubmit={schedule}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-auto rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex justify-between">
              <h3 className="text-lg font-semibold">Schedule school visit</h3>
              <button type="button" onClick={() => setCreating(false)}>
                ✕
              </button>
            </div>
            {formError && (
              <p role="alert" className="text-sm text-red-600">
                {formError}
              </p>
            )}
            <div>
              <label className={label}>School *</label>
              <select
                required
                className={input}
                value={modalSchoolId}
                onChange={(e) => void handleModalSchoolChange(e.target.value)}
              >
                <option value="">Select school</option>
                {schoolList.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                    {s.code ? ` (${s.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Student *</label>
              <select
                required
                disabled={!modalSchoolId || schoolLeadsLoading}
                className={`${input} disabled:bg-slate-100 disabled:text-slate-400`}
                value={form.leadId}
                onChange={(e) => setForm({ ...form, leadId: e.target.value })}
              >
                <option value="">
                  {!modalSchoolId
                    ? 'Select a school first'
                    : schoolLeadsLoading
                      ? 'Loading students…'
                      : schoolLeads.length === 0
                        ? 'No students found in this school'
                        : 'Select student'}
                </option>
                {schoolLeads.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name}
                    {l.phone ? ` · ${l.phone}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Address *</label>
              <input
                required
                minLength={3}
                maxLength={300}
                placeholder={
                  modalSchoolId
                    ? 'Fetched from school (edit if needed)'
                    : 'Select a school to fetch address'
                }
                className={input}
                value={form.collegeAddress}
                onChange={(e) => setForm({ ...form, collegeAddress: e.target.value })}
              />
            </div>
            <div>
              <label className={label}>Responsible Employee *</label>
              {manager ? (
                <select
                  required
                  className={input}
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                >
                  <option value="">Select responsible employee</option>
                  {employees.map((e) => (
                    <option key={e._id} value={e._id}>
                      {e.employeeId ? `[${e.employeeId}] ` : ''}
                      {e.name}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  required
                  className={input}
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                >
                  <option value={selfUser?._id ?? ''}>
                    {selfUser?.employeeId ? `[${selfUser.employeeId}] ` : ''}
                    {selfUser?.name ?? 'Current Employee'}
                  </option>
                </select>
              )}
            </div>
            <div>
              <label className={label}>Date &amp; Time *</label>
              <input
                required
                type="datetime-local"
                className={input}
                value={form.scheduledAt}
                onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
              />
            </div>
            <div>
              <label className={label}>Purpose *</label>
              <textarea
                required
                maxLength={500}
                placeholder="Enter visit purpose"
                className={input}
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              />
            </div>
            <div>
              <label className={label}>Note (Optional)</label>
              <textarea
                maxLength={5000}
                placeholder="Optional note"
                className={input}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <button className="w-full rounded-md bg-blue-600 py-2 text-sm font-medium text-white">
              Schedule visit
            </button>
          </form>
        </div>
      )}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setSelected(null)}
        >
          <div
            className="h-full w-full max-w-lg space-y-4 overflow-y-auto bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between">
              <div>
                <h3 className="text-lg font-semibold">
                  {selected.leadId?.name ?? 'School visit'}
                </h3>
                <p className="text-sm text-slate-500">
                  {schoolOf(selected.leadId)} · {selected.collegeName}
                </p>
              </div>
              <button onClick={() => setSelected(null)}>✕</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                {selected.status} · {selected.collegeAddress}
              </span>
              {selected.readOnly && (
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  Read-only (Transferred)
                </span>
              )}
            </div>
            {formError && (
              <p role="alert" className="text-sm text-red-600">
                {formError}
              </p>
            )}
            {selected.readOnly ? (
              <div className="space-y-2 rounded bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">
                  Read-only: This school visit belongs to a transferred school and cannot be
                  modified.
                </p>
                <p>Scheduled: {new Date(selected.scheduledAt).toLocaleString()}</p>
                <p>Purpose: {selected.purpose}</p>
                {selected.notes && <p>Notes: {selected.notes}</p>}
              </div>
            ) : selected.status === 'SCHEDULED' ? (
              <>
                <div>
                  <label className={label}>Date & time</label>
                  <input
                    className={input}
                    type="datetime-local"
                    value={edit.scheduledAt}
                    onChange={(e) => setEdit({ ...edit, scheduledAt: e.target.value })}
                  />
                </div>
                <div>
                  <label className={label}>School name</label>
                  <input
                    className={input}
                    value={edit.collegeName}
                    onChange={(e) => setEdit({ ...edit, collegeName: e.target.value })}
                  />
                </div>
                <div>
                  <label className={label}>School address</label>
                  <input
                    className={input}
                    value={edit.collegeAddress}
                    onChange={(e) => setEdit({ ...edit, collegeAddress: e.target.value })}
                  />
                </div>
                <div>
                  <label className={label}>Purpose</label>
                  <textarea
                    className={input}
                    value={edit.purpose}
                    onChange={(e) => setEdit({ ...edit, purpose: e.target.value })}
                  />
                </div>
                <div>
                  <label className={label}>Notes</label>
                  <textarea
                    className={input}
                    value={edit.notes}
                    onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
                  />
                </div>
                <button
                  className="w-full rounded-md bg-blue-600 py-2 text-sm text-white"
                  onClick={() =>
                    void save({ ...edit, scheduledAt: new Date(edit.scheduledAt).toISOString() })
                  }
                >
                  Save / reschedule
                </button>
                <div className="rounded-lg border border-slate-200 p-3">
                  <h4 className="mb-2 text-xs font-semibold text-slate-600">
                    Optional: schedule a follow-up when completing
                  </h4>
                  <label className={label}>Follow-up date &amp; time</label>
                  <input
                    type="datetime-local"
                    className={input}
                    value={followUpAt}
                    onChange={(e) => setFollowUpAt(e.target.value)}
                  />
                  <label className={`${label} mt-2`}>Follow-up note</label>
                  <input
                    className={input}
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    placeholder="Optional note"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    className="rounded bg-emerald-600 py-2 text-sm text-white"
                    onClick={() => {
                      const body: Record<string, unknown> = { status: 'COMPLETED' };
                      if (followUpAt) {
                        body.followUpDate = new Date(followUpAt).toISOString();
                        if (followUpNote.trim()) body.followUpNote = followUpNote.trim();
                      }
                      void save(body, 'Mark this visit completed?');
                    }}
                  >
                    Complete
                  </button>
                  <button
                    className="rounded border border-slate-300 py-2 text-sm"
                    onClick={() => void save({ status: 'CANCELLED' }, 'Cancel this visit?')}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <p className="rounded bg-slate-50 p-3 text-sm text-slate-600">
                This visit is closed.{' '}
                {selected.completedAt
                  ? `Completed ${new Date(selected.completedAt).toLocaleString()}.`
                  : ''}
              </p>
            )}
            {manager && (
              <p className="border-t pt-3 text-xs text-slate-500">
                Assigned to {selected.employeeId?.name ?? '—'}
              </p>
            )}
          </div>
        </div>
      )}
      {manager && summary?.byEmployee?.length ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold">School visits by employee</h3>
          <div className="flex flex-wrap gap-3">
            {summary.byEmployee.map((e) => (
              <span key={e.employeeId} className="rounded bg-slate-50 px-3 py-2 text-sm">
                {e.name}: {e.scheduled} scheduled · {e.completed} completed
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
