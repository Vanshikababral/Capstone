import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import { getProfile, updateProfile } from '../../services/auth';

const formatRole = (value) =>
  (value || 'User')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function Profile() {
  const outletUser = useOutletContext();
  const [profile, setProfile] = useState(outletUser);
  const [form, setForm] = useState({
    first_name: outletUser?.first_name || '',
    last_name: outletUser?.last_name || '',
    phone_number: outletUser?.phone_number || '',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    getProfile()
      .then((data) => {
        if (!active || !data) return;
        setProfile(data);
        setForm({
          first_name: data.first_name || '',
          last_name: data.last_name || '',
          phone_number: data.phone_number || '',
        });
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (error) setError('');
    if (notice) setNotice('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!form.first_name.trim() || !form.last_name.trim() || !form.phone_number.trim()) {
      setError('First name, last name, and phone number are required.');
      return;
    }

    setIsSaving(true);
    try {
      const result = await updateProfile({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone_number: form.phone_number.trim(),
      });
      if (result?.user) {
        setProfile(result.user);
        setForm({
          first_name: result.user.first_name || '',
          last_name: result.user.last_name || '',
          phone_number: result.user.phone_number || '',
        });
        window.dispatchEvent(
          new CustomEvent('auth:user-updated', { detail: result.user })
        );
      }
      setNotice(result?.message || 'Profile updated successfully.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setIsSaving(false);
    }
  };

  const displayName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
    profile?.email ||
    'User';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6 p-5 sm:p-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
          Account
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          My Profile
        </h1>
        <p className="mt-1 text-[13px] text-slate-600">
          View your assigned role and update your personal contact details.
        </p>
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

      {/* Identity Overview Card */}
      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="inline-flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-slate-900 text-base font-semibold text-white">
            {initials}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-slate-900">
              {displayName}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 break-all text-sm text-slate-600">
              <Mail className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {profile?.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {formatRole(profile?.role)}
          </span>
          <span
            className={[
              'inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium',
              profile?.is_profile_complete
                ? 'border-slate-200 bg-slate-100 text-slate-700'
                : 'border-amber-200 bg-amber-50 text-amber-700',
            ].join(' ')}
          >
            {profile?.is_profile_complete
              ? 'Profile complete'
              : 'Profile incomplete'}
          </span>
        </div>
      </div>

      {/* Edit Profile Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="border-b border-slate-200 pb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Personal Details
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Changes update your account immediately across the workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-first-name"
              className="block text-xs font-medium text-slate-700"
            >
              First Name
            </label>
            <div className="relative mt-1.5">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="profile-first-name"
                name="first_name"
                type="text"
                disabled={isLoading || isSaving}
                value={form.first_name}
                onChange={handleChange}
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-last-name"
              className="block text-xs font-medium text-slate-700"
            >
              Last Name
            </label>
            <div className="relative mt-1.5">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="profile-last-name"
                name="last_name"
                type="text"
                disabled={isLoading || isSaving}
                value={form.last_name}
                onChange={handleChange}
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-phone"
              className="block text-xs font-medium text-slate-700"
            >
              Phone Number
            </label>
            <div className="relative mt-1.5">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="profile-phone"
                name="phone_number"
                type="tel"
                maxLength={15}
                disabled={isLoading || isSaving}
                value={form.phone_number}
                onChange={handleChange}
                placeholder="Enter contact number"
                className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="block text-xs font-medium text-slate-700"
            >
              Email Address (read-only)
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="profile-email"
                type="email"
                readOnly
                disabled
                value={profile?.email || ''}
                className="h-10 w-full cursor-not-allowed rounded-md border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-500"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isLoading || isSaving}
            className="inline-flex h-9 items-center rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
          >
            {isSaving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </section>
  );
}
