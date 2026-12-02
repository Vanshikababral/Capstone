import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Menu,
  User,
  ChevronDown,
  ShieldCheck,
  Search,
  LogOut,
  Settings,
} from 'lucide-react';
import { ROLE_HOME } from '../roleAccess';
import {
  getNotifications,
  readSeenNotificationIds,
  writeSeenNotificationIds,
} from '../services/auth';

const POLL_INTERVAL_MS = 15000;

/* ------------------------------------------------------------------ */
/*  Route → Title map (fallback when `title` prop is omitted)         */
/* ------------------------------------------------------------------ */
const ROUTE_TITLES = {
  'super-admin': 'Super Admin Dashboard',
  dashboard: 'Dashboard',
  bids: 'Bids',
  verification: 'Verification Queue',
  compliance: 'Compliance Rules',
  analytics: 'Analytics',
  documents: 'Document Vault',
  vendors: 'Vendors',
  profile: 'Profile',
  settings: 'Settings',
  notifications: 'Notifications',
};

const formatRelativeTime = (iso) => {
  if (!iso) return 'Just now';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 60000) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};

const isRealtimeEnabled = () => {
  try {
    const saved = localStorage.getItem('al:realtime_notifications');
    return saved === null ? true : JSON.parse(saved) !== false;
  } catch {
    return true;
  }
};

const deriveTitleFromPath = (pathname) => {
  const seg = pathname.split('/').filter(Boolean)[0];
  if (!seg) return 'Dashboard';
  return (
    ROUTE_TITLES[seg] ??
    seg.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
};

/* ------------------------------------------------------------------ */
/*  Tone mapping for notification indicator colors                    */
/* ------------------------------------------------------------------ */
const TONE_DOT = {
  amber: 'bg-amber-500',
  red: 'bg-red-600',
  emerald: 'bg-emerald-600',
};

/* ------------------------------------------------------------------ */
/*  Reusable outside-click hook                                       */
/* ------------------------------------------------------------------ */
const useOutsideClick = (ref, handler, enabled = true) => {
  useEffect(() => {
    if (!enabled) return;
    const listener = (event) => {
      const el = ref.current;
      if (!el || el.contains(event.target)) return;
      handler(event);
    };
    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);
    return () => {
      document.removeEventListener('mousedown', listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [ref, handler, enabled]);
};

/* ------------------------------------------------------------------ */
/*  Navbar                                                            */
/* ------------------------------------------------------------------ */
export default function Navbar({ onMobileMenuToggle, onSignOut, title, user }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [seenIds, setSeenIds] = useState(() => readSeenNotificationIds(user?.id));
  const [notifLoading, setNotifLoading] = useState(false);

  const notifRef = useRef(null);
  const userRef = useRef(null);

  const fetchLiveNotifications = useCallback(() => {
    return getNotifications()
      .then((data) => {
        if (Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
        }
      })
      .catch(() => {
        // Keep existing notifications if polling fails transiently.
      });
  }, []);

  useEffect(() => {
    let active = true;
    if (!user?.id) return undefined;

    getNotifications()
      .then((data) => {
        if (active && Array.isArray(data?.notifications)) {
          setNotifications(data.notifications);
        }
      })
      .catch(() => {});

    const pollIfEnabled = () => {
      if (isRealtimeEnabled()) fetchLiveNotifications();
    };

    const intervalId = window.setInterval(pollIfEnabled, POLL_INTERVAL_MS);
    const handleFocus = () => pollIfEnabled();
    const handleSync = () => {
      setSeenIds(readSeenNotificationIds(user?.id));
      fetchLiveNotifications();
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('notifications:refresh', handleSync);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('notifications:refresh', handleSync);
    };
  }, [user?.id, pathname, fetchLiveNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !seenIds.includes(item.id)).length,
    [notifications, seenIds]
  );

  const markAsRead = useCallback(
    (idsToAdd) => {
      setSeenIds((prev) => {
        const merged = Array.from(new Set([...prev, ...idsToAdd]));
        writeSeenNotificationIds(user?.id, merged);
        return merged;
      });
    },
    [user?.id]
  );

  const resolvedTitle = useMemo(
    () => title ?? deriveTitleFromPath(pathname),
    [title, pathname]
  );
  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
    user?.email ||
    'Account';
  const displayRole = (user?.role || 'User')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const closeAll = useCallback(() => {
    setNotifOpen(false);
    setUserOpen(false);
  }, []);

  useOutsideClick(notifRef, () => setNotifOpen(false), notifOpen);
  useOutsideClick(userRef, () => setUserOpen(false), userOpen);

  /* Esc closes any open dropdown */
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') closeAll();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closeAll]);

  const toggleNotifications = () => {
    setUserOpen(false);
    setNotifOpen((prev) => {
      const next = !prev;
      if (next) {
        setNotifLoading(true);
        fetchLiveNotifications().finally(() => setNotifLoading(false));
      }
      return next;
    });
  };

  const toggleUserMenu = () => {
    setNotifOpen(false);
    setUserOpen((prev) => !prev);
  };

  const handleNotificationClick = (item) => {
    markAsRead([item.id]);
    setNotifOpen(false);
    if (item.to) navigate(item.to);
  };

  const handleMarkAllRead = () => {
    markAsRead(notifications.map((item) => item.id));
  };

  return (
    <header
      role="banner"
      className="sticky top-0 z-30 flex h-16 w-full items-center gap-3 border-b border-slate-300 bg-white px-3 shadow-sm sm:px-5 lg:px-7"
    >
      {/* ---------- Left: mobile menu + brand + title ---------- */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {typeof onMobileMenuToggle === 'function' && (
          <button
            type="button"
            onClick={onMobileMenuToggle}
            aria-label="Open navigation menu"
            aria-controls="app-sidebar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-50 hover:text-emerald-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        <Link
          to={ROLE_HOME[user?.role] || '/dashboard'}
          className="flex items-center gap-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          aria-label="BidSentinel home"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-emerald-700 text-white">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="text-sm font-semibold tracking-tight text-slate-900">
              BidSentinel
            </span>
            <span className="text-[10.5px] font-medium uppercase tracking-wider text-slate-500">
              GeM Compliance
            </span>
          </span>
        </Link>

        <span
          className="mx-1 hidden h-6 w-px bg-slate-200 md:inline-block"
          aria-hidden="true"
        />

        <h1 className="hidden truncate text-sm font-semibold text-slate-700 md:block">
          {resolvedTitle}
        </h1>
      </div>

      {/* ---------- Center: search ---------- */}
      <div className="hidden max-w-md flex-1 items-center lg:flex">
        <label htmlFor="navbar-search" className="sr-only">
          Search bids, vendors, documents
        </label>
        <div className="relative w-full">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
            <Search className="h-4 w-4" aria-hidden="true" />
          </span>
          <input
            id="navbar-search"
            type="search"
            autoComplete="off"
            placeholder="Search bids, tenders, documents..."
            className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-12 text-sm text-slate-800 placeholder:text-slate-500 transition-colors focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          <kbd className="pointer-events-none absolute inset-y-0 right-2 my-auto flex h-5 items-center rounded border border-slate-200 bg-white px-1.5 font-mono text-[10px] font-medium text-slate-500">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* ---------- Right: notifications + user ---------- */}
      <div className="flex items-center gap-1 sm:gap-2">
        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={toggleNotifications}
            aria-haspopup="menu"
            aria-expanded={notifOpen}
            aria-controls="navbar-notifications"
            aria-label={`Notifications, ${unreadCount} unread`}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-emerald-800 transition-colors hover:bg-emerald-50 hover:text-emerald-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-white"
                aria-hidden="true"
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div
              id="navbar-notifications"
              role="menu"
              aria-label="Notifications"
              className="absolute right-0 mt-2 w-80 origin-top-right overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg focus:outline-none"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Notifications
                </span>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-medium text-emerald-700 hover:underline"
                    >
                      Mark all read
                    </button>
                  ) : null}
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-600">
                    {unreadCount} unread
                  </span>
                </div>
              </div>

              {notifLoading && notifications.length === 0 ? (
                <p className="px-3 py-5 text-center text-xs text-slate-500">
                  Loading live notifications…
                </p>
              ) : notifications.length === 0 ? (
                <p className="px-3 py-5 text-center text-xs text-slate-500">
                  No recent activity notifications.
                </p>
              ) : (
                <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.map((item) => {
                    const isUnread = !seenIds.includes(item.id);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleNotificationClick(item)}
                          className={[
                            'flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none',
                            isUnread ? 'bg-emerald-50/30' : '',
                          ].join(' ')}
                        >
                          <span
                            className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${
                              TONE_DOT[item.tone] ?? 'bg-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-slate-800">
                              {item.title}
                            </span>
                            <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">
                              {item.detail}
                            </span>
                          </span>
                          <span className="flex-shrink-0 text-[10.5px] text-slate-400">
                            {formatRelativeTime(item.timestamp)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    navigate('/notifications');
                  }}
                  className="text-[12px] font-semibold text-emerald-600 transition-colors hover:text-emerald-700 focus:outline-none focus-visible:underline"
                >
                  View all notifications
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User menu */}
        <div className="relative" ref={userRef}>
          <button
            type="button"
            onClick={toggleUserMenu}
            aria-haspopup="menu"
            aria-expanded={userOpen}
            aria-controls="navbar-user-menu"
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white py-1 pl-1 pr-2 text-left transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white"
              aria-hidden="true"
            >
              {initials}
            </span>
            <span className="hidden flex-col leading-tight sm:flex">
              <span className="max-w-[140px] truncate text-[12px] font-semibold text-slate-800">
                {displayName}
              </span>
              <span className="max-w-[140px] truncate text-[10.5px] text-slate-500">
                {displayRole}
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 flex-shrink-0 text-slate-400 transition-transform ${
                userOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {userOpen && (
            <div
              id="navbar-user-menu"
              role="menu"
              aria-label="User menu"
              className="absolute right-0 mt-2 w-64 origin-top-right overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg focus:outline-none"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 px-3 py-3">
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-[12px] font-semibold text-white"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-[13px] font-semibold text-slate-800">
                    {displayName}
                  </span>
                  <span className="truncate text-[11px] text-slate-500">
                    {displayRole}
                  </span>
                </span>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserOpen(false);
                    navigate('/profile');
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-slate-700 transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                >
                  <User
                    className="h-4 w-4 flex-shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  Profile
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserOpen(false);
                    navigate('/settings');
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-slate-700 transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                >
                  <Settings
                    className="h-4 w-4 flex-shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  Settings
                </button>
              </div>

              <div className="border-t border-slate-100 py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={onSignOut}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-red-600 transition-colors hover:bg-red-50 focus:bg-red-50 focus:outline-none"
                >
                  <LogOut
                    className="h-4 w-4 flex-shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}