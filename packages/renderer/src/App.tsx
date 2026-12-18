import React, { useEffect, useState } from 'react';
import Layout from './components/Layout';
import Overview from './pages/Overview';
import ComingSoon from './pages/ComingSoon';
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

export type Page =
  | 'overview'
  | 'employees'
  | 'schools'
  | 'leads'
  | 'follow-ups'
  | 'meetings'
  | 'home-visits'
  | 'college-visits'
  | 'applications'
  | 'reports'
  | 'bulk-import'
  | 'settings';

export const PAGE_TITLES: Record<Page, string> = {
  overview: 'Overview',
  employees: 'Employees',
  schools: 'Schools',
  leads: 'Leads',
  'follow-ups': 'Follow-ups',
  meetings: 'Meetings',
  'home-visits': 'Home Visits',
  'college-visits': 'College Visits',
  applications: 'Applications',
  reports: 'Reports',
  'bulk-import': 'Bulk Import',
  settings: 'Settings',
};

export default function App(): React.JSX.Element {
  const [activePage, setActivePage] = useState<Page>('overview');
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [role, setRole] = useState<string | null>(localStorage.getItem('role'));

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('token');
      localStorage.removeItem('role');
      setToken(null);
      setRole(null);
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  const handleLogin = (newToken: string, newRole: string) => {
    localStorage.setItem('token', newToken);
    localStorage.setItem('role', newRole);
    setToken(newToken);
    setRole(newRole);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    setToken(null);
    setRole(null);
    setActivePage('overview');
  };

  if (!token) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <Layout activePage={activePage} onNavigate={setActivePage} onLogout={handleLogout}>
      {activePage === 'overview' && <Overview token={token} role={role!} />}
      {activePage === 'employees' && <Employees token={token} role={role!} />}
      {activePage === 'schools' && <Schools token={token} role={role!} />}
      {activePage === 'leads' && <Leads token={token} role={role!} onNavigate={setActivePage} />}
      {activePage === 'follow-ups' && <FollowUps token={token} role={role!} />}
      {activePage === 'meetings' && <Meetings token={token} role={role!} />}
      {activePage === 'home-visits' && <HomeVisits token={token} role={role!} />}
      {activePage === 'college-visits' && <CollegeVisits token={token} role={role!} />}
      {activePage === 'applications' && <Applications token={token} role={role!} />}
      {activePage === 'reports' && <Reports token={token} role={role!} />}
      {activePage === 'bulk-import' && <BulkImport token={token} role={role!} />}
      {activePage !== 'overview' &&
        activePage !== 'employees' &&
        activePage !== 'schools' &&
        activePage !== 'leads' &&
        activePage !== 'follow-ups' &&
        activePage !== 'meetings' &&
        activePage !== 'home-visits' &&
        activePage !== 'college-visits' &&
        activePage !== 'applications' &&
        activePage !== 'reports' &&
        activePage !== 'bulk-import' && <ComingSoon page={PAGE_TITLES[activePage]} />}
    </Layout>
  );
}
