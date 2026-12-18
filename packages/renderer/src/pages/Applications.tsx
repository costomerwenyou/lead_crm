import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';

type ApplicationStatus =
  'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

interface Lead {
  _id: string;
  name: string;
  phone?: string;
  schoolId?: { _id: string; name: string; code?: string } | string;
}

interface Application {
  _id: string;
  applicationRef: string;
  leadId: Lead;
  schoolId?: { _id: string; name: string };
  employeeId: { _id: string; name: string; email: string };
  course: string;
  institution?: string;
  status: ApplicationStatus;
  notes?: string;
  isInitial: boolean;
  createdAt: string;
}

interface SecondRequest {
  _id: string;
  leadId: Lead;
  requestedBy: { _id: string; name: string; email: string };
  requestedCourse: string;
  requestedInstitution?: string;
  reason: string;
  status: RequestStatus;
  reviewedBy?: { name: string };
  reviewedAt?: string;
  decisionNote?: string;
  createdAt: string;
}

interface ApplicationsProps {
  token: string;
  role: string;
}

const isManagerRole = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';
const inputClass = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';

const STATUS_COLORS: Record<ApplicationStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  SUBMITTED: 'bg-blue-100 text-blue-800',
  UNDER_REVIEW: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  WITHDRAWN: 'bg-zinc-200 text-zinc-600',
};

export default function Applications({ token, role }: ApplicationsProps): React.JSX.Element {
  const isManager = isManagerRole(role);

  const [activeTab, setActiveTab] = useState<'applications' | 'requests'>('applications');
  const [applications, setApplications] = useState<Application[]>([]);
  const [requests, setRequests] = useState<SecondRequest[]>([]);
  const [summary, setSummary] = useState<{
    counts: Record<string, number>;
    pendingRequests: number;
  } | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('');

  // Creation modal / panels
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);

  // Initial App form
  const [createForm, setCreateForm] = useState({
    leadId: '',
    course: '',
    institution: '',
    notes: '',
  });

  // Second App Request form
  const [requestForm, setRequestForm] = useState({
    leadId: '',
    existingApplicationId: '',
    requestedCourse: '',
    requestedInstitution: '',
    reason: '',
  });

  // Admin decision state
  const [reviewNote, setReviewNote] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<SecondRequest | null>(null);

  const fetchApplications = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      const res: any = await apiFetch(`/applications?${params}`, token);
      setApplications(res.data ?? []);
    } catch (err: any) {
      setError(err.message || 'Failed to load applications');
    }
  }, [token, statusFilter]);

  const fetchRequests = useCallback(async () => {
    try {
      const res: any = await apiFetch('/applications/second-requests', token);
      setRequests(res.data ?? []);
    } catch {
      setRequests([]);
    }
  }, [token]);

  const fetchSummary = useCallback(async () => {
    try {
      const res: any = await apiFetch('/applications/summary', token);
      setSummary(res);
    } catch {
      setSummary(null);
    }
  }, [token]);

  const fetchLeads = useCallback(async () => {
    try {
      const res: any = await apiFetch('/leads?limit=100', token);
      setLeads(res.data ?? res ?? []);
    } catch {
      setLeads([]);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchApplications(), fetchRequests(), fetchSummary(), fetchLeads()]).finally(() =>
      setLoading(false),
    );
  }, [fetchApplications, fetchRequests, fetchSummary, fetchLeads]);

  const handleCreateInitial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/applications', token, {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      setShowCreateModal(false);
      setCreateForm({ leadId: '', course: '', institution: '', notes: '' });
      fetchApplications();
      fetchSummary();
    } catch (err: any) {
      alert(err.message || 'Failed to create application');
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/applications/second-requests', token, {
        method: 'POST',
        body: JSON.stringify(requestForm),
      });
      setShowRequestModal(false);
      setRequestForm({
        leadId: '',
        existingApplicationId: '',
        requestedCourse: '',
        requestedInstitution: '',
        reason: '',
      });
      fetchRequests();
      fetchSummary();
    } catch (err: any) {
      alert(err.message || 'Failed to submit second application request');
    }
  };

  const handleStatusUpdate = async (id: string, newStatus: ApplicationStatus) => {
    try {
      await apiFetch(`/applications/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      setSelectedApp(null);
      fetchApplications();
      fetchSummary();
    } catch (err: any) {
      alert(err.message || 'Status transition failed');
    }
  };

  const handleReviewRequest = async (id: string, approved: boolean) => {
    try {
      const endpoint = approved ? 'approve' : 'reject';
      await apiFetch(`/applications/second-requests/${id}/${endpoint}`, token, {
        method: 'POST',
        body: JSON.stringify({ decisionNote: reviewNote }),
      });
      setSelectedRequest(null);
      setReviewNote('');
      fetchRequests();
      fetchApplications();
      fetchSummary();
    } catch (err: any) {
      alert(err.message || 'Review failed');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-800">Application Management</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {isManager
              ? 'Review submissions, update application status, and approve second-application requests.'
              : 'Create initial applications and request approvals for secondary admissions.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isManager && (
            <>
              <button
                onClick={() => setShowCreateModal(true)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-700"
              >
                + Initial Application
              </button>
              <button
                onClick={() => setShowRequestModal(true)}
                className="rounded-lg border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
              >
                Request 2nd App
              </button>
            </>
          )}
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-400">Total Apps</p>
          <p className="mt-1 text-2xl font-bold text-slate-800">
            {Object.values(summary?.counts ?? {}).reduce((a, b) => a + b, 0)}
          </p>
        </div>
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
          <p className="text-xs font-semibold uppercase text-blue-600">Submitted</p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{summary?.counts?.SUBMITTED ?? 0}</p>
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase text-amber-600">Under Review</p>
          <p className="mt-1 text-2xl font-bold text-amber-900">
            {summary?.counts?.UNDER_REVIEW ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
          <p className="text-xs font-semibold uppercase text-emerald-600">Approved</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {summary?.counts?.APPROVED ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-purple-100 bg-purple-50 p-4">
          <p className="text-xs font-semibold uppercase text-purple-600">Pending Requests</p>
          <p className="mt-1 text-2xl font-bold text-purple-900">{summary?.pendingRequests ?? 0}</p>
        </div>
      </div>

      {/* Tab Navigation */}
      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {loading && (
        <div className="py-2 text-center text-xs text-slate-400">Loading application records…</div>
      )}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab('applications')}
          className={`border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'applications'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Applications
        </button>
        <button
          onClick={() => setActiveTab('requests')}
          className={`relative border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'requests'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          2nd Application Requests
          {(summary?.pendingRequests ?? 0) > 0 && (
            <span className="ml-2 rounded-full bg-purple-600 px-2 py-0.5 text-xs text-white">
              {summary?.pendingRequests}
            </span>
          )}
        </button>
      </div>

      {/* Content Area */}
      {activeTab === 'applications' ? (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">DRAFT</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="WITHDRAWN">WITHDRAWN</option>
            </select>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                    Ref
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                    Lead
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                    Course / Inst.
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                    Type
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                    Status
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                    Employee
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {applications.map((app) => (
                  <tr key={app._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {app.applicationRef}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <p className="font-medium text-slate-900">{app.leadId?.name ?? '—'}</p>
                      <p className="text-xs text-slate-400">{app.leadId?.phone ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <p className="text-slate-900">{app.course}</p>
                      {app.institution && (
                        <p className="text-xs text-slate-500">{app.institution}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${
                          app.isInitial
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-purple-50 text-purple-700'
                        }`}
                      >
                        {app.isInitial ? 'Initial' : '2nd (Approved)'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          STATUS_COLORS[app.status]
                        }`}
                      >
                        {app.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {app.employeeId?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-sm">
                      <button
                        onClick={() => setSelectedApp(app)}
                        className="rounded px-2 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
                {applications.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">
                      No applications recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Requests Tab */
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                  Lead
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                  Requested Course
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                  Requested By
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                  Reason
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase text-slate-500">
                  Status
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase text-slate-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {requests.map((req) => (
                <tr key={req._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-sm font-medium text-slate-900">
                    {req.leadId?.name ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <p className="text-slate-900">{req.requestedCourse}</p>
                    {req.requestedInstitution && (
                      <p className="text-xs text-slate-400">{req.requestedInstitution}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {req.requestedBy?.name ?? '—'}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-600">
                    {req.reason}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        req.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : req.status === 'REJECTED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {req.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-sm">
                    {isManager && req.status === 'PENDING' && (
                      <button
                        onClick={() => setSelectedRequest(req)}
                        className="rounded bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100"
                      >
                        Review
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                    No requests recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Slide-out Panel for Application Details & Transitions */}
      {selectedApp && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-md bg-white p-6 shadow-xl overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{selectedApp.applicationRef}</h3>
                <p className="text-xs text-slate-500">{selectedApp.course}</p>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div>
                <p className="text-xs text-slate-400">Lead</p>
                <p className="font-semibold text-slate-800">{selectedApp.leadId?.name ?? '—'}</p>
                <p className="text-xs text-slate-500">{selectedApp.leadId?.phone ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Current Status</p>
                <span
                  className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    STATUS_COLORS[selectedApp.status]
                  }`}
                >
                  {selectedApp.status}
                </span>
              </div>
              {selectedApp.notes && (
                <div>
                  <p className="text-xs text-slate-400">Notes</p>
                  <p className="mt-1 text-slate-700 bg-slate-50 p-2 rounded text-xs">
                    {selectedApp.notes}
                  </p>
                </div>
              )}

              {/* Status Action Buttons */}
              <div className="border-t pt-4">
                <p className="text-xs font-semibold text-slate-600 uppercase mb-2">Change Status</p>
                <div className="flex flex-wrap gap-2">
                  {selectedApp.status === 'DRAFT' && (
                    <>
                      <button
                        onClick={() => handleStatusUpdate(selectedApp._id, 'SUBMITTED')}
                        className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Submit
                      </button>
                      <button
                        onClick={() => handleStatusUpdate(selectedApp._id, 'WITHDRAWN')}
                        className="rounded bg-zinc-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
                      >
                        Withdraw
                      </button>
                    </>
                  )}
                  {selectedApp.status === 'SUBMITTED' && isManager && (
                    <>
                      <button
                        onClick={() => handleStatusUpdate(selectedApp._id, 'UNDER_REVIEW')}
                        className="rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                      >
                        Put Under Review
                      </button>
                      <button
                        onClick={() => handleStatusUpdate(selectedApp._id, 'WITHDRAWN')}
                        className="rounded bg-zinc-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
                      >
                        Withdraw
                      </button>
                    </>
                  )}
                  {selectedApp.status === 'UNDER_REVIEW' && isManager && (
                    <>
                      <button
                        onClick={() => handleStatusUpdate(selectedApp._id, 'APPROVED')}
                        className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleStatusUpdate(selectedApp._id, 'REJECTED')}
                        className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Review Request Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Review 2nd Application Request</h3>
            <p className="mt-1 text-xs text-slate-500">
              For Lead: <span className="font-semibold">{selectedRequest.leadId?.name}</span>
            </p>
            <div className="mt-4 space-y-3 text-xs text-slate-600">
              <p>
                <span className="font-semibold">Course:</span> {selectedRequest.requestedCourse}
              </p>
              <p>
                <span className="font-semibold">Reason:</span> {selectedRequest.reason}
              </p>
              <div>
                <label className={labelClass}>Decision Note</label>
                <textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  className={inputClass}
                  placeholder="Optional review note or justification"
                  rows={3}
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setSelectedRequest(null)}
                className="rounded px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={() => handleReviewRequest(selectedRequest._id, false)}
                className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Reject Request
              </button>
              <button
                onClick={() => handleReviewRequest(selectedRequest._id, true)}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Approve & Create 2nd App
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Initial Application Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <form
            onSubmit={handleCreateInitial}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Create Initial Application</h3>
            <div>
              <label className={labelClass}>Lead</label>
              <select
                required
                value={createForm.leadId}
                onChange={(e) => setCreateForm({ ...createForm, leadId: e.target.value })}
                className={inputClass}
              >
                <option value="">Select a Lead</option>
                {leads.map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name} ({typeof l.schoolId === 'object' ? l.schoolId?.name : 'Lead'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Course</label>
              <input
                required
                value={createForm.course}
                onChange={(e) => setCreateForm({ ...createForm, course: e.target.value })}
                className={inputClass}
                placeholder="e.g. Computer Science"
              />
            </div>
            <div>
              <label className={labelClass}>Institution</label>
              <input
                value={createForm.institution}
                onChange={(e) => setCreateForm({ ...createForm, institution: e.target.value })}
                className={inputClass}
                placeholder="Optional"
              />
            </div>
            <div>
              <label className={labelClass}>Notes</label>
              <textarea
                value={createForm.notes}
                onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                className={inputClass}
                rows={2}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Create Application
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Submit 2nd Application Request Modal */}
      {showRequestModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
          <form
            onSubmit={handleCreateRequest}
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Request Second Application</h3>
            <p className="text-xs text-slate-500">
              Per business rules, subsequent applications require manager approval.
            </p>
            <div>
              <label className={labelClass}>Existing Application</label>
              <select
                required
                value={requestForm.existingApplicationId}
                onChange={(e) => {
                  const appId = e.target.value;
                  const found = applications.find((a) => a._id === appId);
                  setRequestForm({
                    ...requestForm,
                    existingApplicationId: appId,
                    leadId: found ? (found.leadId?._id ?? (found.leadId as any)) : '',
                  });
                }}
                className={inputClass}
              >
                <option value="">Select Existing Application</option>
                {applications.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.applicationRef} — {a.leadId?.name} ({a.course})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Requested Course</label>
              <input
                required
                value={requestForm.requestedCourse}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, requestedCourse: e.target.value })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Requested Institution</label>
              <input
                value={requestForm.requestedInstitution}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, requestedInstitution: e.target.value })
                }
                className={inputClass}
                placeholder="Optional"
              />
            </div>
            <div>
              <label className={labelClass}>Reason (min 10 characters)</label>
              <textarea
                required
                minLength={10}
                value={requestForm.reason}
                onChange={(e) => setRequestForm({ ...requestForm, reason: e.target.value })}
                className={inputClass}
                placeholder="Explain why a second application is needed"
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRequestModal(false)}
                className="rounded px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-700"
              >
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
