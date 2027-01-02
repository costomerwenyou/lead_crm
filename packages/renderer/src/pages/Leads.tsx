import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../api';
import type { Page } from '../App';
import { DirectCallButton, toTelHref } from '../components/DirectCallButton';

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
  readOnly?: boolean;
  latestOutcome?: CallOutcome | null;
  lastCalledAt?: string | null;
  callCount?: number;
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
  onNavigate?: (page: Page) => void;
  onOpenProfile?: (leadId: string) => void;
}

const canManage = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';

const badge = (active: boolean) => (
  <span
    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
      }`}
  >
    {active ? 'Active' : 'Inactive'}
  </span>
);

const outcomeBadge = (outcome: CallOutcome) => {
  const map: Record<CallOutcome, { pill: string; dot: string; symbol: string; label: string }> = {
    INTERESTED: {
      pill: 'bg-emerald-100/90 text-emerald-800',
      dot: 'bg-emerald-600 text-white',
      symbol: '✓',
      label: 'Interested',
    },
    NOT_INTERESTED: {
      pill: 'bg-red-100/90 text-red-800',
      dot: 'bg-red-600 text-white',
      symbol: '✕',
      label: 'Not Interested',
    },
    NOT_RECEIVED: {
      pill: 'bg-amber-100/90 text-amber-800',
      dot: 'bg-amber-500 text-white',
      symbol: '!',
      label: 'Not Received',
    },
  };
  const cfg = map[outcome];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${cfg.pill}`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none ${cfg.dot}`}
      >
        {cfg.symbol}
      </span>
      <span>{cfg.label}</span>
    </span>
  );
};

const leadOutcomeBadge = (outcome?: CallOutcome | null, callCount?: number) => {
  if (!outcome) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-slate-400" />
        <span>Not Called</span>
      </span>
    );
  }
  return (
    <div className="inline-flex items-center gap-1.5">
      {outcomeBadge(outcome)}
      {callCount && callCount > 1 ? (
        <span className="text-[11px] font-medium text-slate-400">({callCount})</span>
      ) : null}
    </div>
  );
};

const schoolName = (s: Lead['schoolId']) =>
  typeof s === 'object' && s !== null ? (s as School).name : String(s);

type SortKey = 'name' | 'school' | 'classSection' | 'enquiryDate' | 'outcome';
type OutcomeFilter = 'ALL' | CallOutcome | 'NOT_CALLED';

export default function Leads({
  token,
  role,
  onNavigate,
  onOpenProfile,
}: LeadsProps): React.JSX.Element {
  const isManager = canManage(role);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const limit = 50;
  const [search, setSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('ALL');
  const [classFilter, setClassFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('enquiryDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    schoolId: '',
    name: '',
    phone: '',
    email: '',
    designation: '',
  });
  const [formError, setFormError] = useState('');

  // Quick call panel state
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [callsLoading, setCallsLoading] = useState(false);
  const [showCallForm, setShowCallForm] = useState(false);
  const [callOutcome, setCallOutcome] = useState<CallOutcome>('NOT_RECEIVED');
  const [callReason, setCallReason] = useState('');
  const [callFollowUpDate, setCallFollowUpDate] = useState('');
  const [callFollowUpNote, setCallFollowUpNote] = useState('');
  const [callError, setCallError] = useState('');

  const fetchSchools = useCallback(async () => {
    try {
      const res: any = await apiFetch('/schools?limit=200', token);
      setSchools(res?.data ?? []);
    } catch {
      setSchools([]);
    }
  }, [token]);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        skip: String(skip),
        limit: String(limit),
      });
      if (search.trim()) params.set('search', search.trim());
      if (schoolFilter) params.set('schoolId', schoolFilter);
      const data: any = await apiFetch(`/leads?${params}`, token);
      setLeads(data.data ?? []);
      setTotal(data.total ?? 0);
    } catch {
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, [token, skip, search, schoolFilter]);

  useEffect(() => {
    void fetchSchools();
  }, [fetchSchools]);

  useEffect(() => {
    void fetchLeads();
  }, [fetchLeads]);

  useEffect(() => {
    const onLeadUpdated = () => void fetchLeads();
    window.addEventListener('lead:updated', onLeadUpdated);
    return () => window.removeEventListener('lead:updated', onLeadUpdated);
  }, [fetchLeads]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.classSection) set.add(l.classSection);
    });
    return Array.from(set).sort();
  }, [leads]);

  const filteredAndSorted = useMemo(() => {
    const filtered = leads.filter((l) => {
      if (outcomeFilter === 'NOT_CALLED' && l.latestOutcome) return false;
      if (
        outcomeFilter !== 'ALL' &&
        outcomeFilter !== 'NOT_CALLED' &&
        l.latestOutcome !== outcomeFilter
      ) {
        return false;
      }
      if (classFilter && (l.classSection ?? '') !== classFilter) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'name') return a.name.localeCompare(b.name) * dir;
      if (sortKey === 'school') return schoolName(a.schoolId).localeCompare(schoolName(b.schoolId)) * dir;
      if (sortKey === 'classSection')
        return (a.classSection ?? '').localeCompare(b.classSection ?? '') * dir;
      if (sortKey === 'outcome') {
        const oa = a.latestOutcome ?? 'ZZZ';
        const ob = b.latestOutcome ?? 'ZZZ';
        return oa.localeCompare(ob) * dir;
      }
      const da = a.enquiryDate ? new Date(a.enquiryDate).getTime() : 0;
      const db = b.enquiryDate ? new Date(b.enquiryDate).getTime() : 0;
      return (da - db) * dir;
    });
  }, [leads, outcomeFilter, classFilter, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const allVisibleSelected =
    filteredAndSorted.length > 0 && filteredAndSorted.every((l) => selectedIds.has(l._id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAndSorted.map((l) => l._id)));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Long-press multi-select for mobile & tablet (< 1024px)
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  }, []);

  useEffect(() => cancelLongPress, [cancelLongPress]);

  const startLongPress = (leadId: string, e: React.PointerEvent) => {
    if (window.innerWidth >= 1024) return;
    cancelLongPress();
    longPressTriggeredRef.current = false;
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      pressOriginRef.current = null;
      longPressTimerRef.current = null;
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.add(leadId);
        return next;
      });
      navigator.vibrate?.(15);
    }, 450);
  };

  const moveLongPress = (e: React.PointerEvent) => {
    const origin = pressOriginRef.current;
    if (!origin) return;
    if (Math.abs(e.clientX - origin.x) > 8 || Math.abs(e.clientY - origin.y) > 8) {
      cancelLongPress();
    }
  };

  const handleLeadClickCapture = (leadId: string, e: React.MouseEvent) => {
    if (window.innerWidth >= 1024) return;
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (selectedIds.size > 0) {
      e.preventDefault();
      e.stopPropagation();
      toggleRow(leadId);
    }
  };

  const exportSelectedCsv = () => {
    const rows = filteredAndSorted.filter((l) => selectedIds.has(l._id));
    if (!rows.length) return;
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['School', 'Name', 'Class', 'Phone', 'Alt Phone', 'Email', 'Designation', 'Outcome', 'Status'];
    const lines = [
      header.join(','),
      ...rows.map((l) =>
        [
          schoolName(l.schoolId),
          l.name,
          l.classSection ?? '',
          l.phone ?? '',
          l.phone2 ?? '',
          l.email ?? '',
          l.designation ?? '',
          l.latestOutcome ?? 'NOT_CALLED',
          l.isActive ? 'Active' : 'Inactive',
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leads-selected-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printSelected = () => {
    const rows = filteredAndSorted.filter((l) => selectedIds.has(l._id));
    if (!rows.length) return;
    const escHtml = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const outcomeText = (o?: CallOutcome | null) => {
      if (o === 'INTERESTED') return 'Interested';
      if (o === 'NOT_INTERESTED') return 'Not Interested';
      if (o === 'NOT_RECEIVED') return 'Not Received';
      return 'Not Called';
    };
    const bodyRows = rows
      .map(
        (l, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${escHtml(l.name)}</td>
            <td>${escHtml(schoolName(l.schoolId))}</td>
            <td>${escHtml(l.classSection ?? '—')}</td>
            <td>${escHtml(l.phone ?? '—')}${l.phone2 ? ` / ${escHtml(l.phone2)}` : ''}</td>
            <td>${escHtml(outcomeText(l.latestOutcome))}</td>
            <td>${l.enquiryDate ? escHtml(new Date(l.enquiryDate).toLocaleDateString()) : '—'}</td>
          </tr>`,
      )
      .join('');
    const html = `<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Selected Leads (${rows.length})</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; color: #0f172a; }
            h1 { font-size: 16px; margin: 0 0 4px; }
            p { font-size: 12px; color: #475569; margin: 0 0 12px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
            th { background: #f1f5f9; font-weight: 600; }
          </style>
        </head>
        <body>
          <h1>Leads Report (${rows.length} selected)</h1>
          <p>Printed on ${escHtml(new Date().toLocaleString())}</p>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Student Name</th>
                <th>School</th>
                <th>Class</th>
                <th>Phone</th>
                <th>Outcome</th>
                <th>Enquiry</th>
              </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table>
        </body>
      </html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      window.print();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const cleanup = () => {
      setTimeout(() => iframe.remove(), 500);
    };
    iframe.contentWindow.onafterprint = cleanup;
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  };

  const sortCallsDesc = (list: CallRecord[]) =>
    [...list].sort((a, b) => (b.callNumber ?? 0) - (a.callNumber ?? 0));

  const openCallPanel = async (lead: Lead) => {
    setSelectedLead(lead);
    setShowCallForm(false);
    setCallError('');
    setCallsLoading(true);
    try {
      const data: any = await apiFetch(`/leads/${lead._id}/calls`, token);
      setCalls(Array.isArray(data) ? sortCallsDesc(data) : []);
    } catch {
      setCalls([]);
    } finally {
      setCallsLoading(false);
    }
  };

  const openCreate = () => {
    setForm({ schoolId: schools[0]?._id ?? '', name: '', phone: '', email: '', designation: '' });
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
        schoolId: form.schoolId,
      };
      await apiFetch('/leads', token, { method: 'POST', body: JSON.stringify(body) });
      setShowForm(false);
      void fetchLeads();
    } catch (e: any) {
      setFormError(e.message);
    }
  };

  const handleRecordCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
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
      }

      const targetLeadId = selectedLead._id;
      const recordedOutcome = callOutcome;
      await apiFetch(`/leads/${targetLeadId}/calls`, token, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setShowCallForm(false);
      setCallOutcome('NOT_RECEIVED');
      setCallReason('');
      setCallFollowUpDate('');
      setCallFollowUpNote('');
      setLeads((prev) =>
        prev.map((l) =>
          l._id === targetLeadId
            ? { ...l, latestOutcome: recordedOutcome, callCount: (l.callCount ?? 0) + 1 }
            : l,
        ),
      );
      const data: any = await apiFetch(`/leads/${targetLeadId}/calls`, token);
      setCalls(Array.isArray(data) ? sortCallsDesc(data) : []);
      void fetchLeads();
    } catch (e: any) {
      setCallError(e.message);
    }
  };

  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      {/* Main panel */}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Lead Management</h2>
            <p className="text-xs text-slate-500">
              Filter, sort, export, and open full student enquiry profiles.
            </p>
          </div>
          {isManager && (
            <div className="flex flex-wrap gap-2">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('bulk-import')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
                >
                  Bulk Import
                </button>
              )}
              <button
                type="button"
                onClick={openCreate}
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:text-sm"
              >
                + Add Contact
              </button>
            </div>
          )}
        </div>

        {/* Search Bar + Funnel Toggle + Outcome Pills */}
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <svg
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
                />
              </svg>
              <input
                type="text"
                placeholder="Search name, phone, email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSkip(0);
                }}
                className="w-full rounded-full border border-slate-200 bg-white py-2.5 pl-11 pr-4 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-label="Toggle school and class filters"
              aria-expanded={showFilters}
              className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border shadow-sm transition ${
                showFilters || schoolFilter || classFilter
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 4.5h18l-6.75 7.5v5.25l-4.5 2.25V12L3 4.5z"
                />
              </svg>
              {(schoolFilter || classFilter) && (
                <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-blue-600 ring-2 ring-white" />
              )}
            </button>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:grid-cols-2">
              <select
                value={schoolFilter}
                onChange={(e) => {
                  setSchoolFilter(e.target.value);
                  setSkip(0);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">All Schools</option>
                {schools.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2">
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  <option value="">All Classes</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Class {cls}
                    </option>
                  ))}
                </select>
                {(schoolFilter || classFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSchoolFilter('');
                      setClassFilter('');
                      setSkip(0);
                    }}
                    className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                { key: 'ALL', label: `All (${total})` },
                { key: 'INTERESTED', label: 'Interested' },
                { key: 'NOT_RECEIVED', label: 'Not Received' },
                { key: 'NOT_INTERESTED', label: 'Not Interested' },
                { key: 'NOT_CALLED', label: 'Not Called' },
              ] as Array<{ key: OutcomeFilter; label: string }>
            ).map((pill) => {
              const active = outcomeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setOutcomeFilter(pill.key)}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bulk selection bar */}
        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs">
            <span className="font-semibold text-blue-900">
              {selectedIds.size} lead(s) selected
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100 lg:hidden"
              >
                {allVisibleSelected ? 'Deselect All' : `Select All (${filteredAndSorted.length})`}
              </button>
              <button
                type="button"
                onClick={printSelected}
                className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
              >
                Print Selected
              </button>
              <button
                type="button"
                onClick={exportSelectedCsv}
                className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
              >
                Export Selected CSV
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-100"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Create Form */}
        {showForm && isManager && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 font-semibold text-slate-800">New Contact</h3>
            {formError && <p className="mb-2 text-sm text-red-600">{formError}</p>}
            <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">School *</label>
                {schools.length > 0 ? (
                  <select
                    required
                    value={form.schoolId}
                    onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select school</option>
                    {schools.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={form.schoolId}
                    onChange={(e) => setForm({ ...form, schoolId: e.target.value })}
                    placeholder="School ID"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
              {[
                { key: 'name', label: 'Name *', required: true },
                { key: 'phone', label: 'Phone', required: false },
                { key: 'email', label: 'Email', required: false },
                { key: 'designation', label: 'Designation / Enquiry Type', required: false },
              ].map(({ key, label, required }) => (
                <div key={key}>
                  <label className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
                  <input
                    required={required}
                    value={(form as any)[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ))}
              <div className="flex gap-2 sm:col-span-2">
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Data View */}
        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading leads…</div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="space-y-3 md:hidden">
              {filteredAndSorted.map((lead) => {
                const initial = lead.name?.trim()?.[0]?.toUpperCase() || '?';
                const hasPhone = Boolean(toTelHref(lead.phone));
                const isSelected = selectedIds.has(lead._id);
                return (
                  <div
                    key={lead._id}
                    onPointerDown={(e) => startLongPress(lead._id, e)}
                    onPointerMove={moveLongPress}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onContextMenu={(e) => {
                      if (window.innerWidth < 1024) e.preventDefault();
                    }}
                    onClickCapture={(e) => handleLeadClickCapture(lead._id, e)}
                    className={`select-none rounded-2xl border bg-white p-3.5 shadow-sm transition ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20'
                        : 'border-slate-200/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                            isSelected ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-900'
                          }`}
                        >
                          {isSelected ? '✓' : initial}
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenProfile?.(lead._id)}
                            className="block truncate text-left text-sm font-bold text-slate-900 hover:text-blue-700 hover:underline"
                          >
                            {lead.name}
                          </button>
                          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-600">
                            <svg
                              className="h-3.5 w-3.5 shrink-0 text-slate-500"
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              aria-hidden="true"
                            >
                              <path d="M11.7 2.805a.75.75 0 01.6 0A60.65 60.65 0 0122.83 8.72a.75.75 0 01-.231 1.337 49.949 49.949 0 00-9.902 3.912l-.003.002-.34.18a.75.75 0 01-.707 0A50.009 50.009 0 007.5 12.174v-.224c0-.131.067-.248.172-.311a54.614 54.614 0 014.653-2.52.75.75 0 00-.65-1.352 56.129 56.129 0 00-4.78 2.589 1.858 1.858 0 00-.859 1.228 49.803 49.803 0 00-4.634-1.527.75.75 0 01-.231-1.337A60.653 60.653 0 0111.7 2.805z" />
                              <path d="M13.06 15.473a48.45 48.45 0 017.666-3.282c.134 1.414.22 2.843.255 4.285a.75.75 0 01-.46.71 47.878 47.878 0 00-8.105 4.342.75.75 0 01-.832 0 47.877 47.877 0 00-8.104-4.342.75.75 0 01-.461-.71c.035-1.442.121-2.87.255-4.286A48.4 48.4 0 016 13.18v1.27a1.5 1.5 0 00-.14 2.508c-.09.38-.222.753-.397 1.11.452.213.901.434 1.346.661a6.729 6.729 0 00.551-1.608 1.5 1.5 0 00.14-2.67v-.645a48.549 48.549 0 013.44 1.668 2.25 2.25 0 002.12 0z" />
                            </svg>
                            <span className="truncate">
                              {schoolName(lead.schoolId)}
                              {lead.classSection ? ` · Class ${lead.classSection}` : ''}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {leadOutcomeBadge(lead.latestOutcome, lead.callCount)}
                        {lead.readOnly && (
                          <span className="inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            Read-only
                          </span>
                        )}
                        {!lead.isActive && badge(false)}
                      </div>
                    </div>

                    <div className={`mt-3 grid gap-2 ${hasPhone ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      <DirectCallButton
                        phone={lead.phone}
                        onClick={() => void openCallPanel(lead)}
                        className="w-full !rounded-full !px-3 !py-1.5 !text-xs !gap-1.5 shadow-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void openCallPanel(lead)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                      >
                        <svg
                          className="h-3.5 w-3.5 shrink-0"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={2}
                          stroke="currentColor"
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z"
                          />
                        </svg>
                        <span>{lead.readOnly ? 'View Calls' : 'Log Call'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredAndSorted.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  No contacts found matching the current filters.
                </div>
              )}
            </div>

            {/* Desktop/Tablet Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="hidden px-3 py-3 text-left lg:table-cell">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAll}
                          aria-label="Select all"
                          className="rounded border-slate-300"
                        />
                      </th>
                      <th
                        onClick={() => toggleSort('name')}
                        className="cursor-pointer px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800"
                      >
                        Student Name{sortIndicator('name')}
                      </th>
                      <th
                        onClick={() => toggleSort('school')}
                        className="cursor-pointer px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800"
                      >
                        School{sortIndicator('school')}
                      </th>
                      <th
                        onClick={() => toggleSort('classSection')}
                        className="cursor-pointer px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800"
                      >
                        Class{sortIndicator('classSection')}
                      </th>
                      <th
                        onClick={() => toggleSort('enquiryDate')}
                        className="cursor-pointer px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800"
                      >
                        Enquiry{sortIndicator('enquiryDate')}
                      </th>
                      <th
                        onClick={() => toggleSort('outcome')}
                        className="cursor-pointer px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800"
                      >
                        Outcome{sortIndicator('outcome')}
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {filteredAndSorted.map((lead) => (
                      <tr
                        key={lead._id}
                        onPointerDown={(e) => startLongPress(lead._id, e)}
                        onPointerMove={moveLongPress}
                        onPointerUp={cancelLongPress}
                        onPointerCancel={cancelLongPress}
                        onContextMenu={(e) => {
                          if (window.innerWidth < 1024) e.preventDefault();
                        }}
                        onClickCapture={(e) => handleLeadClickCapture(lead._id, e)}
                        className={`select-none hover:bg-slate-50 lg:select-text ${
                          selectedIds.has(lead._id)
                            ? 'bg-blue-50/80'
                            : selectedLead?._id === lead._id
                              ? 'bg-blue-50/50'
                              : ''
                        }`}
                      >
                        <td className="hidden px-3 py-3 lg:table-cell">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(lead._id)}
                            onChange={() => toggleRow(lead._id)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {onOpenProfile ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(lead._id)}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              {lead.name}
                            </button>
                          ) : (
                            <span className="font-semibold text-slate-900">{lead.name}</span>
                          )}
                          {lead.designation && (
                            <div className="text-xs text-slate-400">{lead.designation}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600">
                          {schoolName(lead.schoolId)}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600">
                          {lead.classSection ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {lead.enquiryDate
                            ? new Date(lead.enquiryDate).toLocaleDateString()
                            : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {leadOutcomeBadge(lead.latestOutcome, lead.callCount)}
                            {lead.readOnly && (
                              <span className="inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                Read-only
                              </span>
                            )}
                            {!lead.isActive && badge(false)}
                          </div>
                        </td>
                        <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right text-xs font-semibold">
                          <DirectCallButton
                            phone={lead.phone}
                            onClick={() => void openCallPanel(lead)}
                          />
                          <button
                            type="button"
                            onClick={() => void openCallPanel(lead)}
                            className="rounded bg-blue-50 px-2 py-1 text-blue-700 hover:bg-blue-100"
                          >
                            {lead.readOnly ? 'View Calls' : 'Log Call'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredAndSorted.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                          No contacts found matching the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between text-xs text-slate-500 sm:text-sm">
          <span>
            Showing {filteredAndSorted.length} of {total} total leads
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={skip === 0}
              onClick={() => setSkip(Math.max(0, skip - limit))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={skip + limit >= total}
              onClick={() => setSkip(skip + limit)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Quick Call Panel (popup modal on phone/tablet, sticky side panel on desktop) */}
      {selectedLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Call log for ${selectedLead.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedLead(null);
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-[1px] sm:items-center sm:p-4 lg:static lg:inset-auto lg:z-auto lg:block lg:w-80 lg:shrink-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
        >
          <div className="max-h-[88dvh] w-full shrink-0 space-y-3 overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:max-w-lg sm:rounded-2xl lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7rem)] lg:w-80 lg:shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-semibold text-slate-900">{selectedLead.name}</h3>
              <p className="text-xs text-slate-500">{schoolName(selectedLead.schoolId)}</p>
              {selectedLead.classSection && (
                <p className="text-xs font-medium text-blue-600">
                  Class: {selectedLead.classSection}
                </p>
              )}
              <div className="mt-1 text-xs text-slate-600">
                <div>Primary: {selectedLead.phone ?? '—'}</div>
                {selectedLead.phone2 && <div>Alt: {selectedLead.phone2}</div>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedLead(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          </div>

          <div className="flex items-center gap-2">
            {badge(selectedLead.isActive)}
            {onOpenProfile && (
              <button
                type="button"
                onClick={() => onOpenProfile(selectedLead._id)}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Open full profile →
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DirectCallButton phone={selectedLead.phone} label="Call Now" size="sm" className="flex-1" />
            {selectedLead.phone2 && (
              <DirectCallButton phone={selectedLead.phone2} label="Call Alt" size="sm" />
            )}
          </div>

          {selectedLead.readOnly ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
              Read-only: This school was transferred. You can view your past calls, but cannot record
              new calls or make changes.
            </div>
          ) : (
            !showCallForm && (
              <button
                type="button"
                onClick={() => setShowCallForm(true)}
                className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                + Record Call
              </button>
            )
          )}

          {showCallForm && !selectedLead.readOnly && (
            <form onSubmit={handleRecordCall} className="space-y-2 rounded-xl border border-slate-200 p-3">
              <h4 className="text-sm font-medium text-slate-700">New Call</h4>
              {callError && <p className="text-xs text-red-600">{callError}</p>}
              <div>
                <label className="mb-1 block text-xs text-slate-500">Outcome</label>
                <select
                  value={callOutcome}
                  onChange={(e) => setCallOutcome(e.target.value as CallOutcome)}
                  className="w-full rounded-lg border border-slate-300 p-1.5 text-sm"
                >
                  <option value="NOT_RECEIVED">Not Received</option>
                  <option value="NOT_INTERESTED">Not Interested</option>
                  <option value="INTERESTED">Interested</option>
                </select>
              </div>
              {callOutcome === 'NOT_INTERESTED' && (
                <input
                  value={callReason}
                  onChange={(e) => setCallReason(e.target.value)}
                  placeholder="Reason *"
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              )}
              {callOutcome === 'INTERESTED' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-emerald-800">
                      Follow-up Date &amp; Time * (Mandatory)
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={callFollowUpDate}
                      onChange={(e) => setCallFollowUpDate(e.target.value)}
                      className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-sm"
                    />
                  </div>
                  <textarea
                    value={callFollowUpNote}
                    onChange={(e) => setCallFollowUpNote(e.target.value)}
                    placeholder="Follow-up note (optional)"
                    rows={2}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-emerald-600 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowCallForm(false)}
                  className="rounded-lg border px-3 py-1.5 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Call History
          </h4>
          {callsLoading ? (
            <div className="text-sm text-slate-400">Loading…</div>
          ) : calls.length === 0 ? (
            <div className="text-sm text-slate-400">No calls recorded.</div>
          ) : (
            <ul className="space-y-2">
              {calls.map((c) => (
                <li key={c._id} className="rounded-lg border border-slate-100 p-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">Call #{c.callNumber}</span>
                    {outcomeBadge(c.outcome)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {new Date(c.calledAt).toLocaleString()}
                    {c.employeeId && ` · ${c.employeeId.name}`}
                  </div>
                  {c.reason && <div className="mt-1 text-xs text-slate-600">Reason: {c.reason}</div>}
                  {c.note && <div className="mt-0.5 text-xs text-slate-500">Note: {c.note}</div>}
                </li>
              ))}
            </ul>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
