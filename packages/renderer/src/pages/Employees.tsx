import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from '../components/FeedbackProvider';

interface Employee {
  _id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

interface SchoolAllocation {
  _id: string;
  allocatedDate: string;
  isActive: boolean;
  schoolId: { _id: string; name: string; code: string; city?: string; isActive: boolean } | null;
}

interface EmployeesProps {
  token: string;
  role: string;
}

export default function Employees({ token, role }: EmployeesProps): React.JSX.Element {
  const { toast } = useFeedback();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: '', email: '', password: '', role: 'EMPLOYEE' });

  // Employee schools side panel
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [empSchools, setEmpSchools] = useState<SchoolAllocation[]>([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);

  const fetchEmployees = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch('/employees', token);
      setEmployees(data.data);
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
      await apiFetch('/employees', token, { method: 'POST', body: JSON.stringify(formData) });
      setShowForm(false);
      setFormData({ name: '', email: '', password: '', role: 'EMPLOYEE' });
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

        {showForm && (
          <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <form
              onSubmit={handleCreate}
              className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 items-end"
            >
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
                <label className="block text-sm font-medium text-slate-700">Email</label>
                <input
                  required
                  type="email"
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Password</label>
                <input
                  required
                  type="password"
                  minLength={6}
                  className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                />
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
              <div className="md:col-span-2 lg:col-span-4">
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

        <div className="overflow-x-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  Email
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
              {employees.map((emp) => (
                <tr key={emp._id} className={selectedEmp?._id === emp._id ? 'bg-blue-50' : ''}>
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-slate-900">
                    {emp.name}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-500">
                    {emp.email}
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
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium space-x-3">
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
              {employees.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-4 text-center text-sm text-slate-500">
                    No employees found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee → Schools side panel */}
      {selectedEmp && (
        <div className="w-full shrink-0 space-y-3 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7rem)] lg:w-72 lg:overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">{selectedEmp.name}</h3>
            <button
              onClick={() => setSelectedEmp(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          </div>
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
      )}
    </div>
  );
}
