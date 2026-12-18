import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';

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
}

interface FollowUpsProps {
  token: string;
  role: string;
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
    <span
      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
};

export default function FollowUps({ token, role }: FollowUpsProps): React.JSX.Element {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';

  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [employeeFilter, setEmployeeFilter] = useState<string>('');
  const [employees, setEmployees] = useState<Employee[]>([]);

  // Reschedule modal / inline state
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [newScheduleDate, setNewScheduleDate] = useState<string>('');
  const [rescheduleNote, setRescheduleNote] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');

  // Fetch employees for admin filter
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
      params.set('limit', '50');

      const data: any = await apiFetch(`/follow-ups?${params}`, token);
      setFollowUps(data.data ?? []);
      setTotal(data.total ?? 0);
    } catch (e: any) {
      setFollowUps([]);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, employeeFilter, isManager]);

  useEffect(() => {
    fetchFollowUps();
  }, [fetchFollowUps]);

  const handleComplete = async (id: string) => {
    if (!confirm('Mark this follow-up as Completed?')) return;
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      fetchFollowUps();
    } catch (e: any) {
      alert(e.message ?? 'Failed to update follow-up');
    }
  };

  const handleCancel = async (id: string) => {
    if (!confirm('Cancel this follow-up?')) return;
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELLED' }),
      });
      fetchFollowUps();
    } catch (e: any) {
      alert(e.message ?? 'Failed to cancel follow-up');
    }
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
      fetchFollowUps();
    } catch (e: any) {
      setActionError(e.message ?? 'Failed to reschedule follow-up');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Follow-up Management</h2>
          <p className="text-sm text-slate-500">
            {isManager
              ? 'View and manage scheduled follow-ups across all employees.'
              : 'Keep track of your scheduled follow-ups with interested school contacts.'}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        <div>
          <label className="mr-2 text-xs font-medium text-slate-600">Status:</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
          >
            <option value="PENDING">Pending</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="ALL">All Statuses</option>
          </select>
        </div>

        {isManager && (
          <div>
            <label className="mr-2 text-xs font-medium text-slate-600">Employee:</label>
            <select
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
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

        <div className="ml-auto text-xs text-slate-400">{total} follow-ups</div>
      </div>

      {/* Reschedule Modal / Banner */}
      {reschedulingId && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 shadow-sm">
          <h3 className="mb-2 text-sm font-semibold text-blue-900">Reschedule Follow-up</h3>
          {actionError && <p className="mb-2 text-xs text-red-600">{actionError}</p>}
          <form onSubmit={handleRescheduleSubmit} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-blue-800">
                New Date & Time *
              </label>
              <input
                type="datetime-local"
                required
                value={newScheduleDate}
                onChange={(e) => setNewScheduleDate(e.target.value)}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="mb-1 block text-xs font-medium text-blue-800">
                Note (Optional)
              </label>
              <input
                type="text"
                placeholder="Reason for reschedule or agenda..."
                value={rescheduleNote}
                onChange={(e) => setRescheduleNote(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setReschedulingId(null)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading follow-ups…</div>
      ) : (
        <div className="overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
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
                    className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {followUps.map((item) => {
                const lead = item.leadId;
                const school = lead?.schoolId;
                return (
                  <tr key={item._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">
                      {lead?.name ?? 'Unknown Lead'}
                      {lead?.designation && (
                        <span className="block text-xs font-normal text-slate-400">
                          {lead.designation}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.homeVisitId
                        ? 'Home Visit'
                        : item.collegeVisitId
                          ? 'College Visit'
                          : item.meetingId
                            ? 'Meeting'
                            : 'Call'}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500">{school?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-500">
                      {lead?.phone && <div>{lead.phone}</div>}
                      {lead?.email && <div className="text-xs text-slate-400">{lead.email}</div>}
                      {!lead?.phone && !lead?.email && '—'}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-800 whitespace-nowrap">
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
                    <td className="px-4 py-3">{statusBadge(item.status)}</td>
                    <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">
                      {item.note ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium whitespace-nowrap space-x-2">
                      {item.status === 'PENDING' && (
                        <>
                          <button
                            onClick={() => handleComplete(item._id)}
                            className="text-emerald-600 hover:text-emerald-900"
                            title="Mark Completed"
                          >
                            Complete
                          </button>
                          <button
                            onClick={() => {
                              setReschedulingId(item._id);
                              // Format for datetime-local input
                              const d = new Date(item.scheduledAt);
                              d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
                              setNewScheduleDate(d.toISOString().slice(0, 16));
                              setRescheduleNote(item.note ?? '');
                            }}
                            className="text-blue-600 hover:text-blue-900"
                            title="Reschedule"
                          >
                            Reschedule
                          </button>
                          <button
                            onClick={() => handleCancel(item._id)}
                            className="text-red-500 hover:text-red-700"
                            title="Cancel Follow-up"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      {item.status !== 'PENDING' && (
                        <span className="text-xs text-slate-400">No actions</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {followUps.length === 0 && (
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
      )}
    </div>
  );
}
