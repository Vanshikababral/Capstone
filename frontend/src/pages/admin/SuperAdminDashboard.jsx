import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock3,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import {
  decideRoleRequest,
  getAdminUsers,
  getPendingRoleRequests,
  updateAdminUser,
} from '../../services/auth';

const ROLE_OPTIONS = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'TENDER_MANAGER', label: 'Tender Manager' },
  { value: 'BIDDER', label: 'Bidder' },
  { value: 'REVIEWER', label: 'Reviewer' },
];

const REQUEST_STATUS_STYLES = {
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  PENDING: 'border-amber-200 bg-amber-50 text-amber-700',
  REJECTED: 'border-red-200 bg-red-50 text-red-700',
};

const formatRoleLabel = (role) =>
  (role || 'Unknown')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatFullName = (user) =>
  [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
  'Name not provided';

export default function SuperAdminDashboard() {
  const currentUser = useOutletContext();

  const [summary, setSummary] = useState({
    total_users: 0,
    active_users: 0,
    inactive_users: 0,
    pending_requests: 0,
    approved_requests: 0,
    rejected_requests: 0,
    admin_count: 0,
  });
  const [users, setUsers] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actingRequestId, setActingRequestId] = useState(null);
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const applyDashboardResponses = useCallback(
    ([usersResponse, requestsResponse]) => {
      if (usersResponse?.summary) setSummary(usersResponse.summary);
      setUsers(usersResponse?.users || []);
      setPendingRequests(requestsResponse?.requests || []);
    },
    []
  );

  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const responses = await Promise.all([
        getAdminUsers(),
        getPendingRoleRequests(),
      ]);
      applyDashboardResponses(responses);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setIsLoading(false);
    }
  }, [applyDashboardResponses]);

  useEffect(() => {
    let active = true;

    Promise.all([getAdminUsers(), getPendingRoleRequests()])
      .then((responses) => {
        if (active) applyDashboardResponses(responses);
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
  }, [applyDashboardResponses]);

  const handleRequestDecision = async (requestItem, decision) => {
    setActingRequestId(requestItem.id);
    setError('');
    setNotice('');
    try {
      const result = await decideRoleRequest(requestItem.id, decision);
      setNotice(result.message);
      await loadDashboardData();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setActingRequestId(null);
    }
  };

  const handleUserUpdate = async (targetUser, payload) => {
    setUpdatingUserId(targetUser.id);
    setError('');
    setNotice('');
    try {
      const result = await updateAdminUser(targetUser.id, payload);
      setNotice(result.message);
      await loadDashboardData();
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setUpdatingUserId(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.is_active) return false;
      if (statusFilter === 'INACTIVE' && u.is_active) return false;
      if (!query) return true;
      const fullName = formatFullName(u).toLowerCase();
      return (
        fullName.includes(query) ||
        (u.email || '').toLowerCase().includes(query)
      );
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  if (currentUser?.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

  const statCards = [
    {
      label: 'Total Users',
      value: summary.total_users,
      detail: `${summary.admin_count} admin account${summary.admin_count === 1 ? '' : 's'}`,
      Icon: Users,
      tone: 'bg-slate-100 text-slate-700',
    },
    {
      label: 'Pending Role Requests',
      value: summary.pending_requests,
      detail:
        summary.pending_requests > 0
          ? 'Awaiting Super Admin decision'
          : 'No pending approvals',
      Icon: Clock3,
      tone: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Active Accounts',
      value: summary.active_users,
      detail: `${summary.inactive_users} deactivated`,
      Icon: UserCheck,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Approved Requests',
      value: summary.approved_requests,
      detail: `${summary.rejected_requests} rejected`,
      Icon: ShieldCheck,
      tone: 'bg-emerald-50 text-emerald-700',
    },
  ];

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 p-5 sm:p-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Super Admin
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            User Access &amp; Role Management
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-slate-600">
            Approve or reject pending role requests, assign platform roles, and
            manage account access across BidSentinel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDashboardData}
            disabled={isLoading}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
          <Link
            to="/dashboard"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Compliance Dashboard
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Banners */}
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

      {/* Summary KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map(({ label, value, detail, Icon, tone }) => (
          <div
            key={label}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${tone}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
              {isLoading ? '—' : value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
          </div>
        ))}
      </div>

      {/* Pending Role Requests */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Clock3 className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-800">
              Pending Role Requests
            </h2>
            {!isLoading ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                {pendingRequests.length}
              </span>
            ) : null}
          </div>
          <Link
            to="/admin/role-requests"
            className="text-xs font-medium text-emerald-700 hover:underline"
          >
            Open dedicated requests view
          </Link>
        </div>

        {isLoading ? (
          <p className="p-6 text-sm text-slate-600">
            Loading pending role requests…
          </p>
        ) : pendingRequests.length === 0 ? (
          <p className="p-6 text-sm text-slate-600">
            There are no pending role requests right now.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {pendingRequests.map((requestItem) => {
              const isActing = actingRequestId === requestItem.id;
              return (
                <li
                  key={requestItem.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      {formatFullName(requestItem)}
                    </p>
                    <p className="mt-0.5 break-all text-sm text-slate-600">
                      {requestItem.email}
                      {requestItem.phone_number
                        ? ` · ${requestItem.phone_number}`
                        : ''}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Requested role:{' '}
                      <span className="font-semibold text-slate-700">
                        {formatRoleLabel(requestItem.requested_role)}
                      </span>
                      {' · '}Current role:{' '}
                      {formatRoleLabel(requestItem.role)}
                    </p>
                  </div>

                  <div className="flex flex-shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleRequestDecision(requestItem, 'REJECT')
                      }
                      disabled={Boolean(actingRequestId)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleRequestDecision(requestItem, 'APPROVE')
                      }
                      disabled={Boolean(actingRequestId)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-700 px-3 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {isActing ? 'Saving…' : 'Approve'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* User Access Directory */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-800">
              All Registered Users
            </h2>
            {!isLoading ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {filteredUsers.length}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or email…"
                aria-label="Search users"
                className="h-8 rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter by role"
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">All roles</option>
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by account status"
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active only</option>
              <option value="INACTIVE">Inactive only</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <p className="p-6 text-sm text-slate-600">Loading user directory…</p>
        ) : filteredUsers.length === 0 ? (
          <p className="p-6 text-sm text-slate-600">
            No users match the selected filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Request Status</th>
                  <th className="px-4 py-3">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredUsers.map((userItem) => {
                  const isSelf = userItem.id === currentUser?.id;
                  const isUpdating = updatingUserId === userItem.id;
                  const statusTone =
                    REQUEST_STATUS_STYLES[userItem.role_request_status] ||
                    'border-slate-200 bg-slate-100 text-slate-700';

                  return (
                    <tr key={userItem.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-900">
                            {formatFullName(userItem)}
                          </span>
                          {isSelf ? (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600">
                              You
                            </span>
                          ) : null}
                          {userItem.is_superuser ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-800">
                              Superuser
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div className="break-all">{userItem.email}</div>
                        {userItem.phone_number ? (
                          <div className="text-slate-400">
                            {userItem.phone_number}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={userItem.role}
                          disabled={isSelf || Boolean(updatingUserId)}
                          onChange={(e) =>
                            handleUserUpdate(userItem, { role: e.target.value })
                          }
                          aria-label={`Role for ${userItem.email}`}
                          className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusTone}`}
                        >
                          {formatRoleLabel(userItem.role_request_status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isSelf || Boolean(updatingUserId)}
                          onClick={() =>
                            handleUserUpdate(userItem, {
                              is_active: !userItem.is_active,
                            })
                          }
                          className={[
                            'inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                            userItem.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100',
                          ].join(' ')}
                        >
                          {isUpdating
                            ? 'Saving…'
                            : userItem.is_active
                              ? 'Active · Deactivate'
                              : 'Inactive · Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
