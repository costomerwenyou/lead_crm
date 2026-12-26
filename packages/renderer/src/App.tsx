import React, { useCallback, useEffect, useState } from 'react';
import Layout from './components/Layout';
import StudentProfileDrawer from './components/StudentProfileDrawer';
import { FeedbackProvider } from './components/FeedbackProvider';
import Overview from './pages/Overview';
import Login from './pages/Login';
import Employees from './pages/Employees';
import Schools from './pages/Schools';
import Leads from './pages/Leads';
import FollowUps from './pages/FollowUps';
import Meetings from './pages/Meetings';
import HomeVisits from './pages/HomeVisits';
import CollegeVisits from './pages/CollegeVisits';
import Applications from './pages/Applications';
import Reports from './pages/Reports';
import BulkImport from './pages/BulkImport';
import Settings from './pages/Settings';

export type Page =
  | 'overview'
  | 'pipeline'
  | 'employees'
  | 'schools'
  | 'leads'
  | 'follow-ups'
  | 'meetings'
  | 'home-visits'
  | 'college-visits'
  | 'applications'
  // | 'fees' // Fee Tracking commented out for future update
  | 'reports'
  | 'bulk-import'
  | 'settings';

export const PAGE_TITLES: Record<Page, string> = {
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

const MANAGER_ONLY_PAGES: Page[] = ['employees', 'bulk-import'];

function parseHashPage(role: string | null): Page {
  const raw = window.location.hash.replace(/^#\/?/, '') as Page;
  if (!(raw in PAGE_TITLES)) return 'overview';
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';
  if (!isManager && MANAGER_ONLY_PAGES.includes(raw)) return 'overview';
  return raw;
}

export default function App(): React.JSX.Element {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [role, setRole] = useState<string | null>(localStorage.getItem('role'));
  const [activePage, setActivePage] = useState<Page>(() =>
    parseHashPage(localStorage.getItem('role')),
  );
  const [profileLeadId, setProfileLeadId] = useState<string | null>(null);

  const navigate = useCallback(
    (page: Page) => {
      const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';
      const target: Page = !isManager && MANAGER_ONLY_PAGES.includes(page) ? 'overview' : page;
      setActivePage(target);
      const nextHash = `#/${target}`;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
    },
    [role],
  );

  useEffect(() => {
    const onHashChange = () => {
      setActivePage(parseHashPage(role));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [role]);

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('token');
      localStorage.removeItem('role');
      setToken(null);
      setRole(null);
      setProfileLeadId(null);
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  const handleLogin = (newToken: string, newRole: string) => {
    localStorage.setItem('token', newToken);
    localStorage.setItem('role', newRole);
    setToken(newToken);
    setRole(newRole);
    const initial = parseHashPage(newRole);
    setActivePage(initial);
    window.location.hash = `#/${initial}`;
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    setToken(null);
    setRole(null);
    setProfileLeadId(null);
    setActivePage('overview');
    window.location.hash = '#/overview';
  };

  return (
    <FeedbackProvider>
      {!token ? (
        <Login onLogin={handleLogin} />
      ) : (
        <>
          <Layout
            activePage={activePage}
            token={token}
            role={role!}
            onNavigate={navigate}
            onOpenProfile={setProfileLeadId}
          >
            {activePage === 'overview' && (
              <Overview
                token={token}
                role={role!}
                onNavigate={navigate}
                onOpenProfile={setProfileLeadId}
              />
            )}
            {activePage === 'pipeline' && (
              <Applications
                token={token}
                role={role!}
                initialView="pipeline"
                onOpenProfile={setProfileLeadId}
              />
            )}
            {activePage === 'employees' && <Employees token={token} role={role!} />}
            {activePage === 'schools' && <Schools token={token} role={role!} />}
            {activePage === 'leads' && (
              <Leads
                token={token}
                role={role!}
                onNavigate={navigate}
                onOpenProfile={setProfileLeadId}
              />
            )}
            {activePage === 'follow-ups' && (
              <FollowUps token={token} role={role!} onOpenProfile={setProfileLeadId} />
            )}
            {activePage === 'meetings' && <Meetings token={token} role={role!} />}
            {activePage === 'home-visits' && <HomeVisits token={token} role={role!} />}
            {activePage === 'college-visits' && <CollegeVisits token={token} role={role!} />}
            {activePage === 'applications' && (
              <Applications
                token={token}
                role={role!}
                initialView="applications"
                onOpenProfile={setProfileLeadId}
              />
            )}
            {/* Fee Tracking route commented out for future update
            {activePage === 'fees' && (
              <Applications
                token={token}
                role={role!}
                initialView="fees"
                onOpenProfile={setProfileLeadId}
              />
            )}
            */}
            {activePage === 'reports' && <Reports token={token} role={role!} />}
            {activePage === 'bulk-import' && <BulkImport token={token} role={role!} />}
            {activePage === 'settings' && (
              <Settings token={token} role={role!} onLogout={handleLogout} />
            )}
          </Layout>

          <StudentProfileDrawer
            leadId={profileLeadId}
            token={token}
            role={role ?? undefined}
            onClose={() => setProfileLeadId(null)}
            onNavigate={navigate}
          />
        </>
      )}
    </FeedbackProvider>
  );
}
