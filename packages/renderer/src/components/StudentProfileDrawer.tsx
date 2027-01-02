import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';
import { DirectCallButton, toTelHref } from './DirectCallButton';
import { useFeedback } from './FeedbackProvider';
import type { Page } from '../App';

type CallOutcome = 'NOT_RECEIVED' | 'NOT_INTERESTED' | 'INTERESTED';

interface StudentProfileDrawerProps {
  leadId: string | null;
  token: string;
  role?: string;
  onClose: () => void;
  onNavigate?: (page: Page) => void;
  onUpdated?: () => void;
}

const formatINR = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);

export default function StudentProfileDrawer({
  leadId,
  token,
  role,
  onClose,
  onNavigate,
  onUpdated,
}: StudentProfileDrawerProps): React.JSX.Element | null {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const { toast, confirmDialog } = useFeedback();

  const [loading, setLoading] = useState(false);
  const [lead, setLead] = useState<any>(null);
  const [calls, setCalls] = useState<any[]>([]);
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [homeVisits, setHomeVisits] = useState<any[]>([]);
  const [collegeVisits, setCollegeVisits] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [tab, setTab] = useState<'timeline' | 'calls' | 'follow-ups' | 'applications'>('timeline');
  const [copiedPhone, setCopiedPhone] = useState('');

  // Inline Edit Lead form
  const [editing, setEditing] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    phone2: '',
    email: '',
    classSection: '',
    designation: '',
    address: '',
    referralName: '',
  });

  // Inline Call form
  const [showCallForm, setShowCallForm] = useState(false);
  const [callOutcome, setCallOutcome] = useState<CallOutcome>('NOT_RECEIVED');
  const [callReason, setCallReason] = useState('');
  const [callNote, setCallNote] = useState('');
  const [callFollowUpDate, setCallFollowUpDate] = useState('');
  const [callFollowUpNote, setCallFollowUpNote] = useState('');
  const [callError, setCallError] = useState('');

  const loadAll = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const [leadRes, callsRes, fuRes, meetRes, hvRes, cvRes, appRes] = await Promise.all([
        apiFetch(`/leads/${leadId}`, token),
        apiFetch(`/leads/${leadId}/calls`, token).catch(() => []),
        apiFetch(`/follow-ups?leadId=${leadId}&limit=50`, token).catch(() => ({ data: [] })),
        apiFetch(`/meetings?leadId=${leadId}&limit=50`, token).catch(() => ({ data: [] })),
        apiFetch(`/home-visits?leadId=${leadId}&limit=50`, token).catch(() => ({ data: [] })),
        apiFetch(`/college-visits?leadId=${leadId}&limit=50`, token).catch(() => ({ data: [] })),
        apiFetch(`/applications/by-lead/${leadId}`, token).catch(() => []),
      ]);
      setLead(leadRes);
      setCalls(
        Array.isArray(callsRes)
          ? [...callsRes].sort((a, b) => (b.callNumber ?? 0) - (a.callNumber ?? 0))
          : [],
      );
      setFollowUps(fuRes?.data ?? []);
      setMeetings(meetRes?.data ?? []);
      setHomeVisits(hvRes?.data ?? []);
      setCollegeVisits(cvRes?.data ?? []);
      setApplications(Array.isArray(appRes) ? appRes : []);
    } catch {
      setLead(null);
    } finally {
      setLoading(false);
    }
  }, [leadId, token]);

  useEffect(() => {
    if (leadId) {
      setTab('timeline');
      setShowCallForm(false);
      setEditing(false);
      setEditError('');
      void loadAll();
    }
  }, [leadId, loadAll]);

  useEffect(() => {
    if (!leadId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leadId, onClose]);

  const timeline = useMemo(() => {
    const events: Array<{
      id: string;
      type: string;
      badgeClass: string;
      title: string;
      subtitle: string;
      date: string;
    }> = [];

    for (const c of calls) {
      events.push({
        id: `call-${c._id}`,
        type: 'Call',
        badgeClass:
          c.outcome === 'INTERESTED'
            ? 'bg-emerald-100 text-emerald-800'
            : c.outcome === 'NOT_INTERESTED'
              ? 'bg-red-100 text-red-800'
              : 'bg-slate-100 text-slate-700',
        title: `Call #${c.callNumber} · ${String(c.outcome).replace('_', ' ')}`,
        subtitle: [c.employeeId?.name, c.reason, c.note].filter(Boolean).join(' — '),
        date: c.calledAt,
      });
    }
    for (const f of followUps) {
      events.push({
        id: `fu-${f._id}`,
        type: 'Follow-up',
        badgeClass:
          f.status === 'COMPLETED'
            ? 'bg-emerald-100 text-emerald-800'
            : f.status === 'CANCELLED'
              ? 'bg-slate-100 text-slate-600'
              : 'bg-amber-100 text-amber-800',
        title: `Follow-up (${f.status})`,
        subtitle: f.note || 'Scheduled follow-up reminder',
        date: f.scheduledAt,
      });
    }
    for (const m of meetings) {
      events.push({
        id: `meet-${m._id}`,
        type: 'Meeting',
        badgeClass: 'bg-indigo-100 text-indigo-800',
        title: `${m.meetingType} Meeting (${m.status})`,
        subtitle: [m.location, m.purpose].filter(Boolean).join(' · '),
        date: m.scheduledAt,
      });
    }
    for (const h of homeVisits) {
      events.push({
        id: `hv-${h._id}`,
        type: 'Home Visit',
        badgeClass: 'bg-cyan-100 text-cyan-800',
        title: `Home Visit (${h.status})`,
        subtitle: [h.address, h.purpose].filter(Boolean).join(' · '),
        date: h.scheduledAt,
      });
    }
    for (const cv of collegeVisits) {
      events.push({
        id: `cv-${cv._id}`,
        type: 'School Visit',
        badgeClass: 'bg-blue-100 text-blue-800',
        title: `${cv.collegeName} (${cv.status})`,
        subtitle: cv.purpose || cv.collegeAddress,
        date: cv.scheduledAt,
      });
    }
    for (const a of applications) {
      events.push({
        id: `app-${a._id}`,
        type: 'Application',
        badgeClass: 'bg-purple-100 text-purple-800',
        title: `${a.applicationRef} · ${a.course} (${a.status})`,
        subtitle: a.institution ? `Institution: ${a.institution}` : 'Admission application',
        date: a.createdAt,
      });
    }

    return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [calls, followUps, meetings, homeVisits, collegeVisits, applications]);

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedPhone(val);
    setTimeout(() => setCopiedPhone(''), 1500);
  };

  const handleRecordCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadId) return;
    setCallError('');
    try {
      const body: any = { outcome: callOutcome };
      if (callOutcome === 'NOT_INTERESTED') {
        if (!callReason.trim()) {
          setCallError('Reason is required when outcome is Not Interested.');
          return;
        }
        body.reason = callReason.trim();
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

      await apiFetch(`/leads/${leadId}/calls`, token, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setShowCallForm(false);
      setCallOutcome('NOT_RECEIVED');
      setCallReason('');
      setCallNote('');
      setCallFollowUpDate('');
      setCallFollowUpNote('');
      await loadAll();
      onUpdated?.();
      window.dispatchEvent(new CustomEvent('lead:updated'));
    } catch (err: any) {
      setCallError(err.message ?? 'Failed to log call');
    }
  };

  const handleCompleteFollowUp = async (id: string) => {
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      await loadAll();
      onUpdated?.();
    } catch {
      // ignore
    }
  };

  const openEdit = () => {
    if (!lead) return;
    setEditForm({
      name: lead.name ?? '',
      phone: lead.phone ?? '',
      phone2: lead.phone2 ?? '',
      email: lead.email ?? '',
      classSection: lead.classSection ?? '',
      designation: lead.designation ?? '',
      address: lead.address ?? '',
      referralName: lead.referralName ?? '',
    });
    setEditError('');
    setEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead) return;
    setEditSaving(true);
    setEditError('');
    try {
      await apiFetch(`/leads/${lead._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editForm.name.trim(),
          phone: editForm.phone.trim() || undefined,
          phone2: editForm.phone2.trim() || undefined,
          email: editForm.email.trim() || undefined,
          classSection: editForm.classSection.trim() || undefined,
          designation: editForm.designation.trim() || undefined,
          address: editForm.address.trim() || undefined,
          referralName: editForm.referralName.trim() || undefined,
        }),
      });
      setEditing(false);
      toast.success('Contact details updated.');
      await loadAll();
      onUpdated?.();
      window.dispatchEvent(new CustomEvent('lead:updated'));
    } catch (err: any) {
      setEditError(err.message ?? 'Failed to update contact');
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!lead) return;
    const nextActive = !lead.isActive;
    const ok = await confirmDialog({
      title: `${lead.isActive ? 'Deactivate' : 'Activate'} Lead`,
      message: `${lead.isActive ? 'Deactivate' : 'Activate'} "${lead.name}"?`,
      confirmLabel: lead.isActive ? 'Deactivate' : 'Activate',
      tone: lead.isActive ? 'danger' : 'primary',
    });
    if (!ok) return;
    try {
      await apiFetch(`/leads/${lead._id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      toast.success(`Lead ${nextActive ? 'activated' : 'deactivated'}.`);
      await loadAll();
      onUpdated?.();
      window.dispatchEvent(new CustomEvent('lead:updated'));
    } catch (err: any) {
      toast.error(err.message ?? 'Failed to update lead status');
    }
  };

  if (!leadId) return null;

  const schoolLabel =
    typeof lead?.schoolId === 'object' && lead?.schoolId ? lead.schoolId.name : '—';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-bold text-slate-900">
                {loading ? 'Loading profile…' : lead?.name ?? 'Student Enquiry'}
              </h2>
              {lead && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${lead.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}
                >
                  {lead.isActive ? 'Active' : 'Inactive'}
                </span>
              )}
            </div>
            {lead && (
              <p className="mt-0.5 text-xs text-slate-500">
                {schoolLabel}
                {lead.classSection ? ` · Class ${lead.classSection}` : ''}
                {lead.designation ? ` · ${lead.designation}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading student enquiry profile…</div>
          ) : !lead ? (
            <div className="py-12 text-center text-sm text-red-500">Could not load student profile.</div>
          ) : (
            <>
              {/* Contact & Metadata Grid */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Primary Phone
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    {lead.phone ? (
                      <>
                        <a
                          href={toTelHref(lead.phone) ?? `tel:${lead.phone}`}
                          className="text-sm font-semibold text-blue-700 hover:underline"
                        >
                          {lead.phone}
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(lead.phone)}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                        >
                          {copiedPhone === lead.phone ? 'Copied' : 'Copy'}
                        </button>
                      </>
                    ) : (
                      <span className="text-sm text-slate-400">—</span>
                    )}
                  </div>
                  {lead.phone2 && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Alt:{' '}
                      {toTelHref(lead.phone2) ? (
                        <a href={toTelHref(lead.phone2)!} className="font-medium text-blue-700 hover:underline">
                          {lead.phone2}
                        </a>
                      ) : (
                        lead.phone2
                      )}
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Email
                  </p>
                  <p className="mt-1 truncate text-sm text-slate-800">{lead.email || '—'}</p>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Address
                  </p>
                  <p className="mt-1 text-sm text-slate-700">{lead.address || '—'}</p>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Enquiry Date &amp; Referral
                  </p>
                  <p className="mt-1 text-sm text-slate-700">
                    {lead.enquiryDate ? new Date(lead.enquiryDate).toLocaleDateString() : '—'}
                    {lead.referralName ? ` · Ref: ${lead.referralName}` : ''}
                  </p>
                </div>

                {(lead.fatherName || lead.district || lead.remarks) && (
                  <>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Father Name
                      </p>
                      <p className="mt-1 text-sm text-slate-700">{lead.fatherName || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        District &amp; Remarks
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {[lead.district, lead.remarks].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Quick Stats */}
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  ['Calls', calls.length],
                  ['Follow-ups', followUps.length],
                  ['Meetings & Visits', meetings.length + homeVisits.length + collegeVisits.length],
                  ['Applications', applications.length],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <p className="text-[11px] text-slate-500">{label}</p>
                    <p className="mt-0.5 text-lg font-bold text-slate-900">{val}</p>
                  </div>
                ))}
              </div>

              {lead.readOnly && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
                  Read-only: This school was transferred to another employee. You can view the
                  records you made, but cannot make any changes.
                </div>
              )}

              {/* Quick Actions */}
              <div className="flex flex-wrap gap-2">
                <DirectCallButton phone={lead.phone} label="Call Now" size="sm" />
                {!lead.readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('calls');
                      setShowCallForm(true);
                    }}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    + Log Call
                  </button>
                )}
                {onNavigate && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('pipeline');
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Admission Pipeline
                    </button>
                    {/* Fee Tracking quick action commented out for future update
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('fees');
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Fees &amp; Admissions
                    </button>
                    */}
                  </>
                )}
                {isManager && (
                  <>
                    <button
                      type="button"
                      onClick={() => (editing ? setEditing(false) : openEdit())}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {editing ? 'Close Edit' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive()}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${lead.isActive
                        ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                    >
                      {lead.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </>
                )}
              </div>

              {/* Inline Edit Lead Form */}
              {editing && isManager && (
                <form
                  onSubmit={handleSaveEdit}
                  className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Edit Student Details
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                  {editError && <p className="text-xs text-red-600">{editError}</p>}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Name *</label>
                      <input
                        required
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Primary Phone</label>
                      <input
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Alt Phone</label>
                      <input
                        value={editForm.phone2}
                        onChange={(e) => setEditForm({ ...editForm, phone2: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Class &amp; Section</label>
                      <input
                        value={editForm.classSection}
                        onChange={(e) => setEditForm({ ...editForm, classSection: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Designation / Type</label>
                      <input
                        value={editForm.designation}
                        onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Referral Name</label>
                      <input
                        value={editForm.referralName}
                        onChange={(e) => setEditForm({ ...editForm, referralName: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
                      <input
                        value={editForm.address}
                        onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={editSaving}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {editSaving ? 'Saving…' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Tabs */}
              <div className="flex gap-1 border-b border-slate-200">
                {(
                  [
                    ['timeline', `Timeline (${timeline.length})`],
                    ['calls', `Calls (${calls.length})`],
                    ['follow-ups', `Follow-ups (${followUps.length})`],
                    ['applications', `Applications (${applications.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${tab === key
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              {tab === 'timeline' && (
                <div className="space-y-2.5">
                  {timeline.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-400">
                      No interactions logged for this student yet.
                    </p>
                  ) : (
                    timeline.map((ev) => (
                      <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ev.badgeClass}`}>
                              {ev.type}
                            </span>
                            <span className="text-sm font-semibold text-slate-900">{ev.title}</span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {new Date(ev.date).toLocaleString()}
                          </span>
                        </div>
                        {ev.subtitle && <p className="mt-1 text-xs text-slate-600">{ev.subtitle}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'calls' && (
                <div className="space-y-3">
                  {showCallForm && (
                    <form
                      onSubmit={handleRecordCall}
                      className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5"
                    >
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                        Record New Call
                      </h4>
                      {callError && <p className="text-xs text-red-600">{callError}</p>}
                      <select
                        value={callOutcome}
                        onChange={(e) => setCallOutcome(e.target.value as CallOutcome)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      >
                        <option value="NOT_RECEIVED">Not Received</option>
                        <option value="NOT_INTERESTED">Not Interested</option>
                        <option value="INTERESTED">Interested</option>
                      </select>

                      {callOutcome === 'NOT_INTERESTED' && (
                        <input
                          value={callReason}
                          onChange={(e) => setCallReason(e.target.value)}
                          placeholder="Reason *"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      )}

                      {callOutcome === 'INTERESTED' && (
                        <>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-emerald-800">
                              Follow-up Date &amp; Time *
                            </label>
                            <input
                              type="datetime-local"
                              required
                              value={callFollowUpDate}
                              onChange={(e) => setCallFollowUpDate(e.target.value)}
                              className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-sm"
                            />
                          </div>
                          <textarea
                            value={callFollowUpNote}
                            onChange={(e) => setCallFollowUpNote(e.target.value)}
                            placeholder="Follow-up note (optional)"
                            rows={2}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        </>
                      )}

                      {callOutcome === 'NOT_RECEIVED' && (
                        <input
                          value={callNote}
                          onChange={(e) => setCallNote(e.target.value)}
                          placeholder="Call note (optional)"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                      )}

                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Save Call
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCallForm(false)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {calls.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-400">No calls logged.</p>
                  ) : (
                    calls.map((c) => (
                      <div key={c._id} className="rounded-xl border border-slate-200 p-3 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            Call #{c.callNumber} · {String(c.outcome).replace('_', ' ')}
                          </span>
                          <span className="text-xs text-slate-400">
                            {new Date(c.calledAt).toLocaleString()}
                          </span>
                        </div>
                        {c.employeeId?.name && (
                          <p className="mt-0.5 text-xs text-slate-500">By {c.employeeId.name}</p>
                        )}
                        {c.reason && <p className="mt-1 text-xs text-slate-700">Reason: {c.reason}</p>}
                        {c.note && <p className="mt-0.5 text-xs text-slate-600">Note: {c.note}</p>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'follow-ups' && (
                <div className="space-y-2.5">
                  {followUps.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-400">No follow-ups scheduled.</p>
                  ) : (
                    followUps.map((f) => (
                      <div
                        key={f._id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {new Date(f.scheduledAt).toLocaleString()} · {f.status}
                          </p>
                          {f.note && <p className="text-xs text-slate-600">{f.note}</p>}
                        </div>
                        {f.status === 'PENDING' && !lead.readOnly && !f.readOnly && (
                          <button
                            type="button"
                            onClick={() => void handleCompleteFollowUp(f._id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Done
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'applications' && (
                <div className="space-y-3">
                  {applications.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-400">
                      No applications created for this student yet.
                    </p>
                  ) : (
                    applications.map((a) => {
                      const totalFee = a.totalFee ?? 0;
                      const paid = a.paidAmount ?? 0;
                      const balance = Math.max(0, totalFee - paid);
                      return (
                        <div key={a._id} className="rounded-xl border border-slate-200 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-mono text-xs text-slate-500">{a.applicationRef}</p>
                              <p className="text-sm font-bold text-slate-900">{a.course}</p>
                              {a.institution && (
                                <p className="text-xs text-slate-500">{a.institution}</p>
                              )}
                            </div>
                            <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                              {a.status}
                            </span>
                          </div>

                          <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs">
                            <div>
                              <p className="text-slate-400">Total Fee</p>
                              <p className="font-semibold text-slate-800">{formatINR(totalFee)}</p>
                            </div>
                            <div>
                              <p className="text-slate-400">Paid</p>
                              <p className="font-semibold text-emerald-700">{formatINR(paid)}</p>
                            </div>
                            <div>
                              <p className="text-slate-400">Balance</p>
                              <p className="font-semibold text-amber-700">{formatINR(balance)}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
