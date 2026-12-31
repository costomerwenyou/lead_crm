import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api';

export type OverviewTagKey = 'active-leads' | 'interested' | 'pipeline' | 'fees';

interface OverviewTagDrawerProps {
  activeTag: OverviewTagKey | null;
  period: 'today' | 'week' | 'month';
  employeeId?: string;
  token: string;
  onClose: () => void;
  onOpenProfile?: (leadId: string) => void;
}

interface SchoolGroup<T> {
  schoolKey: string;
  schoolName: string;
  schoolCode?: string;
  items: T[];
}

const formatINR = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);

const OUTCOME_BADGES: Record<string, { label: string; cls: string }> = {
  INTERESTED: { label: 'Interested', cls: 'bg-emerald-100 text-emerald-800' },
  NOT_INTERESTED: { label: 'Not Interested', cls: 'bg-red-100 text-red-800' },
  NOT_RECEIVED: { label: 'Not Received', cls: 'bg-amber-100 text-amber-800' },
};

const APP_STATUS_BADGES: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  SUBMITTED: 'bg-blue-100 text-blue-800',
  UNDER_REVIEW: 'bg-indigo-100 text-indigo-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  WITHDRAWN: 'bg-slate-100 text-slate-500',
  ENROLLED: 'bg-teal-100 text-teal-800',
};

const FEE_STATUS_BADGES: Record<string, string> = {
  PAID: 'bg-emerald-100 text-emerald-800',
  PARTIAL: 'bg-amber-100 text-amber-800',
  UNPAID: 'bg-red-100 text-red-800',
  WAIVED: 'bg-slate-100 text-slate-600',
};

async function fetchAllPaginated(path: string, token: string): Promise<any[]> {
  const limit = 200;
  let skip = 0;
  const all: any[] = [];
  for (let page = 0; page < 5; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const res: any = await apiFetch(`${path}${sep}skip=${skip}&limit=${limit}`, token);
    const batch = Array.isArray(res?.data) ? res.data : [];
    all.push(...batch);
    const total = typeof res?.total === 'number' ? res.total : batch.length;
    skip += batch.length;
    if (batch.length === 0 || all.length >= total) break;
  }
  return all;
}

function extractSchool(schoolObj: any): { key: string; name: string; code?: string } {
  if (schoolObj && typeof schoolObj === 'object') {
    return {
      key: String(schoolObj._id ?? schoolObj.name ?? 'unknown'),
      name: String(schoolObj.name ?? 'Unknown School'),
      code: schoolObj.code ? String(schoolObj.code) : undefined,
    };
  }
  return {
    key: String(schoolObj ?? 'unknown'),
    name: schoolObj ? String(schoolObj) : 'Unassigned School',
  };
}

function groupBySchool<T>(
  items: T[],
  getSchool: (item: T) => { key: string; name: string; code?: string },
): SchoolGroup<T>[] {
  const map = new Map<string, SchoolGroup<T>>();
  for (const item of items) {
    const s = getSchool(item);
    const existing = map.get(s.key);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(s.key, {
        schoolKey: s.key,
        schoolName: s.name,
        schoolCode: s.code,
        items: [item],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.schoolName.localeCompare(b.schoolName));
}

export default function OverviewTagDrawer({
  activeTag,
  period,
  employeeId,
  token,
  onClose,
  onOpenProfile,
}: OverviewTagDrawerProps): React.JSX.Element | null {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [expandedSchools, setExpandedSchools] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!activeTag) return;
    let cancelled = false;
    setQuery('');
    setExpandedSchools(new Set());
    setError('');
    setLoading(true);

    const load = async () => {
      try {
        let rows: any[] = [];
        if (activeTag === 'active-leads') {
          rows = await fetchAllPaginated('/leads', token);
        } else if (activeTag === 'interested') {
          const params = new URLSearchParams({ period });
          if (employeeId) params.set('employeeId', employeeId);
          const res: any = await apiFetch(`/calls/interested?${params}`, token);
          rows = Array.isArray(res?.data) ? res.data : [];
        } else {
          const params = new URLSearchParams();
          if (employeeId) params.set('employeeId', employeeId);
          const qs = params.toString();
          rows = await fetchAllPaginated(`/applications${qs ? `?${qs}` : ''}`, token);
        }
        if (!cancelled) setItems(rows);
      } catch (e: any) {
        if (!cancelled) {
          setItems([]);
          setError(e.message ?? 'Failed to load details');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [activeTag, period, employeeId, token]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      if (activeTag === 'active-leads') {
        const s = extractSchool(item.schoolId);
        return (
          s.name.toLowerCase().includes(q) ||
          String(item.name ?? '').toLowerCase().includes(q) ||
          String(item.phone ?? '').toLowerCase().includes(q) ||
          String(item.classSection ?? '').toLowerCase().includes(q)
        );
      }
      if (activeTag === 'interested') {
        const lead = item.leadId ?? {};
        const s = extractSchool(lead.schoolId);
        return (
          s.name.toLowerCase().includes(q) ||
          String(lead.name ?? '').toLowerCase().includes(q) ||
          String(lead.phone ?? '').toLowerCase().includes(q) ||
          String(item.employeeId?.name ?? '').toLowerCase().includes(q)
        );
      }
      const lead = item.leadId ?? {};
      const s = extractSchool(lead.schoolId ?? item.schoolId);
      return (
        s.name.toLowerCase().includes(q) ||
        String(lead.name ?? '').toLowerCase().includes(q) ||
        String(item.applicationRef ?? '').toLowerCase().includes(q) ||
        String(item.course ?? '').toLowerCase().includes(q) ||
        String(item.institution ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, query, activeTag]);

  const schoolGroups = useMemo(() => {
    return groupBySchool(filteredItems, (item) => {
      if (activeTag === 'active-leads') return extractSchool(item.schoolId);
      if (activeTag === 'interested') return extractSchool(item.leadId?.schoolId);
      return extractSchool(item.leadId?.schoolId ?? item.schoolId);
    });
  }, [filteredItems, activeTag]);

  if (!activeTag) return null;

  const periodText = period === 'today' ? 'Today' : period === 'week' ? 'This Week' : 'This Month';
  const meta: Record<OverviewTagKey, { title: string; subtitle: string }> = {
    'active-leads': {
      title: 'Active Leads — By School',
      subtitle: 'All leads segregated by school name',
    },
    interested: {
      title: `Interested Calls (${periodText}) — By School`,
      subtitle: 'Interested leads/calls segregated by school name',
    },
    pipeline: {
      title: 'Admission Pipeline — By School',
      subtitle: 'Applications segregated by school name',
    },
    fees: {
      title: 'Fee Collected — By School',
      subtitle: 'Fee payments and dues segregated by school name',
    },
  };

  const handleOpenLead = (leadId?: string) => {
    if (!leadId || !onOpenProfile) return;
    onClose();
    onOpenProfile(leadId);
  };

  const toggleSchool = (schoolKey: string) => {
    setExpandedSchools((prev) => {
      const next = new Set(prev);
      if (next.has(schoolKey)) next.delete(schoolKey);
      else next.add(schoolKey);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">{meta[activeTag].title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {meta[activeTag].subtitle} · {schoolGroups.length} school(s), {filteredItems.length}{' '}
              record(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        {/* Search */}
        <div className="border-b border-slate-100 px-5 py-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by school name or student…"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading records…</div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : schoolGroups.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
              No records found.
            </div>
          ) : (
            schoolGroups.map((group) => {
              const schoolPaid =
                activeTag === 'fees'
                  ? group.items.reduce((s, a) => s + (a.paidAmount ?? 0), 0)
                  : 0;
              const schoolTotalFee =
                activeTag === 'fees'
                  ? group.items.reduce((s, a) => s + (a.totalFee ?? 0), 0)
                  : 0;
              const schoolDue = Math.max(0, schoolTotalFee - schoolPaid);
              const approvedCount =
                activeTag === 'pipeline'
                  ? group.items.filter((a) => a.status === 'APPROVED').length
                  : 0;
              const isExpanded = Boolean(query.trim()) || expandedSchools.has(group.schoolKey);

              return (
                <section
                  key={group.schoolKey}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                >
                  {/* School Header (click to expand/collapse leads) */}
                  <button
                    type="button"
                    onClick={() => toggleSchool(group.schoolKey)}
                    aria-expanded={isExpanded}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5 text-left transition-colors hover:bg-slate-100/80 ${
                      isExpanded ? 'border-b border-slate-200' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{group.schoolName}</span>
                      {group.schoolCode && (
                        <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                          {group.schoolCode}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {activeTag === 'fees' ? (
                        <>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                            Paid {formatINR(schoolPaid)}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                            Due {formatINR(schoolDue)}
                          </span>
                        </>
                      ) : activeTag === 'pipeline' ? (
                        <>
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                            {group.items.length} app{group.items.length === 1 ? '' : 's'}
                          </span>
                          {approvedCount > 0 && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                              {approvedCount} approved
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
                          {group.items.length}
                        </span>
                      )}
                      <svg
                        className={`h-4 w-4 text-slate-400 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={2}
                        stroke="currentColor"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M19.5 8.25l-7.5 7.5-7.5-7.5"
                        />
                      </svg>
                    </div>
                  </button>

                  {/* School Rows */}
                  {isExpanded && (
                  <ul className="divide-y divide-slate-100">
                    {group.items.map((item) => {
                      if (activeTag === 'active-leads') {
                        const out = item.latestOutcome ? OUTCOME_BADGES[item.latestOutcome] : null;
                        return (
                          <li
                            key={item._id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => handleOpenLead(item._id)}
                                className="truncate font-semibold text-blue-700 hover:underline"
                              >
                                {item.name}
                              </button>
                              <p className="text-xs text-slate-500">
                                {item.classSection ? `Class ${item.classSection}` : '—'}
                                {item.phone ? ` · ${item.phone}` : ''}
                                {item.callCount ? ` · ${item.callCount} call(s)` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {out ? (
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${out.cls}`}
                                >
                                  {out.label}
                                </span>
                              ) : (
                                <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                                  Not Called
                                </span>
                              )}
                              {item.isActive === false && (
                                <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                                  Inactive
                                </span>
                              )}
                            </div>
                          </li>
                        );
                      }

                      if (activeTag === 'interested') {
                        const lead = item.leadId ?? {};
                        return (
                          <li
                            key={item._id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => handleOpenLead(lead._id)}
                                className="truncate font-semibold text-blue-700 hover:underline"
                              >
                                {lead.name ?? 'Student'}
                              </button>
                              <p className="text-xs text-slate-500">
                                {lead.classSection ? `Class ${lead.classSection}` : '—'}
                                {lead.phone ? ` · ${lead.phone}` : ''}
                                {item.employeeId?.name ? ` · By ${item.employeeId.name}` : ''}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                                Call #{item.callNumber ?? 1} · Interested
                              </span>
                              {item.calledAt && (
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  {new Date(item.calledAt).toLocaleString()}
                                </p>
                              )}
                            </div>
                          </li>
                        );
                      }

                      if (activeTag === 'pipeline') {
                        const lead = item.leadId ?? {};
                        const statusCls =
                          APP_STATUS_BADGES[item.status] ?? 'bg-slate-100 text-slate-700';
                        return (
                          <li
                            key={item._id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => handleOpenLead(lead._id)}
                                className="truncate font-semibold text-blue-700 hover:underline"
                              >
                                {lead.name ?? 'Student'}
                              </button>
                              <p className="text-xs text-slate-500">
                                {item.applicationRef}
                                {item.course ? ` · ${item.course}` : ''}
                                {item.institution ? ` · ${item.institution}` : ''}
                              </p>
                            </div>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${statusCls}`}
                            >
                              {String(item.status ?? 'DRAFT').replace('_', ' ')}
                            </span>
                          </li>
                        );
                      }

                      // fees
                      const lead = item.leadId ?? {};
                      const paid = item.paidAmount ?? 0;
                      const total = item.totalFee ?? 0;
                      const due = Math.max(0, total - paid);
                      const feeCls =
                        FEE_STATUS_BADGES[item.feeStatus] ?? 'bg-slate-100 text-slate-700';

                      return (
                        <li
                          key={item._id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenLead(lead._id)}
                              className="truncate font-semibold text-blue-700 hover:underline"
                            >
                              {lead.name ?? 'Student'}
                            </button>
                            <p className="text-xs text-slate-500">
                              {item.applicationRef} · Total: {formatINR(total)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="text-right text-xs">
                              <p className="font-semibold text-emerald-700">
                                Paid {formatINR(paid)}
                              </p>
                              <p className="text-slate-500">Due {formatINR(due)}</p>
                            </div>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${feeCls}`}
                            >
                              {item.feeStatus ?? 'UNPAID'}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  )}
                </section>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
