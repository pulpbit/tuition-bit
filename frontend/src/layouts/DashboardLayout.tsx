import { useEffect, useState } from 'react';
import { UserButton, useUser, useAuth } from '@clerk/clerk-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, Wallet, CalendarCheck, BellRing,
  Menu, X, GraduationCap, MessageSquare, Shield, UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { API_URL } from '../lib/api';
import { useAdminAccess } from '../lib/admin';
import FeedbackButton from '../components/FeedbackButton';

interface NavItem {
  name: string;
  path: string;
  icon: LucideIcon;
  description: string;
}

const navItems: NavItem[] = [
  { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, description: 'Overview' },
  { name: 'Students', path: '/students', icon: Users, description: 'Enrollments' },
  { name: 'Fees', path: '/fees', icon: Wallet, description: 'Payments' },
  { name: 'Attendance', path: '/attendance', icon: CalendarCheck, description: 'Daily' },
  { name: 'Reminders', path: '/reminders', icon: BellRing, description: 'WhatsApp' },
];

const adminNavItems: NavItem[] = [
  { name: 'Admin', path: '/admin', icon: Shield, description: 'Platform overview' },
  { name: 'Teachers', path: '/admin/tutors', icon: UsersRound, description: 'All tutors' },
  { name: 'Feedback', path: '/admin/feedback', icon: MessageSquare, description: 'Admin inbox' },
];

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
        <GraduationCap className="h-5 w-5 text-white" strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="font-display text-lg leading-none font-extrabold tracking-tight text-white">
          Tuition<span className="text-brand-400">Bit</span>
        </span>
      )}
    </div>
  );
}

export default function DashboardLayout() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const { isAdmin } = useAdminAccess();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingReminders, setPendingReminders] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const token = await getToken();
        const remindersRes = await fetch(`${API_URL}/api/reminders`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (remindersRes.ok) {
          const data = await remindersRes.json();
          if (!cancelled) setPendingReminders(data.length);
        }
      } catch (err) {
        console.error(err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken, location.pathname]);

  const allItems = isAdmin ? [...navItems, ...adminNavItems] : navItems;
  const active = [...allItems]
    .sort((a, b) => b.path.length - a.path.length)
    .find((item) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`));

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
      isActive
        ? 'bg-white/10 text-white shadow-sm ring-1 ring-white/10'
        : 'text-ink-300 hover:bg-white/5 hover:text-white'
    }`;

  const renderLink = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <NavLink key={item.path} to={item.path} end={item.path === '/admin'} className={navLinkClass}>
        {({ isActive }) => (
          <>
            {isActive && (
              <span className="absolute top-1/2 -left-4 h-6 w-1 -translate-y-1/2 rounded-r-full bg-brand-400" />
            )}
            <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-brand-400' : ''}`} />
            <span className="flex-1">{item.name}</span>
            {item.name === 'Reminders' && pendingReminders > 0 && (
              <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                {pendingReminders}
              </span>
            )}
          </>
        )}
      </NavLink>
    );
  };

  return (
    <div className="min-h-screen bg-ink-100 lg:flex">
      {/* ---------- Desktop sidebar ---------- */}
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col bg-ink-950 lg:flex">
        <div className="flex h-16 items-center border-b border-white/10 px-6">
          <Brand />
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-6">
          <p className="px-3 pb-3 text-[11px] font-semibold tracking-wider text-ink-400 uppercase">
            Menu
          </p>
          {navItems.map(renderLink)}

          {isAdmin && (
            <>
              <p className="px-3 pt-5 pb-3 text-[11px] font-semibold tracking-wider text-brand-400 uppercase">
                Admin
              </p>
              {adminNavItems.map(renderLink)}
            </>
          )}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <UserButton afterSignOutUrl="/" />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold text-white">
                {user?.firstName || user?.lastName ? `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() : 'Tutor'}
              </span>
              <span className="truncate text-xs text-ink-400">{user?.primaryEmailAddress?.emailAddress}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* ---------- Mobile drawer ---------- */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-ink-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-ink-950 transition-transform duration-300 ease-out lg:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-6">
          <Brand />
          <button onClick={() => setSidebarOpen(false)} className="rounded-lg p-1.5 text-ink-400 hover:bg-white/10 hover:text-white" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-6">
          {navItems.map(renderLink)}
          {isAdmin && (
            <>
              <p className="px-3 pt-5 pb-3 text-[11px] font-semibold tracking-wider text-brand-400 uppercase">
                Admin
              </p>
              {adminNavItems.map(renderLink)}
            </>
          )}
        </nav>
      </aside>

      {/* ---------- Main column ---------- */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-ink-200 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <button
            onClick={() => setSidebarOpen(true)}
            className="btn-icon lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold text-ink-900">
              {active?.name ?? 'Tuition Bit'}
            </h1>
            <p className="hidden text-xs text-ink-500 sm:block">{active?.description}</p>
          </div>

          {isAdmin && (
            <NavLink
              to="/admin"
              end
              className="btn-icon"
              aria-label="Admin panel"
            >
              <Shield className="h-5 w-5" />
            </NavLink>
          )}

          <NavLink
            to="/reminders"
            className="btn-icon relative"
            aria-label={`Pending reminders${pendingReminders ? `: ${pendingReminders}` : ''}`}
          >
            <BellRing className="h-5 w-5" />
            {pendingReminders > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-ink-950 ring-2 ring-white">
                {pendingReminders > 9 ? '9+' : pendingReminders}
              </span>
            )}
          </NavLink>

          <div className="lg:hidden">
            <UserButton afterSignOutUrl="/" />
          </div>
        </header>

        <main className="flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          <Outlet />
        </main>

        {/* ---------- Mobile bottom tabs ---------- */}
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
          <div className="grid grid-cols-5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className="relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition-colors"
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${
                          isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-400'
                        }`}
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className={isActive ? 'text-brand-700' : 'text-ink-500'}>{item.name}</span>
                      {item.name === 'Reminders' && pendingReminders > 0 && (
                        <span className="absolute top-1.5 right-[22%] h-1.5 w-1.5 rounded-full bg-amber-400" />
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>

        <FeedbackButton />
      </div>
    </div>
  );
}
