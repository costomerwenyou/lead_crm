import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import SearchFilterBar from '../components/SearchFilterBar';

type ApplicationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN';

type FeeStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'WAIVED';
type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE';
type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
type ActiveTab = 'pipeline' | 'applications' | 'fees' | 'requests';

interface Lead {
  _id: string;
  name: string;
  phone?: string;
  schoolId?: { _id: string; name: string; code?: string } | string;
}

interface FeePayment {
  amount: number;
  paidAt: string;
  method: PaymentMethod;
  reference?: string;
  note?: string;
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
  totalFee?: number;
  paidAmount?: number;
  feeStatus?: FeeStatus;
  admissionNumber?: string;
  admissionDate?: string;
  academicYear?: string;
  payments?: FeePayment[];
  createdAt: string;
  readOnly?: boolean;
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
  initialView?: ActiveTab;
  onOpenProfile?: (leadId: string) => void;
}

const isManagerRole = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';
const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';

const STATUS_COLUMNS: Array<{
  key: ApplicationStatus;
  label: string;
  headerBg: string;
}> = [
    { key: 'DRAFT', label: 'Draft', headerBg: 'bg-slate-100 text-slate-800' },
    { key: 'SUBMITTED', label: 'Submitted', headerBg: 'bg-blue-100 text-blue-900' },
    { key: 'UNDER_REVIEW', label: 'Under Review', headerBg: 'bg-amber-100 text-amber-900' },
    { key: 'APPROVED', label: 'Approved / Admitted', headerBg: 'bg-emerald-100 text-emerald-900' },
    { key: 'REJECTED', label: 'Rejected', headerBg: 'bg-red-100 text-red-900' },
    { key: 'WITHDRAWN', label: 'Withdrawn', headerBg: 'bg-zinc-200 text-zinc-700' },
  ];

const STATUS_COLORS: Record<ApplicationStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  SUBMITTED: 'bg-blue-100 text-blue-800',
  UNDER_REVIEW: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  WITHDRAWN: 'bg-zinc-200 text-zinc-600',
};

const FEE_COLORS: Record<FeeStatus, string> = {
  PAID: 'bg-emerald-100 text-emerald-800',
  PARTIAL: 'bg-amber-100 text-amber-800',
  UNPAID: 'bg-red-100 text-red-800',
  WAIVED: 'bg-slate-100 text-slate-700',
};

const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: ['SUBMITTED', 'WITHDRAWN'],
  SUBMITTED: ['UNDER_REVIEW', 'WITHDRAWN'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

const formatINR = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);

export default function Applications({
  token,
  role,
  initialView = 'applications',
  onOpenProfile,
}: ApplicationsProps): React.JSX.Element {
  const isManager = isManagerRole(role);
  const { toast } = useFeedback();

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialView);
  const [applications, setApplications] = useState<Application[]>([]);
  const [requests, setRequests] = useState<SecondRequest[]>([]);
  const [summary, setSummary] = useState<{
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
  } | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [feeFilter, setFeeFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [dragAppId, setDragAppId] = useState<string | null>(null);

  // Modals / Drawers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<SecondRequest | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  // Create Initial App form
  const [createForm, setCreateForm] = useState({
    leadId: '',
    course: '',
    institution: '',
    totalFee: '',
    academicYear: '2026-27',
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

  // Fee & Admission edit form (for selectedApp)
  const [feeEditForm, setFeeEditForm] = useState({
    totalFee: '',
    feeStatus: 'UNPAID' as FeeStatus,
    admissionNumber: '',
    admissionDate: '',
    academicYear: '',
  });

  // Record payment form (for selectedApp)
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'UPI' as PaymentMethod,
    reference: '',
    note: '',
  });
  const [savingAction, setSavingAction] = useState(false);

  useEffect(() => {
    setActiveTab(initialView);
  }, [initialView]);

  useEffect(() => {
    if (selectedApp) {
      setFeeEditForm({
        totalFee: String(selectedApp.totalFee ?? 0),
        feeStatus: selectedApp.feeStatus ?? 'UNPAID',
        admissionNumber: selectedApp.admissionNumber ?? '',
        admissionDate: selectedApp.admissionDate
          ? new Date(selectedApp.admissionDate).toISOString().slice(0, 10)
          : '',
        academicYear: selectedApp.academicYear ?? '',
      });
      setPaymentForm({ amount: '', method: 'UPI', reference: '', note: '' });
    }
  }, [selectedApp]);

  const fetchApplications = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (activeTab === 'applications' && statusFilter) params.set('status', statusFilter);
      const res: any = await apiFetch(`/applications?${params}`, token);
      setApplications(res.data ?? []);
    } catch (err: any) {
      setError(err.message || 'Failed to load applications');
    }
  }, [token, statusFilter, activeTab]);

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
      const res: any = await apiFetch('/leads?limit=200', token);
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

  const refreshAll = async (keepId?: string) => {
    await Promise.all([fetchApplications(), fetchRequests(), fetchSummary()]);
    if (keepId) {
      const fresh = await apiFetch(`/applications/${keepId}`, token).catch(() => null);
      if (fresh) setSelectedApp(fresh);
    }
  };

  const filteredApplications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter && app.status !== statusFilter) return false;
      if (feeFilter && (app.feeStatus ?? 'UNPAID') !== feeFilter) return false;
      if (q) {
        const hay = [
          app.applicationRef,
          app.leadId?.name,
          app.leadId?.phone,
          app.course,
          app.institution,
          app.employeeId?.name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, search, statusFilter, feeFilter]);

  const handleCreateInitial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/applications', token, {
        method: 'POST',
        body: JSON.stringify({
          leadId: createForm.leadId,
          course: createForm.course,
          institution: createForm.institution || undefined,
          totalFee: createForm.totalFee ? Number(createForm.totalFee) : undefined,
          academicYear: createForm.academicYear || undefined,
          notes: createForm.notes || undefined,
        }),
      });
      setShowCreateModal(false);
      setCreateForm({
        leadId: '',
        course: '',
        institution: '',
        totalFee: '',
        academicYear: '2026-27',
        notes: '',
      });
      toast.success('Application created.');
      await refreshAll();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create application');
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
      toast.success('Second application request submitted.');
      await refreshAll();
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit second application request');
    }
  };

  const handleStatusUpdate = async (id: string, newStatus: ApplicationStatus) => {
    try {
      await apiFetch(`/applications/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      toast.success(`Application moved to ${newStatus.replace('_', ' ')}.`);
      await refreshAll(selectedApp?._id === id ? id : undefined);
    } catch (err: any) {
      toast.error(err.message || 'Status transition failed');
    }
  };

  const handleSaveFeeDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;
    setSavingAction(true);
    try {
      await apiFetch(`/applications/${selectedApp._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          totalFee: Number(feeEditForm.totalFee || 0),
          feeStatus: feeEditForm.feeStatus,
          admissionNumber: feeEditForm.admissionNumber || undefined,
          admissionDate: feeEditForm.admissionDate || undefined,
          academicYear: feeEditForm.academicYear || undefined,
        }),
      });
      toast.success('Fee & admission details saved.');
      await refreshAll(selectedApp._id);
    } catch (err: any) {
      toast.error(err.message || 'Failed to save fee & admission details');
    } finally {
      setSavingAction(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;
    const amt = Number(paymentForm.amount);
    if (!amt || amt <= 0) {
      toast.error('Enter a valid payment amount greater than 0.');
      return;
    }
    setSavingAction(true);
    try {
      await apiFetch(`/applications/${selectedApp._id}/payments`, token, {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          method: paymentForm.method,
          reference: paymentForm.reference || undefined,
          note: paymentForm.note || undefined,
        }),
      });
      toast.success('Fee installment recorded.');
      await refreshAll(selectedApp._id);
    } catch (err: any) {
      toast.error(err.message || 'Failed to record payment');
    } finally {
      setSavingAction(false);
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
      toast.success(approved ? 'Request approved and draft created.' : 'Request rejected.');
      await refreshAll();
    } catch (err: any) {
      toast.error(err.message || 'Review failed');
    }
  };

  const canTransitionTo = (from: ApplicationStatus, to: ApplicationStatus) => {
    if (!ALLOWED_TRANSITIONS[from].includes(to)) return false;
    if (!isManager && !['SUBMITTED', 'WITHDRAWN'].includes(to)) return false;
    return true;
  };

  const filteredFeeApps = useMemo(() => {
    return applications.filter((app) => {
      const fs = app.feeStatus ?? 'UNPAID';
      if (feeFilter && fs !== feeFilter) return false;
      return true;
    });
  }, [applications, feeFilter]);

  const feeTotals = summary?.feeTotals ?? {
    totalFee: 0,
    totalPaid: 0,
    totalPending: 0,
    paidCount: 0,
    partialCount: 0,
    unpaidCount: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {activeTab === 'pipeline'
              ? 'Admission Pipeline'
              : activeTab === 'fees'
                ? 'Fee & Admission Tracking'
                : 'Application Management'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {activeTab === 'pipeline'
              ? 'Drag cards across stages or use 1-click actions to track admissions.'
              : activeTab === 'fees'
                ? 'Monitor fee structures, record installments, and track admission numbers.'
                : 'Manage applications, pipeline stages, fee tracking, and 2nd-app requests.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 sm:text-sm"
          >
            + New Application
          </button>
          {!isManager && (
            <button
              type="button"
              onClick={() => setShowRequestModal(true)}
              className="rounded-lg border border-blue-600 px-3.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 sm:text-sm"
            >
              Request 2nd App
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      {activeTab === 'fees' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-slate-400">Total Fee Value</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{formatINR(feeTotals.totalFee)}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <p className="text-xs font-semibold uppercase text-emerald-700">Collected</p>
            <p className="mt-1 text-2xl font-bold text-emerald-900">{formatINR(feeTotals.totalPaid)}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
            <p className="text-xs font-semibold uppercase text-amber-700">Balance Due</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{formatINR(feeTotals.totalPending)}</p>
          </div>
          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
            <p className="text-xs font-semibold uppercase text-blue-700">Fee Statuses</p>
            <p className="mt-1 text-sm font-bold text-blue-900">
              {feeTotals.paidCount} Paid · {feeTotals.partialCount} Partial · {feeTotals.unpaidCount} Unpaid
            </p>
          </div>
        </div>
      ) : (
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
            <p className="mt-1 text-2xl font-bold text-amber-900">{summary?.counts?.UNDER_REVIEW ?? 0}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <p className="text-xs font-semibold uppercase text-emerald-600">Approved</p>
            <p className="mt-1 text-2xl font-bold text-emerald-900">{summary?.counts?.APPROVED ?? 0}</p>
          </div>
          <div className="col-span-2 rounded-xl border border-purple-100 bg-purple-50 p-4 sm:col-span-1">
            <p className="text-xs font-semibold uppercase text-purple-600">2nd App Requests</p>
            <p className="mt-1 text-2xl font-bold text-purple-900">{summary?.pendingRequests ?? 0}</p>
          </div>
        </div>
      )}

      {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}
      {loading && <div className="py-2 text-center text-xs text-slate-400">Loading records…</div>}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {(
          [
            ['pipeline', 'Admission Pipeline'],
            ['applications', 'Applications List'],
            // ['fees', 'Fees & Admissions'], // Fee Tracking tab commented out for future update
            ['requests', '2nd App Requests'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`border-b-2 px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${activeTab === key
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
          >
            {label}
            {key === 'requests' && (summary?.pendingRequests ?? 0) > 0 && (
              <span className="ml-2 rounded-full bg-purple-600 px-2 py-0.5 text-[11px] text-white">
                {summary?.pendingRequests}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      {activeTab !== 'requests' && (
        <SearchFilterBar
          search={search}
          onSearchChange={setSearch}
          placeholder="Search ref, student, course, or counsellor..."
          showFilters={showFilters}
          onToggleFilters={() => setShowFilters((v) => !v)}
          hasActiveFilters={Boolean(statusFilter || feeFilter)}
          filterAriaLabel="Toggle application filters"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All Statuses</option>
              {STATUS_COLUMNS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.key}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <select
                value={feeFilter}
                onChange={(e) => setFeeFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">All Fee Statuses</option>
                <option value="PAID">PAID</option>
                <option value="PARTIAL">PARTIAL</option>
                <option value="UNPAID">UNPAID</option>
                <option value="WAIVED">WAIVED</option>
              </select>
              {(statusFilter || feeFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('');
                    setFeeFilter('');
                  }}
                  className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </SearchFilterBar>
      )}

      {/* PIPELINE VIEW */}
      {activeTab === 'pipeline' && (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STATUS_COLUMNS.map((col) => {
            const colApps = filteredApplications.filter((a) => a.status === col.key);
            const colFee = colApps.reduce((s, a) => s + (a.totalFee ?? 0), 0);
            return (
              <div
                key={col.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('text/plain') || dragAppId;
                  if (!id) return;
                  const app = applications.find((a) => a._id === id);
                  if (app && app.status !== col.key && canTransitionTo(app.status, col.key)) {
                    void handleStatusUpdate(id, col.key);
                  }
                  setDragAppId(null);
                }}
                className="flex w-72 flex-shrink-0 flex-col rounded-2xl border border-slate-200 bg-slate-100/70"
              >
                <div className={`rounded-t-2xl px-3.5 py-2.5 ${col.headerBg}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide">{col.label}</span>
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-bold">
                      {colApps.length}
                    </span>
                  </div>
                  {colFee > 0 && (
                    <p className="mt-0.5 text-[11px] opacity-80">Fee Value: {formatINR(colFee)}</p>
                  )}
                </div>

                <div className="max-h-[65dvh] flex-1 space-y-2.5 overflow-y-auto p-2.5">
                  {colApps.map((app) => {
                    const nextMoves = app.readOnly
                      ? []
                      : ALLOWED_TRANSITIONS[app.status].filter((t) =>
                          canTransitionTo(app.status, t),
                        );
                    const totalFee = app.totalFee ?? 0;
                    const paid = app.paidAmount ?? 0;
                    return (
                      <div
                        key={app._id}
                        draggable={!app.readOnly && nextMoves.length > 0}
                        onDragStart={(e) => {
                          if (app.readOnly) return;
                          setDragAppId(app._id);
                          e.dataTransfer.setData('text/plain', app._id);
                        }}
                        className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-blue-300"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <p className="font-mono text-[11px] text-slate-400">
                                {app.applicationRef}
                              </p>
                              {app.readOnly && (
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                  Read-only
                                </span>
                              )}
                            </div>
                            {app.leadId?._id && onOpenProfile ? (
                              <button
                                type="button"
                                onClick={() => onOpenProfile(app.leadId._id)}
                                className="text-left text-sm font-bold text-blue-700 hover:underline"
                              >
                                {app.leadId.name}
                              </button>
                            ) : (
                              <p className="text-sm font-bold text-slate-900">
                                {app.leadId?.name ?? '—'}
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${FEE_COLORS[app.feeStatus ?? 'UNPAID']
                              }`}
                          >
                            {app.feeStatus ?? 'UNPAID'}
                          </span>
                        </div>

                        <p className="mt-1 text-xs font-medium text-slate-700">{app.course}</p>
                        {app.institution && (
                          <p className="text-[11px] text-slate-500">{app.institution}</p>
                        )}

                        {totalFee > 0 && (
                          <p className="mt-1.5 text-[11px] text-slate-600">
                            Fee: <strong>{formatINR(paid)}</strong> / {formatINR(totalFee)}
                          </p>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                          <button
                            type="button"
                            onClick={() => setSelectedApp(app)}
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            {app.readOnly ? 'View' : 'Manage & Fees'}
                          </button>

                          <div className="flex flex-wrap gap-1">
                            {nextMoves.map((target) => (
                              <button
                                key={target}
                                type="button"
                                onClick={() => void handleStatusUpdate(app._id, target)}
                                className={`rounded px-2 py-0.5 text-[10px] font-semibold text-white ${target === 'APPROVED'
                                  ? 'bg-emerald-600 hover:bg-emerald-700'
                                  : target === 'REJECTED' || target === 'WITHDRAWN'
                                    ? 'bg-slate-600 hover:bg-slate-700'
                                    : 'bg-blue-600 hover:bg-blue-700'
                                  }`}
                              >
                                → {target.replace('_', ' ')}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {colApps.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400">
                      No applications
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* APPLICATIONS LIST VIEW */}
      {activeTab === 'applications' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Ref</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Student</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Course / Inst.</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Type</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Fee Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Counsellor</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredApplications.map((app) => (
                  <tr key={app._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {app.applicationRef}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {app.leadId?._id && onOpenProfile ? (
                        <button
                          type="button"
                          onClick={() => onOpenProfile(app.leadId._id)}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {app.leadId.name}
                        </button>
                      ) : (
                        <p className="font-medium text-slate-900">{app.leadId?.name ?? '—'}</p>
                      )}
                      <p className="text-xs text-slate-400">{app.leadId?.phone ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <p className="text-slate-900">{app.course}</p>
                      {app.institution && <p className="text-xs text-slate-500">{app.institution}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${app.isInitial ? 'bg-blue-50 text-blue-700' : 'bg-purple-50 text-purple-700'
                          }`}
                      >
                        {app.isInitial ? 'Initial' : '2nd App'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${STATUS_COLORS[app.status]}`}>
                          {app.status}
                        </span>
                        {app.readOnly && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            Read-only
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${FEE_COLORS[app.feeStatus ?? 'UNPAID']}`}>
                        {app.feeStatus ?? 'UNPAID'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{app.employeeId?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-right text-sm">
                      <button
                        type="button"
                        onClick={() => setSelectedApp(app)}
                        className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        {app.readOnly ? 'View' : 'Manage'}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredApplications.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-400">
                      No applications recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FEES & ADMISSIONS VIEW (commented out for future update)
      {activeTab === 'fees' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={feeFilter}
              onChange={(e) => setFeeFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">All Fee Statuses</option>
              <option value="PAID">PAID</option>
              <option value="PARTIAL">PARTIAL</option>
              <option value="UNPAID">UNPAID</option>
              <option value="WAIVED">WAIVED</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Student / Ref</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Course &amp; Year</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Admission # / Date</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Total Fee</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Paid</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Balance</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Fee Status</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredFeeApps.map((app) => {
                  const totalFee = app.totalFee ?? 0;
                  const paid = app.paidAmount ?? 0;
                  const balance = Math.max(0, totalFee - paid);
                  const feeStatus = app.feeStatus ?? 'UNPAID';
                  return (
                    <tr key={app._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-sm">
                        {app.leadId?._id && onOpenProfile ? (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(app.leadId._id)}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            {app.leadId.name}
                          </button>
                        ) : (
                          <p className="font-semibold text-slate-900">{app.leadId?.name ?? '—'}</p>
                        )}
                        <p className="font-mono text-xs text-slate-400">{app.applicationRef}</p>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <p className="text-slate-900">{app.course}</p>
                        <p className="text-xs text-slate-500">{app.academicYear || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p className="font-semibold text-slate-800">{app.admissionNumber || 'Not assigned'}</p>
                        <p>{app.admissionDate ? new Date(app.admissionDate).toLocaleDateString() : '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-slate-800">
                        {formatINR(totalFee)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-emerald-700">
                        {formatINR(paid)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-amber-700">
                        {formatINR(balance)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={`rounded-full px-2.5 py-0.5 font-semibold ${FEE_COLORS[feeStatus]}`}>
                          {feeStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedApp(app)}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Fees &amp; Pay
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredFeeApps.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-400">
                      No application fee records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      */}

      {/* 2ND APPLICATION REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Lead</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Requested Course</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Reason</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Requested By</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Status</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {requests.map((req) => (
                  <tr key={req._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">{req.leadId?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-sm">
                      <p className="text-slate-900">{req.requestedCourse}</p>
                      {req.requestedInstitution && (
                        <p className="text-xs text-slate-500">{req.requestedInstitution}</p>
                      )}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-600">{req.reason}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{req.requestedBy?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${req.status === 'PENDING'
                          ? 'bg-purple-100 text-purple-800'
                          : req.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                          }`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm">
                      {isManager && req.status === 'PENDING' ? (
                        <button
                          type="button"
                          onClick={() => setSelectedRequest(req)}
                          className="rounded-lg bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100"
                        >
                          Review
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {req.reviewedBy ? `By ${req.reviewedBy.name}` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {requests.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                      No second-application requests submitted.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE APPLICATION MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Create Initial Application</h3>
            <form onSubmit={handleCreateInitial} className="mt-4 space-y-3">
              <div>
                <label className={labelClass}>Student Lead *</label>
                <select
                  required
                  value={createForm.leadId}
                  onChange={(e) => setCreateForm({ ...createForm, leadId: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Select lead...</option>
                  {leads.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name} ({l.phone || 'No Phone'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Course *</label>
                <input
                  required
                  placeholder="e.g. B.Tech Computer Science"
                  value={createForm.course}
                  onChange={(e) => setCreateForm({ ...createForm, course: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Institution</label>
                  <input
                    placeholder="Optional"
                    value={createForm.institution}
                    onChange={(e) => setCreateForm({ ...createForm, institution: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Total Fee (INR)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 85000"
                    value={createForm.totalFee}
                    onChange={(e) => setCreateForm({ ...createForm, totalFee: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Academic Year</label>
                <input
                  placeholder="2026-27"
                  value={createForm.academicYear}
                  onChange={(e) => setCreateForm({ ...createForm, academicYear: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Notes</label>
                <textarea
                  rows={2}
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Create Draft
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REQUEST 2ND APPLICATION MODAL */}
      {showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Request Second Application</h3>
            <p className="mt-1 text-xs text-slate-500">Requires admin approval.</p>
            <form onSubmit={handleCreateRequest} className="mt-4 space-y-3">
              <div>
                <label className={labelClass}>Select Existing Application *</label>
                <select
                  required
                  value={requestForm.existingApplicationId}
                  onChange={(e) => {
                    const app = applications.find((a) => a._id === e.target.value);
                    setRequestForm({
                      ...requestForm,
                      existingApplicationId: e.target.value,
                      leadId: app?.leadId?._id || '',
                    });
                  }}
                  className={inputClass}
                >
                  <option value="">Select initial application...</option>
                  {applications
                    .filter((a) => a.isInitial && !a.readOnly)
                    .map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.leadId?.name} — {a.course} ({a.applicationRef})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Requested Course *</label>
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
                />
              </div>
              <div>
                <label className={labelClass}>Justification / Reason *</label>
                <textarea
                  required
                  rows={3}
                  value={requestForm.reason}
                  onChange={(e) => setRequestForm({ ...requestForm, reason: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* APPLICATION & FEE MANAGEMENT MODAL */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <p className="font-mono text-xs text-slate-400">{selectedApp.applicationRef}</p>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedApp.leadId?.name} — {selectedApp.course}
                </h3>
                {selectedApp.institution && (
                  <p className="text-xs text-slate-500">{selectedApp.institution}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            {selectedApp.readOnly && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                Read-only: This school was transferred to another employee. You can view this
                application, but cannot make changes or record payments.
              </div>
            )}

            {/* Stage Transition Controls */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Pipeline Stage:</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_COLORS[selectedApp.status]
                    }`}
                >
                  {selectedApp.status}
                </span>
              </div>
              {!selectedApp.readOnly && (
                <div className="flex flex-wrap gap-2">
                  {ALLOWED_TRANSITIONS[selectedApp.status]
                    .filter((t) => canTransitionTo(selectedApp.status, t))
                    .map((target) => (
                      <button
                        key={target}
                        type="button"
                        onClick={() => void handleStatusUpdate(selectedApp._id, target)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${target === 'APPROVED'
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : target === 'REJECTED' || target === 'WITHDRAWN'
                            ? 'bg-slate-700 hover:bg-slate-800'
                            : 'bg-blue-600 hover:bg-blue-700'
                          }`}
                      >
                        Move to {target.replace('_', ' ')}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Fee & Admission Summary */}
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[11px] uppercase text-slate-400">Total Fee</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatINR(selectedApp.totalFee ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <p className="text-[11px] uppercase text-emerald-700">Paid</p>
                <p className="mt-1 text-lg font-bold text-emerald-800">
                  {formatINR(selectedApp.paidAmount ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                <p className="text-[11px] uppercase text-amber-700">Balance</p>
                <p className="mt-1 text-lg font-bold text-amber-800">
                  {formatINR(Math.max(0, (selectedApp.totalFee ?? 0) - (selectedApp.paidAmount ?? 0)))}
                </p>
              </div>
            </div>

            {/* Fee & Admission Setup (Manager only) */}
            {isManager && (
              <form
                onSubmit={handleSaveFeeDetails}
                className="mt-5 space-y-3 rounded-xl border border-slate-200 p-4"
              >
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Fee &amp; Admission Settings
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Total Fee (INR)</label>
                    <input
                      type="number"
                      min="0"
                      value={feeEditForm.totalFee}
                      onChange={(e) => setFeeEditForm({ ...feeEditForm, totalFee: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Fee Status</label>
                    <select
                      value={feeEditForm.feeStatus}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, feeStatus: e.target.value as FeeStatus })
                      }
                      className={inputClass}
                    >
                      <option value="UNPAID">UNPAID</option>
                      <option value="PARTIAL">PARTIAL</option>
                      <option value="PAID">PAID</option>
                      <option value="WAIVED">WAIVED</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Admission Number</label>
                    <input
                      placeholder="e.g. ADM-2026-0042"
                      value={feeEditForm.admissionNumber}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, admissionNumber: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Admission Date</label>
                    <input
                      type="date"
                      value={feeEditForm.admissionDate}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, admissionDate: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Academic Year</label>
                    <input
                      placeholder="2026-27"
                      value={feeEditForm.academicYear}
                      onChange={(e) =>
                        setFeeEditForm({ ...feeEditForm, academicYear: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingAction}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  Save Fee &amp; Admission Info
                </button>
              </form>
            )}

            {/* Record Payment Form */}
            {!selectedApp.readOnly && (
              <form
                onSubmit={handleRecordPayment}
                className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/30 p-4"
              >
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                Record Fee Installment
              </h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className={labelClass}>Amount (INR) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="e.g. 25000"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Payment Method *</label>
                  <select
                    value={paymentForm.method}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, method: e.target.value as PaymentMethod })
                    }
                    className={inputClass}
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Reference / Receipt #</label>
                  <input
                    placeholder="UTR / Txn ID"
                    value={paymentForm.reference}
                    onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <input
                placeholder="Payment note (optional)"
                value={paymentForm.note}
                onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })}
                className={inputClass}
              />
              <button
                type="submit"
                disabled={savingAction}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                + Record Payment
              </button>
            </form>
            )}

            {/* Payment History */}
            <div className="mt-4">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Payment History ({selectedApp.payments?.length ?? 0})
              </h4>
              {!selectedApp.payments || selectedApp.payments.length === 0 ? (
                <p className="text-xs text-slate-400">No fee payments recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {selectedApp.payments.map((p, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-emerald-700">{formatINR(p.amount)}</span>{' '}
                        <span className="rounded bg-white px-1.5 py-0.5 font-medium text-slate-700">
                          {p.method}
                        </span>
                        {p.reference && <span className="ml-2 text-slate-500">Ref: {p.reference}</span>}
                        {p.note && <p className="mt-0.5 text-slate-500">{p.note}</p>}
                      </div>
                      <span className="text-slate-400">{new Date(p.paidAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADMIN REVIEW SECOND REQUEST MODAL */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Review 2nd Application Request</h3>
            <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
              <p>
                <strong>Lead:</strong> {selectedRequest.leadId?.name}
              </p>
              <p>
                <strong>Requested Course:</strong> {selectedRequest.requestedCourse}
              </p>
              <p>
                <strong>Reason:</strong> {selectedRequest.reason}
              </p>
            </div>
            <div className="mt-4">
              <label className={labelClass}>Decision Note (Optional)</label>
              <textarea
                rows={2}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedRequest(null)}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleReviewRequest(selectedRequest._id, false)}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => void handleReviewRequest(selectedRequest._id, true)}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Approve &amp; Create Draft
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
