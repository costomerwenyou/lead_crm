import React, { useCallback, useEffect, useState } from 'react';
import type { Page } from '../App';
import { apiFetch } from '../api';
import Sidebar from './Sidebar';
import Header, { type ReminderItem } from './Header';

interface LayoutProps {
  activePage: Page;
  token: string;
  role: string;
  onNavigate: (page: Page) => void;
  onOpenProfile?: (leadId: string) => void;
  children: React.ReactNode;
}

export default function Layout({
  activePage,
  token,
  role,
  onNavigate,
  onOpenProfile,
  children,
}: LayoutProps): React.JSX.Element {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('sidebarCollapsed') === 'true';
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState(0);

  const pageTitles: Record<Page, string> = {
    overview: 'Overview',
    pipeline: 'Admission Pipeline',
    employees: 'Employees',
    schools: 'Schools',
    leads: 'Leads',
    'follow-ups': 'Follow-ups & Calendar',
    meetings: 'Meetings',
    'home-visits': 'Home Visits',
    'college-visits': 'College Visits',
    applications: 'Applications',
    // fees: 'Fee & Admission Tracking', // Fee Tracking commented out for future update
    reports: 'Reports & Exports',
    'bulk-import': 'Bulk Import',
    settings: 'Settings',
  };

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('sidebarCollapsed', String(next));
      return next;
    });
  };

  const fetchBadges = useCallback(async () => {
    try {
      const [fuRes, appSum] = await Promise.all([
        apiFetch('/follow-ups?status=PENDING&limit=50', token).catch(() => ({ data: [] })),
        apiFetch('/applications/summary', token).catch(() => ({ pendingRequests: 0 })),
      ]);
      setReminders(fuRes?.data ?? []);
      setPendingRequests(appSum?.pendingRequests ?? 0);
    } catch {
      // non-blocking
    }
  }, [token]);

  useEffect(() => {
    void fetchBadges();
  }, [fetchBadges, activePage]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-50 font-sans">
      <Sidebar
        activePage={activePage}
        role={role}
        onNavigate={onNavigate}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        pendingFollowUps={reminders.length}
        pendingRequests={pendingRequests}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header
          title={pageTitles[activePage]}
          token={token}
          role={role}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onNavigate={onNavigate}
          onOpenProfile={onOpenProfile}
          reminders={reminders}
          onRefreshReminders={() => void fetchBadges()}
        />
        <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-3 pb-20 sm:p-5 md:pb-5 lg:p-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white/95 px-1 backdrop-blur md:hidden"
      >
        {(
          [
            {
              id: 'overview' as Page,
              label: 'Home',
              icon: 'M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75',
            },
            {
              id: 'leads' as Page,
              label: 'Leads',
              icon: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0z',
            },
            {
              id: 'follow-ups' as Page,
              label: 'Follow-ups',
              badge: reminders.length,
              icon: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5',
            },
            {
              id: 'pipeline' as Page,
              label: 'Pipeline',
              icon: 'M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v12.75c0 .621.504 1.125 1.125 1.125z',
            },
          ] as Array<{ id: Page; label: string; icon: string; badge?: number }>
        ).map((tab) => {
          const isActive = activePage === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${isActive ? 'text-blue-600' : 'text-slate-500'
                }`}
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d={tab.icon} />
              </svg>
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="absolute right-4 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white">
                  {tab.badge > 9 ? '9+' : tab.badge}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium text-slate-500"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="6" cy="6" r="1.6" />
            <circle cx="12" cy="6" r="1.6" />
            <circle cx="18" cy="6" r="1.6" />
            <circle cx="6" cy="12" r="1.6" />
            <circle cx="12" cy="12" r="1.6" />
            <circle cx="18" cy="12" r="1.6" />
            <circle cx="6" cy="18" r="1.6" />
            <circle cx="12" cy="18" r="1.6" />
            <circle cx="18" cy="18" r="1.6" />
          </svg>
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
