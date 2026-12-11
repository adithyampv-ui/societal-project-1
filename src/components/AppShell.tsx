import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  FileSpreadsheet,
  FolderKanban,
  Globe2,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { Role } from '../types/portal.ts';
import { MfaModal } from './MfaModal.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Role[];
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/landowner/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['LANDOWNER'],
  },
  {
    to: '/landowner/add-land',
    label: 'Add Land Details',
    icon: PlusCircle,
    roles: ['LANDOWNER'],
  },
  {
    to: '/landowner/my-lands',
    label: 'My Lands',
    icon: FolderKanban,
    roles: ['LANDOWNER'],
  },
  {
    to: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: [
      'SUPER_ADMIN',
      'ACQUISITION_OFFICER',
      'SURVEY_OFFICER',
      'FINANCE_OFFICER',
      'GRIEVANCE_OFFICER',
    ],
  },
  {
    to: '/map',
    label: 'GIS Corridor Map',
    icon: Globe2,
    roles: [
      'SUPER_ADMIN',
      'ACQUISITION_OFFICER',
      'SURVEY_OFFICER',
      'FINANCE_OFFICER',
      'GRIEVANCE_OFFICER',
      'LANDOWNER',
    ],
  },
  {
    to: '/plots',
    label: 'Plots & Surveys',
    icon: MapPin,
    roles: [
      'SUPER_ADMIN',
      'ACQUISITION_OFFICER',
      'SURVEY_OFFICER',
      'FINANCE_OFFICER',
      'GRIEVANCE_OFFICER',
    ],
  },
  {
    to: '/land-revenue',
    label: 'Land Revenue',
    icon: FileSpreadsheet,
    roles: ['SUPER_ADMIN', 'ACQUISITION_OFFICER', 'FINANCE_OFFICER', 'LANDOWNER'],
  },
  {
    to: '/integrations',
    label: 'Portal Integrations',
    icon: Activity,
    roles: ['SUPER_ADMIN', 'ACQUISITION_OFFICER', 'FINANCE_OFFICER', 'SURVEY_OFFICER'],
  },
  {
    to: '/admin/staff',
    label: 'Manage Staff',
    icon: Users,
    roles: ['SUPER_ADMIN'],
  },
  {
    to: '/audit-logs',
    label: 'Audit & Security',
    icon: ShieldAlert,
    roles: ['SUPER_ADMIN'],
  },
];

export function AppShell({
  title,
  lastSyncedAt,
  onRefresh,
  children,
}: {
  title: string;
  lastSyncedAt?: string;
  onRefresh?: () => void;
  children: ReactNode;
}) {
  const { user, logout, streamConnected, lastEvent } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);

  if (!user) return null;

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100">
      <div className="px-5 h-14 flex items-center justify-between border-b border-slate-800">
        <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          Land Acquisition Portal
        </span>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="md:hidden p-1 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3 text-xs">
        <div className="space-y-0.5">
          <p className="font-semibold text-white truncate">{user.name}</p>
          <p className="text-slate-400 truncate">
            {user.role.replace(/_/g, ' ')}
            {user.districtScope && user.districtScope !== 'ALL' ? ` · ${user.districtScope}` : ''}
          </p>
          {user.aadhaarMasked && (
            <p className="font-mono-tabular text-slate-400">ID {user.aadhaarMasked}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSecurityOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Security
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Sign out"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-800">
          <Link to="/privacy" className="hover:text-white underline">
            Privacy
          </Link>
          <Link to="/terms" className="hover:text-white underline">
            Terms
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="hidden md:block w-64 shrink-0 border-r border-slate-200">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="w-64 h-full">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close overlay"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-slate-900/50"
          />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline">Portal</span>
              <span className="text-slate-400 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-600 whitespace-nowrap shrink-0">
              <span
                className={`w-2 h-2 rounded-full ${
                  streamConnected ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
              />
              {streamConnected ? 'Live Stream' : 'Connecting'}
            </span>
            {lastSyncedAt && (
              <span className="hidden lg:inline font-mono-tabular text-slate-500 whitespace-nowrap shrink-0">
                Updated {new Date(lastSyncedAt).toLocaleTimeString()}
              </span>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            )}
          </div>
        </header>

        {lastEvent && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 sm:px-6 py-2 text-xs text-blue-900 flex items-center justify-between gap-3">
            <span>Live Update: {lastEvent.message}</span>
            <span className="font-mono-tabular text-blue-700 whitespace-nowrap shrink-0">
              {new Date(lastEvent.timestamp).toLocaleTimeString()}
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">{children}</main>
      </div>

      <MfaModal open={securityOpen} onClose={() => setSecurityOpen(false)} />
    </div>
  );
}
