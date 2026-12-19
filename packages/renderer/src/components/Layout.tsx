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
  onLogout: () => void;
  onOpenProfile?: (leadId: string) => void;
  children: React.ReactNode;
}

export default function Layout({
  activePage,
  token,
  role,
  onNavigate,
  onLogout,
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
    fees: 'Fee & Admission Tracking',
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
    <div className="flex h-screen overflow-hidden bg-slate-50 font-sans">
      <Sidebar
        activePage={activePage}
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
          onLogout={onLogout}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onNavigate={onNavigate}
          onOpenProfile={onOpenProfile}
          reminders={reminders}
          onRefreshReminders={() => void fetchBadges()}
        />
        <main className="flex-1 overflow-y-auto p-3 sm:p-5 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
