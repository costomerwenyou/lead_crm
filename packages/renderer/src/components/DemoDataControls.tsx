import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { useFeedback } from './FeedbackProvider';

interface Employee {
  _id: string;
  name: string;
  role: string;
  isActive: boolean;
}

export default function DemoDataControls({ token }: { token: string }): React.JSX.Element {
  const { confirmDialog } = useFeedback();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch('/employees?limit=200', token)
      .then((result: any) => {
        const activeEmployees = (result.data ?? []).filter(
          (employee: Employee) => employee.role === 'EMPLOYEE' && employee.isActive,
        );
        setEmployees(activeEmployees);
        setEmployeeId(activeEmployees[0]?._id ?? '');
      })
      .catch(() => setEmployees([]));
  }, [token]);

  const seed = async () => {
    if (!employeeId) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await apiFetch('/demo-data', token, {
        method: 'POST',
        body: JSON.stringify({ employeeId }),
      });
      setMessage(`${result.schools} demo schools and ${result.leads} demo leads are ready.`);
    } catch (error: any) {
      setMessage(error.message ?? 'Could not create demo data.');
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    const ok = await confirmDialog({
      title: 'Clear Demo Data',
      message: 'Clear only the generated demo records? They will be deactivated for audit history.',
      confirmLabel: 'Clear Demo Data',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await apiFetch('/demo-data', token, { method: 'DELETE' });
      setMessage(
        `Demo data cleared: ${result.leadsDeactivated} leads and ${result.schoolsDeactivated} schools deactivated.`,
      );
    } catch (error: any) {
      setMessage(error.message ?? 'Could not clear demo data.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-dashed border-blue-300 bg-blue-50 p-5">
      <h3 className="text-sm font-semibold text-blue-950">Demo data</h3>
      <p className="mt-1 text-sm text-blue-800">
        Create three schools and twelve sample leads, allocated to one employee for a walkthrough.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select
          className="rounded-md border border-blue-200 bg-white px-3 py-2 text-sm"
          value={employeeId}
          onChange={(event) => setEmployeeId(event.target.value)}
          disabled={busy || !employees.length}
        >
          <option value="">Select employee</option>
          {employees.map((employee) => (
            <option key={employee._id} value={employee._id}>
              {employee.name}
            </option>
          ))}
        </select>
        <button
          disabled={busy || !employeeId}
          onClick={() => void seed()}
          className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Create demo data
        </button>
        <button
          disabled={busy}
          onClick={() => void clear()}
          className="rounded-md border border-blue-300 bg-white px-3 py-2 text-sm font-medium text-blue-800 disabled:opacity-50"
        >
          Clear demo data
        </button>
      </div>
      {message && (
        <p role="status" className="mt-3 text-sm text-blue-900">
          {message}
        </p>
      )}
    </section>
  );
}
