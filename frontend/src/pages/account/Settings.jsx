import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  PanelLeft,
  UserCog,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import { changePassword } from '../../services/auth';

const readBooleanSetting = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw) !== false;
  } catch {
    return fallback;
  }
};

export default function Settings() {
  const user = useOutletContext();

  const [realtimeNotifs, setRealtimeNotifs] = useState(() =>
    readBooleanSetting('al:realtime_notifications', true)
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    readBooleanSetting('al:collapsed', false)
  );

  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [showPasswords, setShowPasswords] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleToggleRealtime = () => {
    const next = !realtimeNotifs;
    setRealtimeNotifs(next);
    try {
      localStorage.setItem('al:realtime_notifications', JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
    if (next) {
      window.dispatchEvent(new CustomEvent('notifications:refresh'));
    }
    setNotice(
      next
        ? 'Real-time notification polling enabled (every 15 seconds).'
        : 'Real-time notification polling paused.'
    );
    setError('');
  };

  const handleToggleSidebar = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem('al:collapsed', JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
    window.dispatchEvent(
      new CustomEvent('layout:collapsed-changed', { detail: next })
    );
    setNotice(
      next
        ? 'Compact sidebar layout enabled.'
        : 'Expanded sidebar layout enabled.'
    );
    setError('');
  };

  const handlePasswordChange = (event) => {
    const { name, value } = event.target;
    setPasswordForm((prev) => ({ ...prev, [name]: value }));
    if (error) setError('');
    if (notice) setNotice('');
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');

    if (
      !passwordForm.current_password ||
      !passwordForm.new_password ||
      !passwordForm.confirm_password
    ) {
      setError('All password fields are required.');
      return;
    }

    if (passwordForm.new_password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (passwordForm.new_password !== passwordForm.confirm_password) {
      setError('New password and confirmation do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const result = await changePassword(passwordForm);
      setPasswordForm({
        current_password: '',
        new_password: '',
        confirm_password: '',
      });
      setNotice(result?.message || 'Password updated successfully.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6 p-5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Account
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Settings
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            Manage workspace preferences, notification polling, and password
            security.
          </p>
        </div>

        <Link
          to="/profile"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <UserCog className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Edit Profile
        </Link>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {/* Workspace Preferences */}
      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Workspace Preferences
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Signed in as <span className="font-medium">{user?.email}</span>
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-slate-900">
                Real-time notifications
              </p>
              <p className="text-xs text-slate-500">
                Automatically refresh alerts every 15 seconds and on window focus.
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={realtimeNotifs}
            onClick={handleToggleRealtime}
            className={[
              'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2',
              realtimeNotifs ? 'bg-emerald-600' : 'bg-slate-300',
            ].join(' ')}
          >
            <span
              className={[
                'inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
                realtimeNotifs ? 'translate-x-5' : 'translate-x-0',
              ].join(' ')}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-700">
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-slate-900">
                Compact navigation sidebar
              </p>
              <p className="text-xs text-slate-500">
                Collapse the desktop sidebar to icons only (shortcut: Ctrl+B).
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sidebarCollapsed}
            onClick={handleToggleSidebar}
            className={[
              'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2',
              sidebarCollapsed ? 'bg-emerald-600' : 'bg-slate-300',
            ].join(' ')}
          >
            <span
              className={[
                'inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
                sidebarCollapsed ? 'translate-x-5' : 'translate-x-0',
              ].join(' ')}
            />
          </button>
        </div>
      </div>

      {/* Change Password */}
      <form
        onSubmit={handlePasswordSubmit}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Change Password
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Use at least 8 characters with letters and numbers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            {showPasswords ? (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                Hide
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Show
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="current-password"
              className="block text-xs font-medium text-slate-700"
            >
              Current Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="current-password"
                name="current_password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                disabled={isUpdatingPassword}
                value={passwordForm.current_password}
                onChange={handlePasswordChange}
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-medium text-slate-700"
            >
              New Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="new-password"
                name="new_password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={isUpdatingPassword}
                value={passwordForm.new_password}
                onChange={handlePasswordChange}
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-medium text-slate-700"
            >
              Confirm New Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="confirm-password"
                name="confirm_password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={isUpdatingPassword}
                value={passwordForm.confirm_password}
                onChange={handlePasswordChange}
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isUpdatingPassword}
            className="inline-flex h-9 items-center rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
          >
            {isUpdatingPassword ? 'Updating…' : 'Update Password'}
          </button>
        </div>
      </form>
    </section>
  );
}
