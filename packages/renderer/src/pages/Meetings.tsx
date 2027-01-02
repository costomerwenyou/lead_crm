import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import SearchFilterBar from '../components/SearchFilterBar';

type Status = 'SCHEDULED' | 'COMPLETED' | 'POSTPONED' | 'CANCELLED' | 'NO_SHOW';
interface Lead {
  _id: string;
  name: string;
  phone?: string;
  isActive: boolean;
  schoolId?: { name: string } | string;
}
interface Employee {
  _id: string;
  name: string;
  email: string;
}
interface Meeting {
  _id: string;
  leadId: Lead;
  employeeId: Employee;
  scheduledAt: string;
  location: string;
  meetingType: string;
  purpose?: string;
  notes?: string;
  status: Status;
  completedAt?: string;
  readOnly?: boolean;
}
interface MeetingsProps {
  token: string;
  role: string;
}
interface Summary {
  counts: Partial<Record<Status, number>>;
  today: number;
  upcoming: number;
  attention: number;
  byEmployee?: Array<{ employeeId: string; name: string; total: number; scheduled: number }>;
}

const isManager = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';
const inputClass = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';
const statusStyle: Record<Status, string> = {
  SCHEDULED: 'bg-blue-100 text-blue-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  POSTPONED: 'bg-amber-100 text-amber-800',
  CANCELLED: 'bg-slate-100 text-slate-600',
  NO_SHOW: 'bg-red-100 text-red-800',
};
const localDateTime = (value: string) => {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};
const schoolName = (lead?: Lead) =>
  lead?.schoolId && typeof lead.schoolId === 'object' ? lead.schoolId.name : '—';

export default function Meetings({ token, role }: MeetingsProps): React.JSX.Element {
  const manager = isManager(role);
  const { toast, confirmDialog } = useFeedback();
  const [items, setItems] = useState<Meeting[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [leadFilter, setLeadFilter] = useState('');
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<Meeting | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [form, setForm] = useState({
    leadId: '',
    employeeId: '',
    scheduledAt: '',
    location: '',
    meetingType: 'COLLEGE',
    purpose: '',
  });
  const [detail, setDetail] = useState({
    scheduledAt: '',
    location: '',
    meetingType: 'COLLEGE',
    purpose: '',
    notes: '',
  });
  const [followUpAt, setFollowUpAt] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (status) params.set('status', status);
      if (manager && employeeId) params.set('employeeId', employeeId);
      if (leadFilter) params.set('leadId', leadFilter);
      if (date) {
        params.set('startDate', new Date(`${date}T00:00:00`).toISOString());
        params.set('endDate', new Date(`${date}T23:59:59.999`).toISOString());
      }
      const result: any = await apiFetch(`/meetings?${params}`, token);
      setItems(result.data ?? []);
      setTotal(result.total ?? 0);
    } catch (e: any) {
      setItems([]);
      setError(e.message ?? 'Could not load meetings');
    } finally {
      setLoading(false);
    }
  }, [token, status, employeeId, date, manager, leadFilter]);

  const fetchSummary = useCallback(async () => {
    try {
      setSummary(await apiFetch('/meetings/summary', token));
    } catch {
      setSummary(null);
    }
  }, [token]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);
  useEffect(() => {
    fetchSummary();
    apiFetch('/leads?limit=200', token)
      .then((r: any) => setLeads((r.data ?? []).filter((l: Lead) => l.isActive)))
      .catch(() => setLeads([]));
    if (manager)
      apiFetch('/employees?limit=200', token)
        .then((r: any) =>
          setEmployees((r.data ?? []).filter((e: any) => e.role === 'EMPLOYEE' && e.isActive)),
        )
        .catch(() => setEmployees([]));
  }, [manager, token, fetchSummary]);

  const openCreate = () => {
    setForm({
      leadId: '',
      employeeId: '',
      scheduledAt: '',
      location: '',
      meetingType: 'COLLEGE',
      purpose: '',
    });
    setFormError('');
    setShowForm(true);
  };
  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    try {
      await apiFetch('/meetings', token, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          scheduledAt: new Date(form.scheduledAt).toISOString(),
          employeeId: manager ? form.employeeId : undefined,
        }),
      });
      setShowForm(false);
      await Promise.all([fetchItems(), fetchSummary()]);
    } catch (err: any) {
      setFormError(err.message ?? 'Could not schedule meeting');
    }
  };
  const openDetail = (meeting: Meeting) => {
    setSelected(meeting);
    setFormError('');
    setActionMessage('');
    setDetail({
      scheduledAt: localDateTime(meeting.scheduledAt),
      location: meeting.location,
      meetingType: meeting.meetingType,
      purpose: meeting.purpose ?? '',
      notes: meeting.notes ?? '',
    });
  };
  const update = async (body: Record<string, unknown>, confirmText?: string) => {
    if (!selected) return;
    if (confirmText) {
      const ok = await confirmDialog({
        title: 'Confirm Meeting Update',
        message: confirmText,
      });
      if (!ok) return;
    }
    setFormError('');
    try {
      await apiFetch(`/meetings/${selected._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setSelected(null);
      toast.success('Meeting updated.');
      await Promise.all([fetchItems(), fetchSummary()]);
    } catch (err: any) {
      setFormError(err.message ?? 'Could not update meeting');
    }
  };
  const saveDetails = () => {
    if (!detail.scheduledAt) {
      setFormError('Meeting date and time are required.');
      return;
    }
    void update({ ...detail, scheduledAt: new Date(detail.scheduledAt).toISOString() });
  };
  const setMeetingStatus = (next: Status) => {
    const body: Record<string, unknown> = { status: next };
    if (next === 'COMPLETED' && followUpAt) {
      body.followUpDate = new Date(followUpAt).toISOString();
      if (followUpNote.trim()) body.followUpNote = followUpNote.trim();
    }
    void update(body, `Mark this meeting ${next.toLowerCase().replace('_', ' ')}?`);
  };
  const addNextAction = async () => {
    if (!selected || !followUpAt) {
      setFormError('Next-action date and time are required.');
      return;
    }
    try {
      await apiFetch('/follow-ups', token, {
        method: 'POST',
        body: JSON.stringify({
          meetingId: selected._id,
          scheduledAt: new Date(followUpAt).toISOString(),
          note: followUpNote || undefined,
        }),
      });
      setFollowUpAt('');
      setFollowUpNote('');
      setFormError('');
      setActionMessage('Next-action follow-up created.');
    } catch (err: any) {
      setFormError(err.message ?? 'Could not create next-action follow-up');
    }
  };

  const cards: Array<[string, number, string]> = [
    [
      'Total meetings',
      Object.values(summary?.counts ?? {}).reduce((sum, n) => sum + (n ?? 0), 0),
      'text-slate-800',
    ],
    ['Scheduled', summary?.counts.SCHEDULED ?? 0, 'text-blue-700'],
    ['Completed', summary?.counts.COMPLETED ?? 0, 'text-emerald-700'],
    ['Postponed', summary?.counts.POSTPONED ?? 0, 'text-amber-700'],
    ['Cancelled', summary?.counts.CANCELLED ?? 0, 'text-slate-600'],
    ['No-show', summary?.counts.NO_SHOW ?? 0, 'text-red-700'],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Meeting & Discussion Management</h2>
          <p className="text-sm text-slate-500">Schedule and track lead meetings.</p>
        </div>
        <button
          onClick={openCreate}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          + Schedule meeting
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map(([title, count, color]) => (
          <div key={title} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase text-slate-500">{title}</p>
            <p className={`mt-1 text-2xl font-bold ${color}`}>{count}</p>
          </div>
        ))}
      </div>
      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search student, school, location, or purpose..."
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        hasActiveFilters={Boolean(status || date || employeeId || leadFilter)}
        filterAriaLabel="Toggle meeting filters"
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {(['SCHEDULED', 'COMPLETED', 'POSTPONED', 'CANCELLED', 'NO_SHOW'] as Status[]).map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
          <input
            className={inputClass}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {manager && (
            <select
              className={inputClass}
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
          <div className="flex items-center gap-2">
            <select
              className={inputClass}
              value={leadFilter}
              onChange={(e) => setLeadFilter(e.target.value)}
            >
              <option value="">All leads</option>
              {leads.map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name}
                </option>
              ))}
            </select>
            {(status || date || employeeId || leadFilter) && (
              <button
                type="button"
                onClick={() => {
                  setStatus('');
                  setDate('');
                  setEmployeeId('');
                  setLeadFilter('');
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
        <div className="py-10 text-center text-sm text-slate-500">Loading meetings…</div>
      ) : (
        <div className="overflow-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                {[
                  'Lead / contact',
                  'School',
                  'Phone',
                  'Assigned to',
                  'Date & time',
                  'Location',
                  'Type',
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
              {items
                .filter((m) => {
                  if (!search.trim()) return true;
                  const q = search.trim().toLowerCase();
                  const hay = [
                    m.leadId?.name,
                    m.leadId?.phone,
                    schoolName(m.leadId),
                    m.location,
                    m.purpose,
                    m.employeeId?.name,
                  ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                  return hay.includes(q);
                })
                .map((m) => (
                <tr
                  key={m._id}
                  className="cursor-pointer hover:bg-slate-50"
                  onClick={() => openDetail(m)}
                >
                  <td className="px-4 py-3 text-sm font-medium text-blue-700">
                    {m.leadId?.name ?? 'Unknown lead'}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">{schoolName(m.leadId)}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">{m.leadId?.phone ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">{m.employeeId?.name ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700">
                    {new Date(m.scheduledAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">{m.location}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">{m.meetingType}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle[m.status]}`}
                    >
                      {m.status.replace('_', ' ')}
                    </span>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    No meetings match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitCreate}
            className="max-h-[90dvh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex justify-between">
              <h3 className="text-lg font-semibold">Schedule meeting</h3>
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
                <option value="">Select accessible lead</option>
                {leads.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name} · {schoolName(l)}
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
                  {employees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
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
                <label className={labelClass}>Meeting type *</label>
                <select
                  className={inputClass}
                  value={form.meetingType}
                  onChange={(e) => setForm({ ...form, meetingType: e.target.value })}
                >
                  {['ONLINE', 'OFFICE', 'COLLEGE', 'OTHER'].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={labelClass}>Location / link *</label>
              <input
                required
                className={inputClass}
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
            <div>
              <label className={labelClass}>Purpose</label>
              <textarea
                className={inputClass}
                rows={2}
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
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
                Save meeting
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
                  {selected.leadId?.name ?? 'Meeting details'}
                </h3>
                <p className="text-sm text-slate-500">
                  {schoolName(selected.leadId)} · {selected.leadId?.phone ?? 'No phone'}
                </p>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle[selected.status]}`}
              >
                {selected.status.replace('_', ' ')}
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
            {actionMessage && (
              <p role="status" className="text-sm text-emerald-700">
                {actionMessage}
              </p>
            )}
            {selected.readOnly ? (
              <div className="space-y-2 rounded bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">
                  Read-only: This meeting belongs to a transferred school and cannot be modified.
                </p>
                <p>Scheduled: {new Date(selected.scheduledAt).toLocaleString()}</p>
                <p>Location: {selected.location}</p>
                {selected.purpose && <p>Purpose: {selected.purpose}</p>}
                {selected.notes && <p>Notes: {selected.notes}</p>}
              </div>
            ) : ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(selected.status) ? (
              <p className="rounded bg-slate-50 p-3 text-sm text-slate-600">
                This meeting is closed.{' '}
                {selected.completedAt
                  ? `Completed ${new Date(selected.completedAt).toLocaleString()}.`
                  : ''}
              </p>
            ) : (
              <>
                <div>
                  <label className={labelClass}>
                    {selected.status === 'POSTPONED'
                      ? 'New date & time to reschedule'
                      : 'Date & time'}
                  </label>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={detail.scheduledAt}
                    onChange={(e) => setDetail({ ...detail, scheduledAt: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Location / link</label>
                  <input
                    className={inputClass}
                    value={detail.location}
                    onChange={(e) => setDetail({ ...detail, location: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Meeting type</label>
                  <select
                    className={inputClass}
                    value={detail.meetingType}
                    onChange={(e) => setDetail({ ...detail, meetingType: e.target.value })}
                  >
                    {['ONLINE', 'OFFICE', 'COLLEGE', 'OTHER'].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Purpose</label>
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={detail.purpose}
                    onChange={(e) => setDetail({ ...detail, purpose: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Discussion notes</label>
                  <textarea
                    className={inputClass}
                    rows={4}
                    value={detail.notes}
                    onChange={(e) => setDetail({ ...detail, notes: e.target.value })}
                  />
                </div>
                <button
                  onClick={saveDetails}
                  className="w-full rounded-md bg-blue-600 py-2 text-sm font-medium text-white"
                >
                  Save details{selected.status === 'POSTPONED' ? ' and reschedule' : ''}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setMeetingStatus('COMPLETED')}
                    className="rounded-md bg-emerald-600 py-2 text-sm text-white"
                  >
                    Mark completed
                  </button>
                  <button
                    onClick={() => setMeetingStatus('POSTPONED')}
                    className="rounded-md bg-amber-500 py-2 text-sm text-white"
                  >
                    Mark postponed
                  </button>
                  <button
                    onClick={() => setMeetingStatus('NO_SHOW')}
                    className="rounded-md border border-red-200 py-2 text-sm text-red-700"
                  >
                    Mark no-show
                  </button>
                  <button
                    onClick={() => setMeetingStatus('CANCELLED')}
                    className="rounded-md border border-slate-300 py-2 text-sm text-slate-700"
                  >
                    Cancel meeting
                  </button>
                </div>
              </>
            )}
            {!selected.readOnly && (
              <div className="border-t pt-4">
                <h4 className="mb-2 text-sm font-semibold">Next-action follow-up</h4>
                <label className={labelClass}>Date & time</label>
                <input
                  type="datetime-local"
                  className={inputClass}
                  value={followUpAt}
                  onChange={(e) => setFollowUpAt(e.target.value)}
                />
                <label className={`${labelClass} mt-3`}>Note</label>
                <input
                  className={inputClass}
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  placeholder="Optional next action"
                />
                <button
                  onClick={addNextAction}
                  className="mt-3 rounded-md border border-blue-200 px-3 py-2 text-sm font-medium text-blue-700"
                >
                  Create follow-up
                </button>
              </div>
            )}
            <p className="border-t pt-3 text-xs text-slate-500">
              Assigned to {selected.employeeId?.name ?? '—'} · {selected.location}
            </p>
          </div>
        </div>
      )}
      {manager && summary?.byEmployee?.length ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="mb-3 text-sm font-semibold">Meetings by employee</h3>
          <div className="flex flex-wrap gap-3">
            {summary.byEmployee.map((emp) => (
              <div key={emp.employeeId} className="rounded bg-slate-50 px-3 py-2 text-sm">
                <span className="font-medium">{emp.name}</span>
                <span className="ml-2 text-slate-500">
                  {emp.scheduled} scheduled · {emp.total} total
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Today: {summary.today} · Upcoming: {summary.upcoming}
          </p>
        </div>
      ) : (
        <div className="text-xs text-slate-500">
          Upcoming: {summary?.upcoming ?? 0} · Requiring attention: {summary?.attention ?? 0}
        </div>
      )}
    </div>
  );
}
