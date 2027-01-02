import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import { DirectCallButton, toTelHref } from '../components/DirectCallButton';
import SearchFilterBar from '../components/SearchFilterBar';

interface Employee {
  _id: string;
  name: string;
  email: string;
}

interface School {
  _id: string;
  name: string;
  code: string;
}

interface Lead {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  designation?: string;
  schoolId?: School;
}

export type FollowUpStatus = 'PENDING' | 'COMPLETED' | 'CANCELLED';

interface FollowUp {
  _id: string;
  leadId: Lead;
  callActivityId?: string;
  meetingId?: string;
  homeVisitId?: string;
  collegeVisitId?: string;
  employeeId: Employee;
  scheduledAt: string;
  note?: string;
  status: FollowUpStatus;
  createdAt: string;
  readOnly?: boolean;
}

interface FollowUpsProps {
  token: string;
  role: string;
  onOpenProfile?: (leadId: string) => void;
}

const statusBadge = (status: FollowUpStatus) => {
  const styles: Record<FollowUpStatus, string> = {
    PENDING: 'bg-amber-100 text-amber-800',
    COMPLETED: 'bg-emerald-100 text-emerald-800',
    CANCELLED: 'bg-slate-100 text-slate-600',
  };
  const labels: Record<FollowUpStatus, string> = {
    PENDING: 'Pending',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${styles[status]}`}>
      {labels[status]}
    </span>
  );
};

function dateKeyLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function FollowUps({
  token,
  role,
  onOpenProfile,
}: FollowUpsProps): React.JSX.Element {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const { toast, confirmDialog } = useFeedback();

  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dueFilter, setDueFilter] = useState<'ALL' | 'OVERDUE' | 'TODAY' | 'UPCOMING'>('ALL');
  const [employeeFilter, setEmployeeFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);

  // Calendar state
  const [calMonth, setCalMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string>(() => dateKeyLocal(new Date()));

  // Reschedule state
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [newScheduleDate, setNewScheduleDate] = useState<string>('');
  const [rescheduleNote, setRescheduleNote] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');

  useEffect(() => {
    if (isManager) {
      apiFetch('/employees?limit=100', token)
        .then((res: any) => setEmployees(res.data ?? []))
        .catch(() => setEmployees([]));
    }
  }, [isManager, token]);

  const fetchFollowUps = useCallback(async () => {
    setLoading(true);
    setActionError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
      if (isManager && employeeFilter) params.set('employeeId', employeeFilter);
      params.set('limit', '200');

      const data: any = await apiFetch(`/follow-ups?${params}`, token);
      setFollowUps(data.data ?? []);
      setTotal(data.total ?? 0);
    } catch {
      setFollowUps([]);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, employeeFilter, isManager]);

  useEffect(() => {
    void fetchFollowUps();
  }, [fetchFollowUps]);

  const now = new Date();
  const todayKey = dateKeyLocal(now);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const reminderStats = useMemo(() => {
    const pending = followUps.filter((f) => f.status === 'PENDING');
    const overdue = pending.filter((f) => new Date(f.scheduledAt) < now);
    const today = pending.filter((f) => dateKeyLocal(new Date(f.scheduledAt)) === todayKey);
    const upcoming = pending.filter((f) => new Date(f.scheduledAt) > endOfToday);
    return {
      overdueCount: overdue.length,
      todayCount: today.length,
      upcomingCount: upcoming.length,
      completedCount: followUps.filter((f) => f.status === 'COMPLETED').length,
    };
  }, [followUps, todayKey]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return followUps.filter((f) => {
      if (q) {
        const hay = [
          f.leadId?.name,
          f.leadId?.phone,
          f.leadId?.schoolId?.name,
          f.note,
          f.employeeId?.name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (dueFilter === 'ALL') return true;
      const dt = new Date(f.scheduledAt);
      if (dueFilter === 'OVERDUE') return f.status === 'PENDING' && dt < now;
      if (dueFilter === 'TODAY') return f.status === 'PENDING' && dateKeyLocal(dt) === todayKey;
      if (dueFilter === 'UPCOMING') return f.status === 'PENDING' && dt > endOfToday;
      return true;
    });
  }, [followUps, dueFilter, todayKey, search]);

  // Group items by YYYY-MM-DD for calendar
  const itemsByDay = useMemo(() => {
    const map = new Map<string, FollowUp[]>();
    for (const item of filteredItems) {
      const k = dateKeyLocal(new Date(item.scheduledAt));
      const arr = map.get(k) ?? [];
      arr.push(item);
      map.set(k, arr);
    }
    return map;
  }, [filteredItems]);

  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay(); // 0=Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ key: string; day: number | null; isCurrentMonth: boolean }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ key: `pad-start-${i}`, day: null, isCurrentMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      cells.push({ key: dateKeyLocal(dt), day: d, isCurrentMonth: true });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, day: null, isCurrentMonth: false });
    }
    return cells;
  }, [calMonth]);

  const selectedDayItems = itemsByDay.get(selectedDay) ?? [];

  const handleComplete = async (id: string) => {
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      toast.success('Follow-up marked completed.');
      void fetchFollowUps();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to update follow-up');
    }
  };

  const handleCancel = async (id: string) => {
    const ok = await confirmDialog({
      title: 'Cancel Follow-up',
      message: 'Cancel this follow-up?',
      confirmLabel: 'Cancel Follow-up',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELLED' }),
      });
      toast.info('Follow-up cancelled.');
      void fetchFollowUps();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to cancel follow-up');
    }
  };

  const openReschedule = (item: FollowUp) => {
    setReschedulingId(item._id);
    const d = new Date(item.scheduledAt);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    setNewScheduleDate(d.toISOString().slice(0, 16));
    setRescheduleNote(item.note ?? '');
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reschedulingId || !newScheduleDate) return;
    setActionError('');
    try {
      await apiFetch(`/follow-ups/${reschedulingId}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          scheduledAt: new Date(newScheduleDate).toISOString(),
          note: rescheduleNote || undefined,
        }),
      });
      setReschedulingId(null);
      setNewScheduleDate('');
      setRescheduleNote('');
      void fetchFollowUps();
    } catch (e: any) {
      setActionError(e.message ?? 'Failed to reschedule follow-up');
    }
  };

  const sourceLabel = (item: FollowUp) =>
    item.homeVisitId
      ? 'Home Visit'
      : item.collegeVisitId
        ? 'School Visit'
        : item.meetingId
          ? 'Meeting'
          : 'Call';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Follow-up Calendar &amp; Reminders</h2>
          <p className="text-sm text-slate-500">
            Track overdue calls, due-today reminders, and upcoming follow-up schedules.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm self-start">
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${viewMode === 'calendar' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            Calendar View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            List View
          </button>
        </div>
      </div>

      {/* Reminder Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setDueFilter(dueFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE')}
          className={`rounded-xl border p-3.5 text-left transition ${dueFilter === 'OVERDUE'
            ? 'border-red-400 bg-red-50 ring-2 ring-red-200'
            : 'border-red-100 bg-red-50/70 hover:border-red-300'
            }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-red-600">Overdue</p>
          <p className="mt-1 text-2xl font-bold text-red-900">{reminderStats.overdueCount}</p>
        </button>

        <button
          type="button"
          onClick={() => setDueFilter(dueFilter === 'TODAY' ? 'ALL' : 'TODAY')}
          className={`rounded-xl border p-3.5 text-left transition ${dueFilter === 'TODAY'
            ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-200'
            : 'border-amber-100 bg-amber-50/70 hover:border-amber-300'
            }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">Due Today</p>
          <p className="mt-1 text-2xl font-bold text-amber-900">{reminderStats.todayCount}</p>
        </button>

        <button
          type="button"
          onClick={() => setDueFilter(dueFilter === 'UPCOMING' ? 'ALL' : 'UPCOMING')}
          className={`rounded-xl border p-3.5 text-left transition ${dueFilter === 'UPCOMING'
            ? 'border-blue-400 bg-blue-50 ring-2 ring-blue-200'
            : 'border-blue-100 bg-blue-50/70 hover:border-blue-300'
            }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Upcoming</p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{reminderStats.upcomingCount}</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setDueFilter('ALL');
            setStatusFilter(statusFilter === 'COMPLETED' ? 'ALL' : 'COMPLETED');
          }}
          className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5 text-left transition hover:border-emerald-300"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Completed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">{reminderStats.completedCount}</p>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search student, school, phone, or note..."
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        hasActiveFilters={statusFilter !== 'ALL' || Boolean(employeeFilter) || dueFilter !== 'ALL'}
        filterAriaLabel="Toggle follow-up filters"
      >
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          {isManager && (
            <select
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All Counsellors</option>
              {employees.map((emp) => (
                <option key={emp._id} value={emp._id}>
                  {emp.name}
                </option>
              ))}
            </select>
          )}

          {(statusFilter !== 'ALL' || employeeFilter || dueFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setEmployeeFilter('');
                setDueFilter('ALL');
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
          )}

          <div className="ml-auto text-xs text-slate-500">
            {filteredItems.length} shown ({total} total)
          </div>
        </div>
      </SearchFilterBar>

      {/* Reschedule Banner */}
      {reschedulingId && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
          <h3 className="mb-2 text-sm font-semibold text-blue-900">Reschedule Follow-up</h3>
          {actionError && <p className="mb-2 text-xs text-red-600">{actionError}</p>}
          <form onSubmit={handleRescheduleSubmit} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-blue-800">
                New Date &amp; Time *
              </label>
              <input
                type="datetime-local"
                required
                value={newScheduleDate}
                onChange={(e) => setNewScheduleDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs font-medium text-blue-800">Note (Optional)</label>
              <input
                type="text"
                placeholder="Reason for reschedule or agenda..."
                value={rescheduleNote}
                onChange={(e) => setRescheduleNote(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setReschedulingId(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading follow-ups…</div>
      ) : viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Month Grid */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-8">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {calMonth.toLocaleString([], { month: 'long', year: 'numeric' })}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))
                  }
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const t = new Date();
                    setCalMonth(new Date(t.getFullYear(), t.getMonth(), 1));
                    setSelectedDay(dateKeyLocal(t));
                  }}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))
                  }
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Next →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1.5">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell) => {
                if (!cell.isCurrentMonth || cell.day === null) {
                  return <div key={cell.key} className="h-20 rounded-xl bg-slate-50/50 sm:h-24" />;
                }
                const dayItems = itemsByDay.get(cell.key) ?? [];
                const isSelected = selectedDay === cell.key;
                const isToday = todayKey === cell.key;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDay(cell.key)}
                    className={`flex h-20 flex-col items-start rounded-xl border p-1.5 text-left transition sm:h-24 sm:p-2 ${isSelected
                      ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-100'
                      : isToday
                        ? 'border-amber-300 bg-amber-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${isToday ? 'bg-blue-600 text-white' : 'text-slate-700'
                          }`}
                      >
                        {cell.day}
                      </span>
                      {dayItems.length > 0 && (
                        <span className="rounded-full bg-slate-900 px-1.5 text-[10px] font-bold text-white">
                          {dayItems.length}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 w-full space-y-0.5 overflow-hidden">
                      {dayItems.slice(0, 2).map((ev) => {
                        const isOverdue =
                          ev.status === 'PENDING' && new Date(ev.scheduledAt) < now;
                        return (
                          <div
                            key={ev._id}
                            className={`truncate rounded px-1 py-0.5 text-[10px] font-medium ${ev.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : isOverdue
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                              }`}
                          >
                            {ev.leadId?.name ?? 'Lead'}
                          </div>
                        );
                      })}
                      {dayItems.length > 2 && (
                        <div className="text-[10px] font-medium text-slate-400">
                          +{dayItems.length - 2} more
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Agenda */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
            <h3 className="text-sm font-bold text-slate-900">
              Agenda · {new Date(`${selectedDay}T00:00:00`).toLocaleDateString([], { dateStyle: 'full' })}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {selectedDayItems.length} follow-up(s) scheduled
            </p>

            <div className="mt-4 space-y-3">
              {selectedDayItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
                  No follow-ups scheduled on this date.
                </div>
              ) : (
                selectedDayItems.map((item) => {
                  const isOverdue =
                    item.status === 'PENDING' && new Date(item.scheduledAt) < now;
                  return (
                    <div
                      key={item._id}
                      className={`rounded-xl border p-3 ${isOverdue ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50/50'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          {item.leadId?._id && onOpenProfile ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(item.leadId._id)}
                              className="text-sm font-bold text-blue-700 hover:underline"
                            >
                              {item.leadId.name}
                            </button>
                          ) : (
                            <p className="text-sm font-bold text-slate-900">
                              {item.leadId?.name ?? 'Unknown Lead'}
                            </p>
                          )}
                          <p className="text-xs text-slate-500">
                            {new Date(item.scheduledAt).toLocaleTimeString([], {
                              timeStyle: 'short',
                            })}{' '}
                            · {sourceLabel(item)}
                          </p>
                        </div>
                      <div className="flex items-center gap-1.5">
                        {item.readOnly && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            Read-only
                          </span>
                        )}
                        {statusBadge(item.status)}
                      </div>
                      </div>

                      {item.note && <p className="mt-2 text-xs text-slate-700">{item.note}</p>}
                      {isManager && item.employeeId?.name && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Assigned: {item.employeeId.name}
                        </p>
                      )}

                      {item.status === 'PENDING' && !item.readOnly && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <DirectCallButton phone={item.leadId?.phone} />
                          <button
                            type="button"
                            onClick={() => void handleComplete(item._id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Complete
                          </button>
                          <button
                            type="button"
                            onClick={() => openReschedule(item)}
                            className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCancel(item._id)}
                            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        /* List View (Responsive cards on mobile, table on md+) */
        <>
          <div className="space-y-3 md:hidden">
            {filteredItems.map((item) => (
              <div
                key={item._id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    {item.leadId?._id && onOpenProfile ? (
                      <button
                        type="button"
                        onClick={() => onOpenProfile(item.leadId._id)}
                        className="text-sm font-bold text-blue-700 hover:underline"
                      >
                        {item.leadId.name}
                      </button>
                    ) : (
                      <p className="text-sm font-bold text-slate-900">
                        {item.leadId?.name ?? 'Unknown Lead'}
                      </p>
                    )}
                    <p className="text-xs text-slate-500">
                      {sourceLabel(item)} · {item.leadId?.schoolId?.name ?? '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {item.readOnly && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        Read-only
                      </span>
                    )}
                    {statusBadge(item.status)}
                  </div>
                </div>
                <p className="mt-2 text-xs font-medium text-slate-700">
                  {new Date(item.scheduledAt).toLocaleString()}
                </p>
                {item.note && <p className="mt-1 text-xs text-slate-600">{item.note}</p>}
                {item.status === 'PENDING' && !item.readOnly && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <DirectCallButton phone={item.leadId?.phone} />
                    <button
                      type="button"
                      onClick={() => void handleComplete(item._id)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => openReschedule(item)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      Reschedule
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {[
                      'Contact / Lead',
                      'Source',
                      'School',
                      'Phone / Email',
                      'Scheduled Time',
                      ...(isManager ? ['Assigned To'] : []),
                      'Status',
                      'Note',
                      'Actions',
                    ].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredItems.map((item) => {
                    const lead = item.leadId;
                    const school = lead?.schoolId;
                    return (
                      <tr key={item._id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-sm font-medium text-slate-900">
                          {lead?._id && onOpenProfile ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(lead._id)}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              {lead.name}
                            </button>
                          ) : (
                            lead?.name ?? 'Unknown Lead'
                          )}
                          {lead?.designation && (
                            <span className="block text-xs font-normal text-slate-400">
                              {lead.designation}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{sourceLabel(item)}</td>
                        <td className="px-4 py-3 text-sm text-slate-500">{school?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-sm text-slate-500">
                          {toTelHref(lead?.phone) ? (
                            <a
                              href={toTelHref(lead?.phone)!}
                              className="font-medium text-blue-700 hover:underline"
                            >
                              {lead?.phone}
                            </a>
                          ) : (
                            lead?.phone && <div>{lead.phone}</div>
                          )}
                          {lead?.email && <div className="text-xs text-slate-400">{lead.email}</div>}
                          {!lead?.phone && !lead?.email && '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-sm font-medium text-slate-800">
                          {new Date(item.scheduledAt).toLocaleString([], {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </td>
                        {isManager && (
                          <td className="px-4 py-3 text-sm text-slate-600">
                            {item.employeeId?.name ?? 'Unknown'}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {statusBadge(item.status)}
                            {item.readOnly && (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                Read-only
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-500">
                          {item.note ?? '—'}
                        </td>
                        <td className="space-x-2 whitespace-nowrap px-4 py-3 text-sm font-medium">
                          {item.readOnly ? (
                            <span className="text-xs text-slate-400">Read-only</span>
                          ) : item.status === 'PENDING' ? (
                            <>
                              <DirectCallButton phone={lead?.phone} />
                              <button
                                type="button"
                                onClick={() => void handleComplete(item._id)}
                                className="text-emerald-600 hover:text-emerald-900"
                              >
                                Complete
                              </button>
                              <button
                                type="button"
                                onClick={() => openReschedule(item)}
                                className="text-blue-600 hover:text-blue-900"
                              >
                                Reschedule
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCancel(item._id)}
                                className="text-red-500 hover:text-red-700"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">No actions</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <tr>
                      <td
                        colSpan={isManager ? 9 : 8}
                        className="px-4 py-8 text-center text-sm text-slate-500"
                      >
                        No follow-ups found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
