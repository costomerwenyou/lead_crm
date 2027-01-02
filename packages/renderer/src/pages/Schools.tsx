import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';
import { toTelHref } from '../components/DirectCallButton';
import SearchFilterBar from '../components/SearchFilterBar';

interface ContactPerson {
  name: string;
  phone: string;
}

interface AssignedEmployee {
  _id: string;
  employeeId?: string;
  name: string;
  designation?: string;
  email?: string;
  isActive?: boolean;
  allocatedDate?: string;
}

interface School {
  _id: string;
  name: string;
  code: string;
  taluk?: string;
  city?: string;
  contactPersons?: ContactPerson[];
  contactPerson?: string;
  contactPhone?: string;
  isActive: boolean;
  assignedEmployee?: AssignedEmployee | null;
  assignedEmployees?: AssignedEmployee[];
}

interface Allocation {
  _id: string;
  allocatedDate: string;
  deallocatedDate?: string;
  isActive: boolean;
  employeeId: {
    _id: string;
    employeeId?: string;
    name: string;
    email?: string;
    role: string;
    isActive: boolean;
  } | null;
  transferredToEmployeeId?: { _id: string; employeeId?: string; name: string; email?: string } | null;
}

interface SchoolDetails extends School {
  allocations: Allocation[];
  stats?: {
    leadsCount: number;
    applicationsCount: number;
  };
}

interface Employee {
  _id: string;
  employeeId?: string;
  name: string;
  designation?: string;
  email?: string;
  role?: string;
  isActive: boolean;
}

interface SchoolsProps {
  token: string;
  role: string;
}

interface SchoolFormState {
  name: string;
  code: string;
  taluk: string;
  city: string;
  contactPersons: ContactPerson[];
}

const makeEmptyForm = (): SchoolFormState => ({
  name: '',
  code: '',
  taluk: '',
  city: '',
  contactPersons: [{ name: '', phone: '' }],
});

function getContacts(s: School): ContactPerson[] {
  if (Array.isArray(s.contactPersons) && s.contactPersons.length > 0) {
    return s.contactPersons;
  }
  if (s.contactPerson) {
    return [{ name: s.contactPerson, phone: s.contactPhone ?? '' }];
  }
  return [];
}

export default function Schools({ token, role }: SchoolsProps): React.JSX.Element {
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const { toast, confirmDialog } = useFeedback();

  const [schools, setSchools] = useState<School[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [assignmentFilter, setAssignmentFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED'>('ALL');
  const [skip, setSkip] = useState(0);
  const limit = 20;

  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState<SchoolFormState>(makeEmptyForm);
  const [editId, setEditId] = useState<string | null>(null);

  // Complete Details & Single-Employee Assignment drawer
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [schoolDetails, setSchoolDetails] = useState<SchoolDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [allEmp, setAllEmp] = useState<Employee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [assigning, setAssigning] = useState(false);

  const fetchSchools = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const q = new URLSearchParams({
        skip: String(skip),
        limit: String(limit),
        ...(search ? { search } : {}),
      });
      const data = await apiFetch(`/schools?${q}`, token);
      setSchools(data.data ?? []);
      setTotal(data.total ?? 0);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, skip, search]);

  useEffect(() => {
    void fetchSchools();
  }, [fetchSchools]);

  useEffect(() => {
    if (!selectedSchoolId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedSchoolId(null);
        setSchoolDetails(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSchoolId]);

  const openDetails = async (school: School) => {
    setSelectedSchoolId(school._id);
    setSelectedEmpId('');
    setDetailsLoading(true);
    try {
      const [details, emps] = await Promise.all([
        apiFetch(`/schools/${school._id}/details`, token),
        canManage ? apiFetch('/employees?limit=200', token) : Promise.resolve({ data: [] }),
      ]);
      setSchoolDetails(details);
      const activeEmployees = (emps.data ?? []).filter(
        (e: Employee) => e.isActive && (!e.role || e.role === 'EMPLOYEE'),
      );
      setAllEmp(activeEmployees);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to load school details');
    } finally {
      setDetailsLoading(false);
    }
  };

  const addContactRow = () => {
    setFormData((prev) => ({
      ...prev,
      contactPersons: [...prev.contactPersons, { name: '', phone: '' }],
    }));
  };

  const updateContactRow = (idx: number, field: keyof ContactPerson, value: string) => {
    setFormData((prev) => ({
      ...prev,
      contactPersons: prev.contactPersons.map((row, i) =>
        i === idx ? { ...row, [field]: value } : row,
      ),
    }));
  };

  const removeContactRow = (idx: number) => {
    setFormData((prev) => {
      if (prev.contactPersons.length <= 1) return prev;
      return {
        ...prev,
        contactPersons: prev.contactPersons.filter((_, i) => i !== idx),
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedContacts = formData.contactPersons
      .map((c) => ({ name: c.name.trim(), phone: c.phone.trim() }))
      .filter((c) => c.name || c.phone);

    if (cleanedContacts.length === 0 || cleanedContacts.some((c) => !c.name || !c.phone)) {
      toast.error('Please enter name and phone number for every contact person.');
      return;
    }

    const payload = {
      name: formData.name.trim(),
      code: formData.code.trim().toUpperCase(),
      taluk: formData.taluk.trim(),
      city: formData.city.trim(),
      contactPersons: cleanedContacts,
    };

    try {
      if (editId) {
        await apiFetch(`/schools/${editId}`, token, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/schools', token, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowForm(false);
      setEditId(null);
      setFormData(makeEmptyForm());
      toast.success(editId ? 'School updated.' : 'School added.');
      await fetchSchools();
      if (editId && selectedSchoolId === editId) {
        const refreshed = await apiFetch(`/schools/${editId}/details`, token);
        setSchoolDetails(refreshed);
      }
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to save school');
    }
  };

  const openEdit = (s: School) => {
    const existingContacts = getContacts(s);
    setFormData({
      name: s.name,
      code: s.code,
      taluk: s.taluk ?? '',
      city: s.city ?? '',
      contactPersons: existingContacts.length > 0 ? existingContacts : [{ name: '', phone: '' }],
    });
    setEditId(s._id);
    setShowForm(true);
  };

  const toggleActive = async (s: School) => {
    const ok = await confirmDialog({
      title: `${s.isActive ? 'Deactivate' : 'Activate'} School`,
      message: `${s.isActive ? 'Deactivate' : 'Activate'} "${s.name}"?`,
      confirmLabel: s.isActive ? 'Deactivate' : 'Activate',
      tone: s.isActive ? 'danger' : 'primary',
    });
    if (!ok) return;
    try {
      await apiFetch(`/schools/${s._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !s.isActive }),
      });
      toast.success(`School ${s.isActive ? 'deactivated' : 'activated'}.`);
      await fetchSchools();
      if (selectedSchoolId === s._id) {
        const refreshed = await apiFetch(`/schools/${s._id}/details`, token);
        setSchoolDetails(refreshed);
      }
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to update school');
    }
  };

  const handleAssignOrChange = async () => {
    if (!selectedEmpId || !schoolDetails) return;
    const newEmp = allEmp.find((e) => e._id === selectedEmpId);
    const assignedList =
      schoolDetails.assignedEmployees ??
      (schoolDetails.assignedEmployee ? [schoolDetails.assignedEmployee] : []);

    if (assignedList.some((e) => e._id === selectedEmpId)) {
      toast.info('This employee is already assigned to this school.');
      return;
    }

    setAssigning(true);
    try {
      await apiFetch(`/schools/${schoolDetails._id}/employees/${selectedEmpId}`, token, {
        method: 'POST',
      });
      setSelectedEmpId('');
      toast.success(`Assigned ${newEmp?.name ?? 'employee'} to ${schoolDetails.name}.`);
      await Promise.all([fetchSchools(), openDetails(schoolDetails)]);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to assign employee');
    } finally {
      setAssigning(false);
    }
  };

  const handleAssignAll = async () => {
    if (!schoolDetails) return;
    const ok = await confirmDialog({
      title: 'Assign to All Employees',
      message: `Assign "${schoolDetails.name}" to all active employees? Every assigned employee will be able to view and update leads, calls, follow-ups, visits, and applications for this school.`,
      confirmLabel: 'Assign All Employees',
      tone: 'primary',
    });
    if (!ok) return;

    setAssigning(true);
    try {
      const res = await apiFetch(`/schools/${schoolDetails._id}/assign-all`, token, {
        method: 'POST',
      });
      toast.success(
        `Assigned to ${res.assignedCount ?? 0} new employee(s) (${res.totalActiveOnSchool ?? 0} active total).`,
      );
      await Promise.all([fetchSchools(), openDetails(schoolDetails)]);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to assign all employees');
    } finally {
      setAssigning(false);
    }
  };

  const handleUnassign = async (empId: string, empName: string) => {
    if (!schoolDetails) return;
    const ok = await confirmDialog({
      title: 'Unassign Employee',
      message: `Remove ${empName} as the assigned employee for "${schoolDetails.name}"? ${empName} will retain read-only access to the records they made.`,
      confirmLabel: 'Unassign',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/schools/${schoolDetails._id}/employees/${empId}`, token, {
        method: 'DELETE',
      });
      toast.info('Employee unassigned.');
      await Promise.all([fetchSchools(), openDetails(schoolDetails)]);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to unassign employee');
    }
  };

  const badge = (active: boolean) => (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold leading-5 ${
        active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
      }`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      {/* ── Main table ── */}
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-800">Schools</h2>
            <p className="text-xs text-slate-500">
              Click any school to view complete details and manage assigned employees.
            </p>
          </div>
          {canManage && (
            <button
              onClick={() => {
                setShowForm(true);
                setEditId(null);
                setFormData(makeEmptyForm());
              }}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Add School
            </button>
          )}
        </div>

        <SearchFilterBar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setSkip(0);
          }}
          placeholder="Search UDISE code, school name, taluk, city, or contact..."
          showFilters={showFilters}
          onToggleFilters={() => setShowFilters((v) => !v)}
          hasActiveFilters={statusFilter !== 'ALL' || assignmentFilter !== 'ALL'}
          filterAriaLabel="Toggle school filters"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
            <div className="flex items-center gap-2">
              <select
                value={assignmentFilter}
                onChange={(e) =>
                  setAssignmentFilter(e.target.value as 'ALL' | 'ASSIGNED' | 'UNASSIGNED')
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="ALL">All Assignments</option>
                <option value="ASSIGNED">Assigned Employee</option>
                <option value="UNASSIGNED">Unassigned</option>
              </select>
              {(statusFilter !== 'ALL' || assignmentFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL');
                    setAssignmentFilter('ALL');
                  }}
                  className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </SearchFilterBar>

        {error && <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {showForm && canManage && (
          <div className="rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h3 className="mb-3 font-medium text-slate-800">
              {editId ? 'Edit School' : 'Add School'}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">School Name *</label>
                  <input
                    required
                    className="mt-0.5 w-full rounded border border-slate-300 p-2 text-sm"
                    placeholder="Enter school name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">UDISE Code *</label>
                  <input
                    required
                    className="mt-0.5 w-full rounded border border-slate-300 p-2 font-mono text-sm uppercase"
                    placeholder="Enter UDISE code"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Taluk *</label>
                  <input
                    required
                    className="mt-0.5 w-full rounded border border-slate-300 p-2 text-sm"
                    placeholder="Enter taluk"
                    value={formData.taluk}
                    onChange={(e) => setFormData({ ...formData, taluk: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">City *</label>
                  <input
                    required
                    className="mt-0.5 w-full rounded border border-slate-300 p-2 text-sm"
                    placeholder="Enter city"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Contact Persons *
                  </label>
                  <button
                    type="button"
                    onClick={addContactRow}
                    className="rounded border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                  >
                    + Add Contact Person
                  </button>
                </div>

                {formData.contactPersons.map((cp, idx) => (
                  <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <input
                      required
                      placeholder="Contact person name *"
                      className="rounded border border-slate-300 bg-white p-2 text-sm"
                      value={cp.name}
                      onChange={(e) => updateContactRow(idx, 'name', e.target.value)}
                    />
                    <input
                      required
                      placeholder="Phone number *"
                      className="rounded border border-slate-300 bg-white p-2 text-sm"
                      value={cp.phone}
                      onChange={(e) => updateContactRow(idx, 'phone', e.target.value)}
                    />
                    {formData.contactPersons.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeContactRow(idx)}
                        className="rounded border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
                >
                  {editId ? 'Save Changes' : 'Create School'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditId(null);
                  }}
                  className="rounded-md border px-4 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {loading ? (
          <div className="py-8 text-center text-slate-500">Loading schools…</div>
        ) : (
          <div className="overflow-x-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {['UDISE Code', 'School Name', 'Taluk', 'City', 'Actions'].map((h) => (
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
                {schools
                  .filter((s) => {
                    if (statusFilter === 'ACTIVE' && !s.isActive) return false;
                    if (statusFilter === 'INACTIVE' && s.isActive) return false;
                    const assignedCount =
                      s.assignedEmployees?.length ?? (s.assignedEmployee ? 1 : 0);
                    if (assignmentFilter === 'ASSIGNED' && assignedCount === 0) return false;
                    if (assignmentFilter === 'UNASSIGNED' && assignedCount > 0) return false;
                    return true;
                  })
                  .map((s) => {
                    const assignedList =
                      s.assignedEmployees ?? (s.assignedEmployee ? [s.assignedEmployee] : []);
                    return (
                  <tr
                    key={s._id}
                    onClick={() => void openDetails(s)}
                    className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                      selectedSchoolId === s._id ? 'bg-blue-50/70' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-sm text-slate-700">{s.code}</td>
                    <td className="px-4 py-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-blue-700 hover:underline">{s.name}</span>
                        {!s.isActive && badge(false)}
                      </div>
                      {assignedList.length > 0 && (
                        <div className="mt-0.5 text-xs text-slate-500">
                          {assignedList.length === 1
                            ? `Assigned: ${assignedList[0].name}`
                            : `Assigned: ${assignedList.length} employees`}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600">{s.taluk || '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-600">{s.city || '—'}</td>
                    <td
                      className="space-x-3 whitespace-nowrap px-4 py-3 text-sm font-medium"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => void openDetails(s)}
                        className="text-blue-600 hover:text-blue-900"
                      >
                        {canManage ? 'Assign Employees' : 'Details'}
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="text-slate-600 hover:text-slate-900"
                        >
                          Edit
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => void toggleActive(s)}
                          className={
                            s.isActive
                              ? 'text-red-600 hover:text-red-900'
                              : 'text-green-600 hover:text-green-900'
                          }
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                    );
                  })}
                {schools.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                      No schools found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>{total} total</span>
          <div className="flex gap-2">
            <button
              disabled={skip === 0}
              onClick={() => setSkip(Math.max(0, skip - limit))}
              className="rounded border px-3 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              disabled={skip + limit >= total}
              onClick={() => setSkip(skip + limit)}
              className="rounded border px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* ── Complete School Details & Single-Employee Assignment (popup modal on phone/tablet, sticky panel on desktop) ── */}
      {selectedSchoolId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={schoolDetails?.name ?? 'School Details'}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedSchoolId(null);
              setSchoolDetails(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-[1px] sm:items-center sm:p-4 lg:static lg:inset-auto lg:z-auto lg:block lg:w-96 lg:shrink-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
        >
          <div className="max-h-[88dvh] w-full shrink-0 space-y-4 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200 sm:max-w-lg sm:rounded-2xl lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7rem)] lg:w-96 lg:rounded-lg lg:shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {schoolDetails?.name ?? 'School Details'}
              </h3>
              {schoolDetails && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                    UDISE: {schoolDetails.code}
                  </span>
                  {badge(schoolDetails.isActive)}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedSchoolId(null);
                setSchoolDetails(null);
              }}
              className="text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          </div>

          {detailsLoading || !schoolDetails ? (
            <div className="py-6 text-center text-sm text-slate-400">Loading school details…</div>
          ) : (
            <>
              {/* Location & Stats */}
              <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-100 bg-slate-50 p-3 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Taluk</div>
                  <div className="font-medium text-slate-800">{schoolDetails.taluk || '—'}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">City</div>
                  <div className="font-medium text-slate-800">{schoolDetails.city || '—'}</div>
                </div>
                {schoolDetails.stats && (
                  <>
                    <div>
                      <div className="text-xs text-slate-500">Active Leads</div>
                      <div className="font-semibold text-slate-800">
                        {schoolDetails.stats.leadsCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Applications</div>
                      <div className="font-semibold text-slate-800">
                        {schoolDetails.stats.applicationsCount}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Contact Persons */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Contact Persons
                </h4>
                {getContacts(schoolDetails).length === 0 ? (
                  <p className="text-sm text-slate-400">No contact persons recorded.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {getContacts(schoolDetails).map((cp, idx) => {
                      const tel = toTelHref(cp.phone);
                      return (
                        <li
                          key={idx}
                          className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-sm"
                        >
                          <span className="font-medium text-slate-800">{cp.name}</span>
                          {tel ? (
                            <a href={tel} className="font-mono text-xs text-blue-600 hover:underline">
                              {cp.phone}
                            </a>
                          ) : (
                            <span className="font-mono text-xs text-slate-600">
                              {cp.phone || '—'}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Assigned Employees (Shared Access) */}
              {(() => {
                const assignedList =
                  schoolDetails.assignedEmployees ??
                  (schoolDetails.assignedEmployee ? [schoolDetails.assignedEmployee] : []);
                const assignedIds = new Set(assignedList.map((e) => e._id));
                const unassignedEmployees = allEmp.filter((e) => !assignedIds.has(e._id));

                return (
                  <div className="space-y-2.5 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Assigned Employees ({assignedList.length})
                      </h4>
                      {canManage && schoolDetails.isActive && unassignedEmployees.length > 0 && (
                        <button
                          type="button"
                          disabled={assigning}
                          onClick={() => void handleAssignAll()}
                          className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                        >
                          {assigning ? 'Assigning…' : 'Assign All Employees'}
                        </button>
                      )}
                    </div>

                    {assignedList.length > 0 ? (
                      <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                        {assignedList.map((emp) => (
                          <li
                            key={emp._id}
                            className="flex items-start justify-between gap-2 rounded-md border border-blue-100 bg-blue-50/50 p-2.5 text-sm"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {emp.employeeId && (
                                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-700 ring-1 ring-blue-200">
                                    {emp.employeeId}
                                  </span>
                                )}
                                <span className="font-semibold text-slate-900">{emp.name}</span>
                              </div>
                              {(emp.designation || emp.email) && (
                                <div className="mt-0.5 truncate text-xs text-slate-500">
                                  {emp.designation || emp.email}
                                </div>
                              )}
                              {emp.allocatedDate && (
                                <div className="mt-0.5 text-[11px] text-slate-400">
                                  Assigned {new Date(emp.allocatedDate).toLocaleDateString()}
                                </div>
                              )}
                            </div>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => void handleUnassign(emp._id, emp.name)}
                                className="shrink-0 text-xs font-medium text-red-600 hover:text-red-800"
                              >
                                Unassign
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="rounded-md border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                        No employees currently assigned.
                      </div>
                    )}

                    {canManage && schoolDetails.isActive && unassignedEmployees.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="flex gap-2">
                          <select
                            value={selectedEmpId}
                            onChange={(e) => setSelectedEmpId(e.target.value)}
                            className="flex-1 rounded border border-slate-300 p-1.5 text-sm"
                          >
                            <option value="">Select employee to add…</option>
                            {unassignedEmployees.map((e) => (
                              <option key={e._id} value={e._id}>
                                {e.employeeId ? `[${e.employeeId}] ` : ''}
                                {e.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleAssignOrChange()}
                            disabled={!selectedEmpId || assigning}
                            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40 hover:bg-blue-700"
                          >
                            {assigning ? 'Saving…' : 'Assign'}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          All employees assigned to this school share access to view leads and log
                          or update follow-ups, visits, meetings, and applications.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Assignment History */}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Assignment History
                </h4>
                {schoolDetails.allocations.length === 0 ? (
                  <div className="text-xs text-slate-400">No assignment history yet.</div>
                ) : (
                  <ul className="space-y-2">
                    {schoolDetails.allocations.map((a) => (
                      <li key={a._id} className="rounded-md border border-slate-100 p-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-slate-800">
                            {a.employeeId?.name ?? 'Employee unavailable'}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              a.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {a.isActive
                              ? 'Active'
                              : a.transferredToEmployeeId
                                ? 'Transferred'
                                : 'Removed'}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-500">
                          Assigned {new Date(a.allocatedDate).toLocaleDateString()}
                          {a.deallocatedDate &&
                            ` · Ended ${new Date(a.deallocatedDate).toLocaleDateString()}`}
                        </div>
                        {a.transferredToEmployeeId && (
                          <div className="mt-0.5 text-slate-500">
                            Transferred to: {a.transferredToEmployeeId.name}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
