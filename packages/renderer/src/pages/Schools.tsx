import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';

interface School {
  _id: string;
  name: string;
  code: string;
  city?: string;
  state?: string;
  contactPerson?: string;
  contactPhone?: string;
  isActive: boolean;
}

interface Allocation {
  _id: string;
  allocatedDate: string;
  isActive: boolean;
  employeeId: { _id: string; name: string; email: string; role: string; isActive: boolean } | null;
}

interface Employee {
  _id: string;
  name: string;
  email: string;
  isActive: boolean;
}

interface SchoolsProps {
  token: string;
  role: string;
}

const EMPTY_FORM = {
  name: '',
  code: '',
  city: '',
  state: '',
  address: '',
  pincode: '',
  contactPerson: '',
  contactPhone: '',
  contactEmail: '',
  website: '',
};

export default function Schools({ token, role }: SchoolsProps): React.JSX.Element {
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const { toast, confirmDialog } = useFeedback();

  const [schools, setSchools] = useState<School[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [skip, setSkip] = useState(0);
  const limit = 20;

  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ ...EMPTY_FORM });
  const [editId, setEditId] = useState<string | null>(null);

  // Allocation panel
  const [selectedSchool, setSelectedSchool] = useState<School | null>(null);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [allEmp, setAllEmp] = useState<Employee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [allocLoading, setAllocLoading] = useState(false);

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
      setSchools(data.data);
      setTotal(data.total);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, skip, search]);

  useEffect(() => {
    fetchSchools();
  }, [fetchSchools]);

  const openAllocPanel = async (school: School) => {
    setSelectedSchool(school);
    setAllocLoading(true);
    try {
      const [allocs, emps] = await Promise.all([
        apiFetch(`/schools/${school._id}/employees`, token),
        canManage ? apiFetch('/employees', token) : Promise.resolve({ data: [] }),
      ]);
      setAllocations(allocs);
      setAllEmp((emps.data ?? []).filter((e: Employee) => e.isActive));
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to load allocations');
    } finally {
      setAllocLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editId) {
        await apiFetch(`/schools/${editId}`, token, {
          method: 'PATCH',
          body: JSON.stringify(formData),
        });
      } else {
        await apiFetch('/schools', token, { method: 'POST', body: JSON.stringify(formData) });
      }
      setShowForm(false);
      setEditId(null);
      setFormData({ ...EMPTY_FORM });
      toast.success(editId ? 'School updated.' : 'School created.');
      fetchSchools();
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to save school');
    }
  };

  const openEdit = (s: School) => {
    setFormData({
      name: s.name,
      code: s.code,
      city: s.city ?? '',
      state: s.state ?? '',
      address: '',
      pincode: '',
      contactPerson: s.contactPerson ?? '',
      contactPhone: s.contactPhone ?? '',
      contactEmail: '',
      website: '',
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
      fetchSchools();
      if (selectedSchool?._id === s._id) setSelectedSchool({ ...s, isActive: !s.isActive });
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to update school');
    }
  };

  const handleAllocate = async () => {
    if (!selectedEmpId || !selectedSchool) return;
    try {
      await apiFetch(`/schools/${selectedSchool._id}/employees/${selectedEmpId}`, token, {
        method: 'POST',
      });
      setSelectedEmpId('');
      toast.success('Counsellor allocated to school.');
      openAllocPanel(selectedSchool);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to allocate');
    }
  };

  const handleRemoveAlloc = async (empId: string) => {
    if (!selectedSchool) return;
    const ok = await confirmDialog({
      title: 'Remove Allocation',
      message: 'Remove this counsellor allocation from the school?',
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/schools/${selectedSchool._id}/employees/${empId}`, token, {
        method: 'DELETE',
      });
      toast.info('Allocation removed.');
      openAllocPanel(selectedSchool);
    } catch (e: any) {
      toast.error(e.message ?? 'Failed to remove allocation');
    }
  };

  const badge = (active: boolean) => (
    <span
      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      {/* ── Main table ── */}
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-slate-800">Schools</h2>
          {canManage && (
            <button
              onClick={() => {
                setShowForm(true);
                setEditId(null);
                setFormData({ ...EMPTY_FORM });
              }}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Add School
            </button>
          )}
        </div>

        <div className="flex gap-2">
          <input
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            placeholder="Search by name, code, city, contact…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSkip(0);
            }}
          />
        </div>

        {error && <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {showForm && canManage && (
          <div className="rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h3 className="mb-3 font-medium text-slate-700">
              {editId ? 'Edit School' : 'New School'}
            </h3>
            <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
              {[
                'name',
                'code',
                'address',
                'city',
                'state',
                'country',
                'pincode',
                'contactPerson',
                'contactPhone',
                'contactEmail',
                'website',
              ].map((f) => (
                <div key={f}>
                  <label className="block text-xs font-medium text-slate-600 capitalize">{f}</label>
                  <input
                    required={f === 'name' || (f === 'code' && !editId)}
                    disabled={f === 'code' && !!editId}
                    className="mt-0.5 w-full rounded border border-slate-300 p-1.5 text-sm disabled:bg-slate-100"
                    value={(formData as any)[f] ?? ''}
                    onChange={(e) => setFormData({ ...formData, [f]: e.target.value })}
                  />
                </div>
              ))}
              <div className="col-span-2 flex gap-2">
                <button
                  type="submit"
                  className="rounded-md bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700"
                >
                  {editId ? 'Save' : 'Create'}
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
                  {['Code', 'Name', 'City', 'Contact', 'Status', 'Actions'].map((h) => (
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
                {schools.map((s) => (
                  <tr key={s._id} className={selectedSchool?._id === s._id ? 'bg-blue-50' : ''}>
                    <td className="px-4 py-3 text-sm font-mono text-slate-700">{s.code}</td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">{s.name}</td>
                    <td className="px-4 py-3 text-sm text-slate-500">{s.city ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-500">{s.contactPerson ?? '—'}</td>
                    <td className="px-4 py-3">{badge(s.isActive)}</td>
                    <td className="px-4 py-3 text-sm font-medium space-x-3">
                      <button
                        onClick={() => openAllocPanel(s)}
                        className="text-blue-600 hover:text-blue-900"
                      >
                        Employees
                      </button>
                      {canManage && (
                        <button
                          onClick={() => openEdit(s)}
                          className="text-slate-600 hover:text-slate-900"
                        >
                          Edit
                        </button>
                      )}
                      {canManage && (
                        <button
                          onClick={() => toggleActive(s)}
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
                ))}
                {schools.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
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

      {/* ── Allocation panel ── */}
      {selectedSchool && (
        <div className="w-full shrink-0 space-y-3 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7rem)] lg:w-80 lg:overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">{selectedSchool.name}</h3>
            <button
              onClick={() => setSelectedSchool(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          </div>
          <p className="text-xs text-slate-500">{badge(selectedSchool.isActive)}</p>

          {canManage && selectedSchool.isActive && (
            <div className="flex gap-2">
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="flex-1 rounded border border-slate-300 p-1.5 text-sm"
              >
                <option value="">Select employee…</option>
                {allEmp.map((e) => (
                  <option key={e._id} value={e._id}>
                    {e.name}
                  </option>
                ))}
              </select>
              <button
                onClick={handleAllocate}
                disabled={!selectedEmpId}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white disabled:opacity-40 hover:bg-blue-700"
              >
                Add
              </button>
            </div>
          )}

          <h4 className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Assigned Employees
          </h4>
          {allocLoading ? (
            <div className="text-sm text-slate-400">Loading…</div>
          ) : allocations.length === 0 ? (
            <div className="text-sm text-slate-400">No employees assigned.</div>
          ) : (
            <ul className="space-y-2">
              {allocations.map((a) => {
                const emp = a.employeeId;
                return (
                  <li key={a._id} className="rounded-md border border-slate-100 p-2 text-sm">
                    {emp ? (
                      <>
                        <div className="font-medium text-slate-800">{emp.name}</div>
                        <div className="text-xs text-slate-500">
                          {emp.email} · {emp.role}
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-xs text-slate-400">
                            Allocated {new Date(a.allocatedDate).toLocaleDateString()} ·{' '}
                            {a.isActive ? 'Active' : 'Removed'}
                            {!emp.isActive && ' · Employee inactive'}
                          </span>
                          {canManage && a.isActive && (
                            <button
                              onClick={() => handleRemoveAlloc(emp._id)}
                              className="text-xs text-red-600 hover:text-red-900"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-slate-400">Employee record unavailable</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
