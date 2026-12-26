import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api';
import type { Page } from '../App';
import { DirectCallButton } from './DirectCallButton';

export interface ReminderItem {
  _id: string;
  scheduledAt: string;
  note?: string;
  leadId?: { _id: string; name: string; phone?: string };
}

interface HeaderProps {
  title: string;
  token: string;
  role: string;
  onOpenMobileMenu: () => void;
  onNavigate: (page: Page) => void;
  onOpenProfile?: (leadId: string) => void;
  reminders?: ReminderItem[];
  onRefreshReminders?: () => void;
}

export default function Header({
  title,
  token,
  role,
  onOpenMobileMenu,
  onNavigate,
  onOpenProfile,
  reminders = [],
  onRefreshReminders,
}: HeaderProps): React.JSX.Element {
  const [userName, setUserName] = useState<string>('');
  const [userEmail, setUserEmail] = useState<string>('');
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch('/auth/me', token)
      .then((me: any) => {
        setUserName(me?.name ?? '');
        setUserEmail(me?.email ?? '');
      })
      .catch(() => { });
  }, [token]);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const urgentReminders = reminders.filter((r) => new Date(r.scheduledAt) <= endOfToday);
  const overdueCount = urgentReminders.filter((r) => new Date(r.scheduledAt) < now).length;

  const markDone = async (id: string) => {
    try {
      await apiFetch(`/follow-ups/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      onRefreshReminders?.();
    } catch {
      // ignore
    }
  };

  const displayName = userName || (role === 'EMPLOYEE' ? 'Counsellor' : 'Administrator');
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'A';

  const roleBadge =
    role === 'SUPER_ADMIN' ? 'Super Admin' : role === 'ADMIN' ? 'Admin' : 'Counsellor';
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const mobileTitle = title === 'Overview' ? 'Admissions workspace' : title;

  return (
    <header className="flex h-16 flex-shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 text-slate-900 md:px-6">
      {/* Left: Mobile greeting + avatar | Desktop/Tablet menu + title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          title="Open Settings"
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border-2 border-blue-500 bg-blue-50 text-xs font-bold text-blue-700 md:hidden"
        >
          {initials}
        </button>
        <div className="min-w-0 md:hidden">
          <p className="text-[11px] font-medium text-slate-500">{greeting}</p>
          <h1 className="truncate text-base font-bold leading-tight text-slate-900">{mobileTitle}</h1>
        </div>

        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 md:inline-flex lg:hidden"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
          </svg>
        </button>
        <div className="hidden min-w-0 md:block">
          <h1 className="truncate text-lg font-semibold text-slate-900">{title}</h1>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* Follow-up Reminders Bell */}
        <div className="relative" ref={bellRef}>
          <button
            type="button"
            onClick={() => setBellOpen((o) => !o)}
            aria-label="Follow-up reminders"
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 md:h-9 md:w-9 md:rounded-lg md:bg-white md:hover:bg-slate-50"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
              />
            </svg>
            {urgentReminders.length > 0 && (
              <span
                className={`absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${overdueCount > 0 ? 'bg-red-600' : 'bg-amber-500'
                  }`}
              >
                {urgentReminders.length > 9 ? '9+' : urgentReminders.length}
              </span>
            )}
          </button>

          {bellOpen && (
            <div className="absolute right-0 z-50 mt-2 w-80 max-w-[90vw] rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Follow-up Reminders</p>
                  <p className="text-xs text-slate-500">
                    {overdueCount > 0
                      ? `${overdueCount} overdue · ${urgentReminders.length} due today/earlier`
                      : `${urgentReminders.length} due today`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen(false);
                    onNavigate('follow-ups');
                  }}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Open calendar
                </button>
              </div>
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {urgentReminders.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-slate-500">
                    All caught up! No overdue or due-today follow-ups.
                  </p>
                ) : (
                  urgentReminders.slice(0, 8).map((r) => {
                    const isOverdue = new Date(r.scheduledAt) < now;
                    return (
                      <div key={r._id} className="flex items-start justify-between gap-2 px-4 py-3 hover:bg-slate-50">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`h-2 w-2 flex-shrink-0 rounded-full ${isOverdue ? 'bg-red-500' : 'bg-amber-500'
                                }`}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (r.leadId?._id && onOpenProfile) {
                                  setBellOpen(false);
                                  onOpenProfile(r.leadId._id);
                                }
                              }}
                              className="truncate text-left text-xs font-semibold text-slate-800 hover:text-blue-600"
                            >
                              {r.leadId?.name ?? 'Student Enquiry'}
                            </button>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {new Date(r.scheduledAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {isOverdue ? ' · Overdue' : ' · Today'}
                          </p>
                          {r.note && <p className="mt-0.5 truncate text-[11px] text-slate-600">{r.note}</p>}
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-1.5">
                          <DirectCallButton phone={r.leadId?.phone} />
                          <button
                            type="button"
                            onClick={() => void markDone(r._id)}
                            className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* User info (opens Settings on desktop/tablet) */}
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          title="Open Settings"
          className="hidden items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-colors hover:bg-slate-100 md:flex"
        >
          <div className="text-right">
            <p className="text-sm font-medium leading-tight text-slate-800">{displayName}</p>
            <p className="text-xs text-slate-500">
              {userEmail ? `${roleBadge} · ${userEmail}` : roleBadge}
            </p>
          </div>
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-bold text-white shadow-sm">
            {initials}
          </div>
        </button>
      </div>
    </header>
  );
}
