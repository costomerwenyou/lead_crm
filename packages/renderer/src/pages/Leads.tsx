import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';

// ── Types ─────────────────────────────────────────────────────────────────────

interface School {
  _id: string;
  name: string;
  code: string;
}

interface Lead {
  _id: string;
  schoolId: School | string;
  name: string;
  phone?: string;
  phone2?: string;
  email?: string;
  designation?: string;
  address?: string;
  enquiryDate?: string;
  referralName?: string;
  classSection?: string;
  isActive: boolean;
}

type CallOutcome = 'NOT_RECEIVED' | 'NOT_INTERESTED' | 'INTERESTED';

interface CallRecord {
  _id: string;
  callNumber: number;
  calledAt: string;
  outcome: CallOutcome;
  reason?: string;
  note?: string;
  employeeId: { _id: string; name: string; email: string } | null;
}

interface LeadsProps {
  token: string;
  role: string;
  onNavigate?: (page: any) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const canManage = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';

const badge = (active: boolean) => (
  <span
    className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${
      active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
    }`}
  >
    {active ? 'Active' : 'Inactive'}
  </span>
);

const outcomeBadge = (outcome: CallOutcome) => {
  const map: Record<CallOutcome, string> = {
    INTERESTED: 'bg-green-100 text-green-800',
    NOT_INTERESTED: 'bg-red-100 text-red-800',
    NOT_RECEIVED: 'bg-slate-100 text-slate-600',
  };
  const labels: Record<CallOutcome, string> = {
    INTERESTED: 'Interested',
    NOT_INTERESTED: 'Not Interested',
    NOT_RECEIVED: 'Not Received',
  };
  return (
    <span
      className={`inline-flex rounded-full px-2 text-xs font-semibold leading-5 ${map[outcome]}`}
    >
      {labels[outcome]}
    </span>
  );
};

const schoolName = (s: Lead['schoolId']) =>
  typeof s === 'object' && s !== null ? (s as School).name : String(s);

// ── Component ─────────────────────────────────────────────────────────────────

export default function Leads({ token, role, onNavigate }: LeadsProps): React.JSX.Element {
  const isManager = canManage(role);

  // Lead list state
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const limit = 50;
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({
    schoolId: '',
    name: '',
    phone: '',
    email: '',
    designation: '',
  });
  const [formError, setFormError] = useState('');

  // Call panel state
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [callsLoading, setCallsLoading] = useState(false);
  const [showCallForm, setShowCallForm] = useState(false);
  const [callOutcome, setCallOutcome] = useState<CallOutcome>('NOT_RECEIVED');
  const [callReason, setCallReason] = useState('');
  const [callNote, setCallNote] = useState('');
  const [callFollowUpDate, setCallFollowUpDate] = useState('');
  const [callFollowUpNote, setCallFollowUpNote] = useState('');
  const [callError, setCallError] = useState('');

  // Fetch leads
  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        skip: String(skip),
        limit: String(limit),
        ...(search ? { search } : {}),
      });
      const data: any = await apiFetch(`/leads?${params}`, token);
      setLeads(data.data ?? []);
      setTotal(data.total ?? 0);
    } catch (e: any) {
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, [token, skip, search]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  // Fetch call history for a lead
  const openCallPanel = async (lead: Lead) => {
    setSelectedLead(lead);
    setShowCallForm(false);
    setCallError('');
    setCallsLoading(true);
    try {
      const data: any = await apiFetch(`/leads/${lead._id}/calls`, token);
      setCalls(Array.isArray(data) ? data : []);
    } catch {
      setCalls([]);
    } finally {
      setCallsLoading(false);
    }
  };

  // Form open/reset helpers
  const openCreate = () => {
    setEditId(null);
    setForm({ schoolId: '', name: '', phone: '', email: '', designation: '' });
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (lead: Lead) => {
    setEditId(lead._id);
    setForm({
      schoolId: typeof lead.schoolId === 'object' ? (lead.schoolId as School)._id : '',
      name: lead.name,
      phone: lead.phone ?? '',
      email: lead.email ?? '',
      designation: lead.designation ?? '',
    });
    setFormError('');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    try {
      const body = {
        name: form.name,
        phone: form.phone || undefined,
        email: form.email || undefined,
        designation: form.designation || undefined,
        ...(editId ? {} : { schoolId: form.schoolId }),
      };
      if (editId) {
        await apiFetch(`/leads/${editId}`, token, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        await apiFetch('/leads', token, { method: 'POST', body: JSON.stringify(body) });
      }
      setShowForm(false);
      fetchLeads();
    } catch (e: any) {
      setFormError(e.message);
    }
  };

  const toggleActive = async (lead: Lead) => {
    if (!confirm(`${lead.isActive ? 'Deactivate' : 'Activate'} "${lead.name}"?`)) return;
    try {
      await apiFetch(`/leads/${lead._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !lead.isActive }),
      });
      fetchLeads();
      if (selectedLead?._id === lead._id) setSelectedLead({ ...lead, isActive: !lead.isActive });
    } catch (e: any) {
      alert(e.message);
    }
  };

  // Record a call
  const handleRecordCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    setCallError('');
    try {
      const body: any = { outcome: callOutcome };
      if (callOutcome === 'NOT_INTERESTED') {
        if (!callReason.trim() || !callNote.trim()) {
          setCallError('Reason and Note are required when outcome is Not Interested.');
          return;
        }
        body.reason = callReason.trim();
        body.note = callNote.trim();
      } else if (callOutcome === 'INTERESTED') {
        if (!callFollowUpDate) {
          setCallError('Follow-up date & time is mandatory when outcome is Interested.');
          return;
        }
        body.followUpDate = new Date(callFollowUpDate).toISOString();
        if (callFollowUpNote) body.followUpNote = callFollowUpNote.trim();
      } else {
        if (callReason) body.reason = callReason;
        if (callNote) body.note = callNote;
      }

      await apiFetch(`/leads/${selectedLead._id}/calls`, token, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setShowCallForm(false);
      setCallOutcome('NOT_RECEIVED');
      setCallReason('');
      setCallNote('');
      setCallFollowUpDate('');
      setCallFollowUpNote('');
      // Refresh call history
      const data: any = await apiFetch(`/leads/${selectedLead._id}/calls`, token);
      setCalls(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setCallError(e.message);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full gap-4 overflow-hidden">
      {/* Main panel */}
      <div className="flex flex-1 flex-col gap-4 overflow-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-slate-800">Leads / Contacts</h2>
          {isManager && (
            <div className="flex gap-2">
              {onNavigate && (
                <button
                  onClick={() => onNavigate('bulk-import')}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Bulk Import (Excel/CSV)
                </button>
              )}
              <button
                onClick={openCreate}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700"
              >
                + Add Contact
              </button>
            </div>
          )}
        </div>

        {/* Search */}
        <input
          type="text"
          placeholder="Search name, phone, email, designation…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setSkip(0);
          }}
          className="w-full max-w-md rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />

        {/* Form */}
        {showForm && isManager && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 font-medium text-slate-800">
              {editId ? 'Edit Contact' : 'New Contact'}
            </h3>
            {formError && <p className="mb-2 text-sm text-red-600">{formError}</p>}
            <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
              {!editId && (
                <div className="col-span-2">
                  <label className="mb-1 block text-xs text-slate-500">School ID</label>
                  <input
                    required
                    value={form.schoolId}
                    onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                    placeholder="MongoDB ObjectId of school"
                    className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </div>
              )}
              {[
                { key: 'name', label: 'Name *', required: true },
                { key: 'phone', label: 'Phone', required: false },
                { key: 'email', label: 'Email', required: false },
                { key: 'designation', label: 'Designation', required: false },
              ].map(({ key, label, required }) => (
                <div key={key}>
                  <label className="mb-1 block text-xs text-slate-500">{label}</label>
                  <input
                    required={required}
                    value={(form as any)[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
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
                  onClick={() => setShowForm(false)}
                  className="rounded-md border px-4 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="py-8 text-center text-slate-500">Loading…</div>
        ) : (
          <div className="overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {['School', 'Name', 'Phone', 'Email', 'Designation', 'Status', 'Actions'].map(
                    (h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {leads.map((lead) => (
                  <tr key={lead._id} className={selectedLead?._id === lead._id ? 'bg-blue-50' : ''}>
                    <td className="px-4 py-3 text-sm text-slate-500">
                      {schoolName(lead.schoolId)}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900">{lead.name}</td>
                    <td className="px-4 py-3 text-sm text-slate-500">
                      <div>{lead.phone ?? '—'}</div>
                      {lead.phone2 && (
                        <div className="text-xs text-slate-400">Alt: {lead.phone2}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500">{lead.email ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-500">{lead.designation ?? '—'}</td>
                    <td className="px-4 py-3">{badge(lead.isActive)}</td>
                    <td className="space-x-3 px-4 py-3 text-sm font-medium">
                      <button
                        onClick={() => openCallPanel(lead)}
                        className="text-blue-600 hover:text-blue-900"
                      >
                        Calls
                      </button>
                      {isManager && (
                        <button
                          onClick={() => openEdit(lead)}
                          className="text-slate-600 hover:text-slate-900"
                        >
                          Edit
                        </button>
                      )}
                      {isManager && (
                        <button
                          onClick={() => toggleActive(lead)}
                          className={
                            lead.isActive
                              ? 'text-red-600 hover:text-red-900'
                              : 'text-green-600 hover:text-green-900'
                          }
                        >
                          {lead.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {leads.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      No contacts found.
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

      {/* Call panel */}
      {selectedLead && (
        <div className="w-80 shrink-0 space-y-3 overflow-auto rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-800">{selectedLead.name}</h3>
              <p className="text-xs text-slate-500">{schoolName(selectedLead.schoolId)}</p>
              {selectedLead.classSection && (
                <p className="text-xs font-medium text-blue-600">
                  Class: {selectedLead.classSection}
                </p>
              )}
              <div className="mt-1 text-xs text-slate-600">
                <div>Primary: {selectedLead.phone ?? '—'}</div>
                {selectedLead.phone2 && <div>Alt: {selectedLead.phone2}</div>}
                {selectedLead.address && (
                  <div className="truncate text-slate-400" title={selectedLead.address}>
                    📍 {selectedLead.address}
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setSelectedLead(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          </div>
          <p className="text-xs">{badge(selectedLead.isActive)}</p>

          {/* Record call button */}
          {!showCallForm && (
            <button
              onClick={() => setShowCallForm(true)}
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700"
            >
              + Record Call
            </button>
          )}

          {/* Call form */}
          {showCallForm && (
            <form
              onSubmit={handleRecordCall}
              className="space-y-2 rounded-md border border-slate-200 p-3"
            >
              <h4 className="text-sm font-medium text-slate-700">New Call</h4>
              {callError && <p className="text-xs text-red-600">{callError}</p>}
              <div>
                <label className="mb-1 block text-xs text-slate-500">Outcome</label>
                <select
                  value={callOutcome}
                  onChange={(e) => setCallOutcome(e.target.value as CallOutcome)}
                  className="w-full rounded border border-slate-300 p-1.5 text-sm"
                >
                  <option value="NOT_RECEIVED">Not Received</option>
                  <option value="NOT_INTERESTED">Not Interested</option>
                  <option value="INTERESTED">Interested</option>
                </select>
              </div>
              {callOutcome === 'NOT_INTERESTED' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">Reason</label>
                    <input
                      value={callReason}
                      onChange={(e) => setCallReason(e.target.value)}
                      placeholder="e.g. Budget constraints"
                      className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">Note</label>
                    <textarea
                      value={callNote}
                      onChange={(e) => setCallNote(e.target.value)}
                      rows={2}
                      className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </div>
                </>
              )}
              {callOutcome === 'INTERESTED' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-emerald-800">
                      Follow-up Date & Time * (Mandatory)
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={callFollowUpDate}
                      onChange={(e) => setCallFollowUpDate(e.target.value)}
                      className="w-full rounded border border-emerald-300 bg-white px-2 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">
                      Follow-up Note (Optional)
                    </label>
                    <textarea
                      value={callFollowUpNote}
                      onChange={(e) => setCallFollowUpNote(e.target.value)}
                      placeholder="e.g. Schedule visit, discussion agenda..."
                      rows={2}
                      className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </div>
                </>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-md bg-green-600 py-1.5 text-sm text-white hover:bg-green-700"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowCallForm(false)}
                  className="rounded-md border px-3 py-1.5 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Call history */}
          <h4 className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Call History
          </h4>
          {callsLoading ? (
            <div className="text-sm text-slate-400">Loading…</div>
          ) : calls.length === 0 ? (
            <div className="text-sm text-slate-400">No calls recorded.</div>
          ) : (
            <ul className="space-y-2">
              {calls.map((c) => (
                <li key={c._id} className="rounded-md border border-slate-100 p-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-700">Call #{c.callNumber}</span>
                    {outcomeBadge(c.outcome)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {new Date(c.calledAt).toLocaleString()}
                    {c.employeeId && ` · ${c.employeeId.name}`}
                  </div>
                  {c.reason && (
                    <div className="mt-1 text-xs text-slate-600">Reason: {c.reason}</div>
                  )}
                  {c.note && <div className="mt-0.5 text-xs text-slate-500">Note: {c.note}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
