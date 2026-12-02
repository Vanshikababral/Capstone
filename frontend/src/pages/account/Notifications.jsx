import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { AlertCircle, Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import {
  getNotifications,
  readSeenNotificationIds,
  writeSeenNotificationIds,
} from '../../services/auth';

const TONE_DOT = {
  amber: 'bg-amber-500',
  red: 'bg-red-600',
  emerald: 'bg-emerald-600',
};

const formatDateTime = (iso) => {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

export default function Notifications() {
  const user = useOutletContext();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [seenIds, setSeenIds] = useState(() => readSeenNotificationIds(user?.id));
  const [filter, setFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await getNotifications();
      setItems(Array.isArray(data?.notifications) ? data.notifications : []);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getNotifications()
      .then((data) => {
        if (active) {
          setItems(Array.isArray(data?.notifications) ? data.notifications : []);
        }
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

  const unreadCount = useMemo(
    () => items.filter((item) => !seenIds.includes(item.id)).length,
    [items, seenIds]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'UNREAD') {
      return items.filter((item) => !seenIds.includes(item.id));
    }
    return items;
  }, [items, seenIds, filter]);

  const markIdsRead = (ids) => {
    const merged = Array.from(new Set([...seenIds, ...ids]));
    setSeenIds(merged);
    writeSeenNotificationIds(user?.id, merged);
    window.dispatchEvent(new CustomEvent('notifications:refresh'));
  };

  const handleOpen = (item) => {
    markIdsRead([item.id]);
    if (item.to) navigate(item.to);
  };

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6 p-5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Activity Center
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Notifications
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            Real-time compliance, document processing, and access alerts for your
            role.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 ? (
            <button
              type="button"
              onClick={() => markIdsRead(items.map((item) => item.id))}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <CheckCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Mark all read
            </button>
          ) : null}
          <button
            type="button"
            onClick={loadNotifications}
            disabled={isLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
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

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span className="text-sm font-semibold text-slate-800">
              Recent Alerts
            </span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
              {unreadCount} unread
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={[
                'rounded px-2.5 py-1',
                filter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600',
              ].join(' ')}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('UNREAD')}
              className={[
                'rounded px-2.5 py-1',
                filter === 'UNREAD'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600',
              ].join(' ')}
            >
              Unread ({unreadCount})
            </button>
          </div>
        </div>

        {isLoading ? (
          <p className="p-6 text-sm text-slate-600">Loading notifications…</p>
        ) : visibleItems.length === 0 ? (
          <p className="p-6 text-sm text-slate-600">
            {filter === 'UNREAD'
              ? 'You are all caught up — no unread notifications.'
              : 'No recent notifications found.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {visibleItems.map((item) => {
              const isUnread = !seenIds.includes(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleOpen(item)}
                    className={[
                      'flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-slate-50',
                      isUnread ? 'bg-emerald-50/30' : '',
                    ].join(' ')}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                          TONE_DOT[item.tone] || 'bg-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                    <span className="flex-shrink-0 text-xs text-slate-400">
                      {formatDateTime(item.timestamp)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
