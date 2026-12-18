import React from 'react';
import type { Page } from '../App';
import Sidebar from './Sidebar';
import Header from './Header';
import { PAGE_TITLES } from '../App';

interface LayoutProps {
  activePage: Page;
  onNavigate: (page: Page) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export default function Layout({
  activePage,
  onNavigate,
  onLogout,
  children,
}: LayoutProps): React.JSX.Element {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 font-sans">
      <Sidebar activePage={activePage} onNavigate={onNavigate} />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header title={PAGE_TITLES[activePage]} onLogout={onLogout} />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
