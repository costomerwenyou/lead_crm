import React, { useEffect, useState } from 'react';
import type { Page } from '../App';

interface NavItem {
  id: Page;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  managerOnly?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

function Icon({ d, className = 'h-5 w-5 flex-shrink-0' }: { d: string; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

const buildGroups = (pendingFollowUps: number, pendingRequests: number): NavGroup[] => [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      {
        id: 'overview',
        label: 'Overview',
        icon: (
          <Icon d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
        ),
      },
      {
        id: 'pipeline',
        label: 'Admission Pipeline',
        icon: (
          <Icon d="M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v12.75c0 .621.504 1.125 1.125 1.125z" />
        ),
      },
    ],
  },
  {
    id: 'enquiries',
    label: 'Leads & Field',
    items: [
      {
        id: 'leads',
        label: 'Leads',
        icon: (
          <Icon d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
        ),
      },
      {
        id: 'follow-ups',
        label: 'Follow-ups & Calendar',
        badge: pendingFollowUps > 0 ? pendingFollowUps : undefined,
        icon: (
          <Icon d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
        ),
      },
      {
        id: 'meetings',
        label: 'Meetings',
        icon: (
          <Icon d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0z" />
        ),
      },
      {
        id: 'home-visits',
        label: 'Home Visits',
        icon: (
          <Icon d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75" />
        ),
      },
      {
        id: 'college-visits',
        label: 'School Visits',
        icon: (
          <Icon d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18" />
        ),
      },
    ],
  },
  {
    id: 'admissions',
    label: 'Admissions & Fees',
    items: [
      {
        id: 'applications',
        label: 'Applications',
        badge: pendingRequests > 0 ? pendingRequests : undefined,
        icon: (
          <Icon d="M3.75 9.776c.112-.017.227-.026.344-.026h15.812c.117 0 .232.009.344.026m-16.5 0a2.25 2.25 0 00-1.883 2.542l.857 6a2.25 2.25 0 002.227 1.932H19.05a2.25 2.25 0 002.227-1.932l.857-6a2.25 2.25 0 00-1.883-2.542m-16.5 0V6A2.25 2.25 0 016 3.75h3.879a1.5 1.5 0 011.06.44l2.122 2.12a1.5 1.5 0 001.06.44H18A2.25 2.25 0 0120.25 9v.776" />
        ),
      },
      /* Fee Tracking section commented out so it can be updated later
      {
        id: 'fees',
        label: 'Fee Tracking',
        icon: (
          <Icon d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
        ),
      },
      */
    ],
  },
  {
    id: 'management',
    label: 'Reports & Admin',
    items: [
      {
        id: 'reports',
        label: 'Reports & Exports',
        icon: (
          <Icon d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
        ),
      },
      {
        id: 'bulk-import',
        label: 'Bulk Import',
        managerOnly: true,
        icon: (
          <Icon d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
        ),
      },
      {
        id: 'employees',
        label: 'Employees',
        managerOnly: true,
        icon: (
          <Icon d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0z" />
        ),
      },
      {
        id: 'schools',
        label: 'Schools',
        icon: (
          <Icon d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814" />
        ),
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: (
          <Icon d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
        ),
      },
    ],
  },
];

interface SidebarProps {
  activePage: Page;
  role: string;
  onNavigate: (page: Page) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingFollowUps?: number;
  pendingRequests?: number;
}

export default function Sidebar({
  activePage,
  role,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  pendingFollowUps = 0,
  pendingRequests = 0,
}: SidebarProps): React.JSX.Element {
  const isManager = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const groups = buildGroups(pendingFollowUps, pendingRequests)
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => !item.managerOnly || isManager),
    }))
    .filter((g) => g.items.length > 0);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    workspace: true,
    enquiries: true,
    admissions: true,
    management: true,
  });

  // Automatically expand the group containing the active page
  useEffect(() => {
    const owner = groups.find((g) => g.items.some((i) => i.id === activePage));
    if (owner) {
      setOpenGroups((prev) => ({ ...prev, [owner.id]: true }));
    }
  }, [activePage]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelect = (page: Page) => {
    onNavigate(page);
    onCloseMobile();
  };

  const content = (isMobileDrawer: boolean) => {
    const isRail = !isMobileDrawer && collapsed;
    return (
      <div className="flex h-full flex-col bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-200">
        {/* Brand + Collapse button */}
        <div
          className={`flex h-16 flex-shrink-0 items-center border-b border-slate-800/80 ${isRail ? 'justify-center px-2' : 'justify-between px-4'
            }`}
        >
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-bold text-white shadow-md shadow-blue-950/50">
              WY
            </div>
            {!isRail && (
              <div className="leading-tight">
                <p className="text-sm font-semibold tracking-tight text-white">We&amp;You CRM</p>
                <p className="text-[11px] font-medium text-slate-400">Admissions Hub</p>
              </div>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <Icon d="M6 18L18 6M6 6l12 12" className="h-5 w-5" />
            </button>
          ) : (
            !isRail && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <Icon d="M18.75 19.5l-7.5-7.5 7.5-7.5m-6 15L5.25 12l7.5-7.5" className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Navigation groups */}
        <nav className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
          {groups.map((group, index) => {
            const isOpen = openGroups[group.id] ?? true;
            return (
              <div
                key={group.id}
                className={
                  index > 0 && !isMobileDrawer && !isRail ? 'border-t border-slate-800/80 pt-3' : ''
                }
              >
                {!isRail ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="mb-1.5 flex w-full items-center justify-between px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
                  >
                    <span>{group.label}</span>
                    <svg
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${isOpen ? 'rotate-0' : '-rotate-90'
                        }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                    </svg>
                  </button>
                ) : (
                  <div className="my-2 border-t border-slate-800/80" />
                )}

                {(isRail || isOpen) && (
                  <ul className="space-y-1">
                    {group.items.map((item) => {
                      const isActive = activePage === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSelect(item.id)}
                            title={isRail ? item.label : undefined}
                            className={`group relative flex w-full items-center rounded-xl text-sm font-medium transition-all ${isRail ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2'
                              } ${isActive
                                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm shadow-blue-950/60'
                                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                              }`}
                          >
                            {item.icon}
                            {!isRail && <span className="flex-1 truncate text-left">{item.label}</span>}
                            {!isRail && item.badge !== undefined && (
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-amber-500/20 text-amber-300'
                                  }`}
                              >
                                {item.badge}
                              </span>
                            )}
                            {isRail && item.badge !== undefined && (
                              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom expand control when collapsed */}
        {isRail && (
          <div className="border-t border-slate-800/80 p-2.5">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="flex w-full items-center justify-center rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <Icon d="M11.25 4.5l7.5 7.5-7.5 7.5m-6-15l7.5 7.5-7.5 7.5" className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop rail / sidebar */}
      <aside
        className={`hidden flex-shrink-0 transition-all duration-200 lg:block ${collapsed ? 'w-[72px]' : 'w-64'
          }`}
      >
        {content(false)}
      </aside>

      {/* Mobile & tablet slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] shadow-2xl">{content(true)}</aside>
        </div>
      )}
    </>
  );
}
