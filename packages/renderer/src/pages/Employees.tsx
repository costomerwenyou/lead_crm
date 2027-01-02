import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import SearchFilterBar from '../components/SearchFilterBar';
import { toTelHref } from '../components/DirectCallButton';

interface Employee {
  _id: string;
  employeeId?: string;
  name: string;
  email?: string;
  phone?: string;
  designation?: string;
  role: string;
  isActive: boolean;
}

interface SchoolAllocation {
  _id: string;
  allocatedDate: string;
  isActive: boolean;
  schoolId: { _id: string; name: string; code: string; city?: string; isActive: boolean } | null;
}

interface ResetRequestItem {
  _id: string;
  employeeId?: string;
  email?: string;
  note?: string;
  status: 'PENDING' | 'CODE_ISSUED';
  codeExpiresAt?: string;
  createdAt: string;
  userId: {
    _id: string;
    name: string;
    employeeId?: string;
    email?: string;
    role: string;
    isActive: boolean;
  } | null;
}

interface EmployeesProps {
  token: string;
  role: string;
}

export default function Employees({ token, role }: EmployeesProps): React.JSX.Element {
  const { toast } = useFeedback();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [resetRequests, setResetRequests] = useState<ResetRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    employeeId: '',
    name: '',
    designation: '',
    email: '',
    phone: '',
    password: '',
    role: 'EMPLOYEE',
  });
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<Employee | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [showTempPwd, setShowTempPwd] = useState(false);
  const [issuedCodeInfo, setIssuedCodeInfo] = useState<{
    resetCode: string;
    expiresAt: string;
    employeeId?: string;
    email?: string;
  } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  // Employee schools side panel
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [empSchools, setEmpSchools] = useState<SchoolAllocation[]>([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);

  const fetchEmployees = useCallback(async () => {
    try {
      setLoading(true);
      const [data, reqs] = await Promise.all([
        apiFetch('/employees', token),
        apiFetch('/employees/reset-requests', token).catch(() => []),
      ]);
      setEmployees(data.data);
      setResetRequests(Array.isArray(reqs) ? reqs : []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  const openSchoolsPanel = async (emp: Employee) => {
    setSelectedEmp(emp);
    setSchoolsLoading(true);
    try {
      const data = await apiFetch(`/employees/${emp._id}/schools`, token);
      setEmpSchools(data);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to load schools');
    } finally {
      setSchoolsLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/employees', token, {
        method: 'POST',
        body: JSON.stringify({
          employeeId: formData.employeeId.trim().toUpperCase(),
          name: formData.name.trim(),
          designation: formData.designation.trim() || undefined,
          email: formData.email.trim() || undefined,
          phone: formData.phone.trim() || undefined,
          password: formData.password,
          role: formData.role,
        }),
      });
      setShowForm(false);
      setFormData({
        employeeId: '',
        name: '',
        designation: '',
        email: '',
        phone: '',
        password: '',
        role: 'EMPLOYEE',
      });
      toast.success('Employee created.');
      fetchEmployees();
    } catch (err: any) {
      toast.error(err.message ?? 'Failed to create employee');
    }
  };

  const toggleStatus = async (id: string, currentStatus: boolean) => {
    try {
      await apiFetch(`/employees/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentStatus }),
      });
      toast.success(`Employee ${currentStatus ? 'deactivated' : 'activated'}.`);
      fetchEmployees();
    } catch (err: any) {
      toast.error(err.message ?? 'Failed to update employee');
    }
  };

  const openResetModal = (emp: Employee) => {
    setResetTarget(emp);
    setTempPassword('');
    setShowTempPwd(false);
    setIssuedCodeInfo(null);
  };

  const handleGenerateResetCode = async (empId: string) => {
    setResetBusy(true);
    try {
      const res = await apiFetch(`/employees/${empId}/reset-password`, token, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setIssuedCodeInfo(res);
      toast.success('6-digit reset code generated.');
      void fetchEmployees();
    } catch (err: any) {
      toast.error(err.message ?? 'Failed to generate reset code');
    } finally {
      setResetBusy(false);
    }
  };

  const handleSetTempPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetBusy(true);
    try {
      await apiFetch(`/employees/${resetTarget._id}/reset-password`, token, {
        method: 'POST',
        body: JSON.stringify({ newPassword: tempPassword }),
      });
      toast.success(`Password updated for ${resetTarget.name}.`);
      setResetTarget(null);
      setTempPassword('');
      void fetchEmployees();
    } catch (err: any) {
      toast.error(err.message ?? 'Failed to update password');
    } finally {
      setResetBusy(false);
    }
  };

  const handleDismissRequest = async (requestId: string) => {
    try {
      await apiFetch(`/employees/reset-requests/${requestId}/dismiss`, token, {
        method: 'POST',
      });
      toast.info('Reset request dismissed.');
      void fetchEmployees();
    } catch (err: any) {
      toast.error(err.message ?? 'Failed to dismiss request');
    }
  };

  const filteredEmployees = employees.filter((emp) => {
    if (roleFilter !== 'ALL' && emp.role !== roleFilter) return false;
    if (statusFilter === 'ACTIVE' && !emp.isActive) return false;
    if (statusFilter === 'INACTIVE' && emp.isActive) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (
        !(emp.employeeId ?? '').toLowerCase().includes(q) &&
        !emp.name.toLowerCase().includes(q) &&
        !(emp.designation ?? '').toLowerCase().includes(q) &&
        !(emp.email ?? '').toLowerCase().includes(q) &&
        !(emp.phone ?? '').toLowerCase().includes(q)
      )
        return false;
    }
    return true;
  });

  if (loading) return <div className="p-4 text-slate-500">Loading employees...</div>;
  if (error) return <div className="p-4 text-red-500">{error}</div>;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-slate-800">Employee Management</h2>
          <button
            onClick={() => setShowForm(!showForm)}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {showForm ? 'Cancel' : 'Add Employee'}
          </button>
        </div>

        <SearchFilterBar
          search={search}
          onSearchChange={setSearch}
          placeholder="Search ID, name, designation, email, or phone..."
          showFilters={showFilters}
          onToggleFilters={() => setShowFilters((v) => !v)}
          hasActiveFilters={roleFilter !== 'ALL' || statusFilter !== 'ALL'}
          filterAriaLabel="Toggle employee filters"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="ALL">All Roles</option>
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Admin</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>
              {(roleFilter !== 'ALL' || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                  className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </SearchFilterBar>

        {showForm && (
          <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <form
              onSubmit={handleCreate}
              className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium text-slate-700">Employee ID</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. SJ"
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm uppercase"
                  value={formData.employeeId}
                  onChange={(e) => setFormData({ ...formData, employeeId: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Name</label>
                <input
                  required
                  type="text"
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Designation (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. DEPT. OF PHYSICS"
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.designation}
                  onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Phone Number</label>
                <input
                  required
                  type="tel"
                  placeholder="e.g. 9876543210"
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  placeholder="name@weandyou.in"
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Password</label>
                <div className="relative mt-1">
                  <input
                    required
                    type={showCreatePwd ? 'text' : 'password'}
                    minLength={6}
                    placeholder="e.g. SJ@123"
                    className="w-full rounded-md border border-slate-300 p-2 pr-14 text-sm"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePwd((v) => !v)}
                    aria-label={showCreatePwd ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    {showCreatePwd ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Role</label>
                <select
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                >
                  <option value="EMPLOYEE">Employee</option>
                  <option value="ADMIN">Admin</option>
                  {role === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">Super Admin</option>}
                </select>
              </div>
              <div>
                <button
                  type="submit"
                  className="w-full rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
                >
                  Save Employee
                </button>
              </div>
            </form>
          </div>
        )}

        {resetRequests.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-amber-900">
                Pending Password Reset Requests ({resetRequests.length})
              </h3>
            </div>
            <ul className="space-y-2">
              {resetRequests.map((req) => (
                <li
                  key={req._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-white px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-medium text-slate-900">
                      {req.userId?.name ?? req.employeeId ?? req.email}
                    </span>{' '}
                    <span className="text-xs text-slate-500">
                      ({req.userId?.employeeId || req.employeeId || req.userId?.email || req.email})
                    </span>
                    {req.note && <p className="text-xs text-slate-600">Note: {req.note}</p>}
                    <p className="text-[11px] text-slate-400">
                      Requested {new Date(req.createdAt).toLocaleString()} · Status:{' '}
                      {req.status === 'CODE_ISSUED' ? 'Reset code issued' : 'Pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {req.userId && (
                      <button
                        type="button"
                        onClick={() => {
                          openResetModal({
                            _id: req.userId!._id,
                            employeeId: req.userId!.employeeId,
                            name: req.userId!.name,
                            email: req.userId!.email,
                            role: req.userId!.role,
                            isActive: req.userId!.isActive,
                          });
                        }}
                        className="rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Issue Code / Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDismissRequest(req._id)}
                      className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  ID
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Phone
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Role
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredEmployees.map((emp) => (
                <tr
                  key={emp._id}
                  onClick={() => openSchoolsPanel(emp)}
                  className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                    selectedEmp?._id === emp._id ? 'bg-blue-50 hover:bg-blue-50' : ''
                  }`}
                >
                  <td className="whitespace-nowrap px-6 py-4 font-mono text-sm font-semibold text-blue-700">
                    {emp.employeeId || '—'}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-slate-900">
                    <div>{emp.name}</div>
                    {emp.designation && (
                      <div className="text-xs font-normal text-slate-400">{emp.designation}</div>
                    )}
                  </td>
                  <td
                    onClick={(e) => e.stopPropagation()}
                    className="whitespace-nowrap px-6 py-4 text-sm text-slate-500"
                  >
                    {toTelHref(emp.phone) ? (
                      <a href={toTelHref(emp.phone)!} className="text-blue-600 hover:underline">
                        {emp.phone}
                      </a>
                    ) : (
                      emp.phone || '—'
                    )}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-500">
                    <span
                      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${emp.role === 'SUPER_ADMIN' ? 'bg-purple-100 text-purple-800' : emp.role === 'ADMIN' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-800'}`}
                    >
                      {emp.role}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-500">
                    <span
                      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${emp.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}
                    >
                      {emp.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td
                    onClick={(e) => e.stopPropagation()}
                    className="whitespace-nowrap px-6 py-4 text-sm font-medium space-x-3"
                  >
                    <button
                      onClick={() => openSchoolsPanel(emp)}
                      className="text-blue-600 hover:text-blue-900"
                    >
                      Schools
                    </button>
                    <button
                      onClick={() => toggleStatus(emp._id, emp.isActive)}
                      className={
                        emp.isActive
                          ? 'text-red-600 hover:text-red-900'
                          : 'text-green-600 hover:text-green-900'
                      }
                    >
                      {emp.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
              {filteredEmployees.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-4 text-center text-sm text-slate-500">
                    No employees found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Details & Assigned Schools panel (modal on mobile, sticky side panel on desktop) */}
      {selectedEmp && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedEmp(null);
          }}
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 lg:static lg:inset-auto lg:z-auto lg:block lg:w-80 lg:shrink-0 lg:bg-transparent lg:p-0"
        >
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto space-y-4 rounded-xl bg-white p-4 shadow-xl ring-1 ring-slate-200 lg:sticky lg:top-0 lg:max-w-none lg:max-h-[calc(100dvh-7rem)] lg:shadow-sm">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  {selectedEmp.employeeId && (
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                      {selectedEmp.employeeId}
                    </span>
                  )}
                  <h3 className="font-semibold text-slate-900">{selectedEmp.name}</h3>
                </div>
                {selectedEmp.designation && (
                  <p className="mt-0.5 text-xs text-slate-500">{selectedEmp.designation}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmp(null)}
                aria-label="Close employee details"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500">Email</span>
                <span className="truncate font-medium text-slate-800">
                  {selectedEmp.email || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500">Phone</span>
                <span className="font-medium text-slate-800">
                  {toTelHref(selectedEmp.phone) ? (
                    <a href={toTelHref(selectedEmp.phone)!} className="text-blue-600 hover:underline">
                      {selectedEmp.phone}
                    </a>
                  ) : (
                    selectedEmp.phone || '—'
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500">Role</span>
                <span className="font-medium text-slate-800">{selectedEmp.role}</span>
              </div>
            </div>

            {(selectedEmp.role !== 'SUPER_ADMIN' || role === 'SUPER_ADMIN') && (
              <button
                type="button"
                onClick={() => openResetModal(selectedEmp)}
                className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
              >
                Reset Password
              </button>
            )}

            <div className="space-y-2 pt-1">
              <h4 className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Assigned Schools
              </h4>
              {schoolsLoading ? (
                <div className="text-sm text-slate-400">Loading…</div>
              ) : empSchools.length === 0 ? (
                <div className="text-sm text-slate-400">No schools assigned.</div>
              ) : (
                <ul className="space-y-2">
                  {empSchools.map((a) => {
                    const s = a.schoolId;
                    return (
                      <li key={a._id} className="rounded-md border border-slate-100 p-2 text-sm">
                        {s ? (
                          <>
                            <div className="font-medium text-slate-800">
                              {s.name}{' '}
                              <span className="font-mono text-xs text-slate-400">{s.code}</span>
                            </div>
                            <div className="text-xs text-slate-500">{s.city ?? '—'}</div>
                            <div className="mt-1 text-xs text-slate-400">
                              Allocated {new Date(a.allocatedDate).toLocaleDateString()} ·{' '}
                              {a.isActive ? 'Active' : 'Removed'}
                              {!s.isActive && ' · School inactive'}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">School record unavailable</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResetTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Reset Password — {resetTarget.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {[resetTarget.employeeId, resetTarget.email].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 space-y-2">
              <p className="text-xs font-medium text-blue-900">
                Option 1: Generate a 6-digit one-time reset code (valid 30 mins) for the user to
                enter on the Login → Forgot Password screen.
              </p>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => void handleGenerateResetCode(resetTarget._id)}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {resetBusy ? 'Generating…' : 'Generate 6-Digit Reset Code'}
              </button>
              {issuedCodeInfo && (
                <div className="mt-2 rounded-lg border border-blue-200 bg-white p-3">
                  <div className="text-xs text-slate-500">Share this one-time code:</div>
                  <div className="mt-1 font-mono text-2xl font-bold tracking-widest text-blue-700">
                    {issuedCodeInfo.resetCode}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Expires at {new Date(issuedCodeInfo.expiresAt).toLocaleTimeString()}
                  </div>
                </div>
              )}
            </div>

            <form
              onSubmit={handleSetTempPassword}
              className="space-y-2.5 rounded-xl border border-slate-200 p-3.5"
            >
              <p className="text-xs font-medium text-slate-700">
                Option 2: Set a new temporary password directly.
              </p>
              <div className="relative">
                <input
                  type={showTempPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="New password (min 6 chars)"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-14 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowTempPwd((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
                >
                  {showTempPwd ? 'Hide' : 'Show'}
                </button>
              </div>
              <button
                type="submit"
                disabled={resetBusy}
                className="w-full rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Set Password Directly
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
