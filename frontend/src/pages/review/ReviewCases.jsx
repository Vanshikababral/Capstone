import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchReviewQueue } from '../../services/dashboard';
import {
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  UserX,
  ShieldAlert,
  FileText,
  ChevronRight,
  X,
  ExternalLink,
  Info,
  Layers,
} from 'lucide-react';

function normalizeReviewCase(item) {
  const id = String(item?.id ?? '');
  return {
    id,
    bidderName: item?.bidderName ?? item?.vendor ?? 'Unknown Bidder',
    bidId: item?.bidId ?? '',
    tenderRef: item?.tenderRef ?? (item?.tender ? String(item.tender) : ''),
    tenderTitle: item?.tenderTitle ?? '',
    requirementName: item?.requirementName ?? 'Compliance Review',
    requirementCategory: item?.requirementCategory ?? 'General',
    flagReason: item?.flagReason ?? item?.reason ?? '',
    priority: item?.priority ?? item?.severity ?? 'medium',
    status: item?.status ?? 'pending',
    assignee: item?.assignee ?? null,
    createdAt: item?.createdAt ?? item?.created_at ?? '',
    updatedAt: item?.updatedAt ?? item?.created_at ?? '',
    dueAt: item?.dueAt ?? '',
    dueToday: Boolean(item?.dueToday),
    resolvedToday: Boolean(item?.resolvedToday),
    confidence: typeof item?.confidence === 'number' ? item.confidence : 0,
    verificationMethod: item?.verificationMethod ?? 'Automated Rule Check',
    evidence: item?.evidence ?? { fileName: '—', fileSize: '', uploadedAt: '' },
    extractedValue: item?.extractedValue ?? '—',
    expectedValue: item?.expectedValue ?? '—',
    mismatchNote: item?.mismatchNote ?? item?.reason ?? '',
    aiExplanation: item?.aiExplanation ?? '',
    recommendedAction: item?.recommendedAction ?? '',
    auditTrail: Array.isArray(item?.auditTrail) ? item.auditTrail : [],
  };
}

/* ================================================================== */
/*  CONFIG MAPS                                                       */
/* ================================================================== */

const PRIORITY_CONFIG = {
  critical: {
    label: 'Critical',
    className: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-600',
  },
  high: {
    label: 'High',
    className: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-amber-500',
  },
  medium: {
    label: 'Medium',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
  },
  low: {
    label: 'Low',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
};

const STATUS_CONFIG = {
  pending: {
    label: 'Pending',
    className: 'bg-slate-100 text-slate-700 border-slate-300',
    Icon: Clock,
  },
  'in-review': {
    label: 'In Review',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    Icon: AlertTriangle,
  },
  resolved: {
    label: 'Resolved',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CheckCircle2,
  },
  escalated: {
    label: 'Escalated',
    className: 'bg-red-50 text-red-700 border-red-200',
    Icon: ShieldAlert,
  },
};

const AUDIT_TONE = {
  info: { iconBg: 'bg-slate-100 text-slate-600', Icon: Info },
  warning: { iconBg: 'bg-amber-50 text-amber-600', Icon: AlertTriangle },
  success: { iconBg: 'bg-emerald-50 text-emerald-600', Icon: CheckCircle2 },
  error: { iconBg: 'bg-red-50 text-red-600', Icon: XCircle },
};

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All Status' },
  { value: 'pending', label: 'Pending' },
  { value: 'in-review', label: 'In Review' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'escalated', label: 'Escalated' },
];

const PRIORITY_FILTER_OPTIONS = [
  { value: 'all', label: 'All Priorities' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

/* ================================================================== */
/*  HELPERS                                                           */
/* ================================================================== */

const cx = (...parts) => parts.filter(Boolean).join(' ');

const getConfidenceBand = (score) => {
  if (score >= 90) return { label: 'High', className: 'text-emerald-600', bar: 'bg-emerald-500' };
  if (score >= 70) return { label: 'Moderate', className: 'text-amber-600', bar: 'bg-amber-500' };
  return { label: 'Low', className: 'text-red-600', bar: 'bg-red-500' };
};

const formatTimestampNow = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())} IST`;
};

/* ================================================================== */
/*  PRIMITIVES                                                        */
/* ================================================================== */

function PriorityBadge({ priority }) {
  const config = PRIORITY_CONFIG[priority] ?? PRIORITY_CONFIG.medium;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider',
        config.className
      )}
    >
      <span
        className={cx('h-1.5 w-1.5 rounded-full', config.dot)}
        aria-hidden="true"
      />
      {config.label}
    </span>
  );
}

function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  const Icon = config.Icon;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider',
        config.className
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {config.label}
    </span>
  );
}

function AssigneeTag({ assignee }) {
  if (!assignee) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-amber-700">
        <UserX className="h-3 w-3" aria-hidden="true" />
        Unassigned
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700">
      <span
        className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[8px] font-semibold text-white"
        aria-hidden="true"
      >
        {assignee.split(' ').map((p) => p[0]).slice(0, 2).join('')}
      </span>
      {assignee}
    </span>
  );
}

function CategoryTag({ category }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
      <Layers className="h-2.5 w-2.5" aria-hidden="true" />
      {category}
    </span>
  );
}

/* ================================================================== */
/*  SUMMARY CARDS                                                     */
/* ================================================================== */

function SummaryCards({ metrics, onRefresh, refreshing }) {
  const cards = [
    {
      id: 'pending',
      label: 'Total Pending',
      value: metrics.pending,
      Icon: Clock,
      tone: 'amber',
    },
    {
      id: 'critical',
      label: 'Critical Priority',
      value: metrics.critical,
      Icon: ShieldAlert,
      tone: 'red',
    },
    {
      id: 'dueToday',
      label: 'Due Today',
      value: metrics.dueToday,
      Icon: AlertTriangle,
      tone: 'amber',
    },
    {
      id: 'resolvedToday',
      label: 'Resolved Today',
      value: metrics.resolvedToday,
      Icon: CheckCircle2,
      tone: 'emerald',
    },
  ];

  const toneIcon = {
    slate: 'bg-slate-100 text-slate-700',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  };

  return (
    <section aria-label="Review queue summary" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-emerald-600">
            Human Review Console
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Review Queue
          </h1>
          <p className="mt-0.5 text-[12.5px] text-slate-600">
            Adjudicate AI-flagged compliance cases and record the human decision
            for audit
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh queue"
          className="inline-flex h-9 flex-shrink-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            className={cx('h-3.5 w-3.5', refreshing ? 'animate-spin' : '')}
            aria-hidden="true"
          />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => {
          const CardIcon = card.Icon;
          return (
            <li
              key={card.id}
              className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </span>
                <span
                  className={cx(
                    'inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md',
                    toneIcon[card.tone]
                  )}
                  aria-hidden="true"
                >
                  <CardIcon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 text-xl font-semibold tabular-nums tracking-tight text-slate-900">
                {card.value}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ================================================================== */
/*  FILTER BAR                                                        */
/* ================================================================== */

function FilterBar({
  search,
  onSearchChange,
  status,
  onStatusChange,
  priority,
  onPriorityChange,
  assignee,
  onAssigneeChange,
  reviewers = [],
  onClear,
  hasActiveFilter,
  resultCount,
}) {
  return (
    <section
      aria-label="Search and filter review cases"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        {/* Search */}
        <div className="md:col-span-5">
          <label
            htmlFor="review-search"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Search
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Search className="h-4 w-4" aria-hidden="true" />
            </span>
            <input
              id="review-search"
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Case ID, bidder, tender, bid, requirement, reason…"
              autoComplete="off"
              className="h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>

        {/* Status */}
        <div className="md:col-span-2">
          <label
            htmlFor="review-status"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Status
          </label>
          <select
            id="review-status"
            value={status}
            onChange={(event) => onStatusChange(event.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-900 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Priority */}
        <div className="md:col-span-2">
          <label
            htmlFor="review-priority"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Priority
          </label>
          <select
            id="review-priority"
            value={priority}
            onChange={(event) => onPriorityChange(event.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-900 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {PRIORITY_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Assignee */}
        <div className="md:col-span-3">
          <label
            htmlFor="review-assignee"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Assignee
          </label>
          <select
            id="review-assignee"
            value={assignee}
            onChange={(event) => onAssigneeChange(event.target.value)}
            className="h-9 w-full cursor-pointer appearance-none rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-900 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            <option value="all">All Reviewers</option>
            <option value="unassigned">Unassigned</option>
            {reviewers.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
        <p className="text-[12px] text-slate-500">
          Showing{' '}
          <span className="font-semibold text-slate-800">{resultCount}</span>{' '}
          {resultCount === 1 ? 'case' : 'cases'}
        </p>
        {hasActiveFilter ? (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            Clear Filters
          </button>
        ) : null}
      </div>
    </section>
  );
}

/* ================================================================== */
/*  EMPTY STATE                                                       */
/* ================================================================== */

function EmptyState({ onClear }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
      <span
        className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-slate-100 text-slate-500"
        aria-hidden="true"
      >
        <Search className="h-5 w-5" />
      </span>
      <div>
        <p className="text-[13.5px] font-semibold text-slate-800">
          No review cases match your filters
        </p>
        <p className="mt-1 text-[12px] text-slate-500">
          Try adjusting the search terms, status, priority, or assignee.
        </p>
      </div>
      <button
        type="button"
        onClick={onClear}
        className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
      >
        <Filter className="h-3.5 w-3.5" aria-hidden="true" />
        Clear All Filters
      </button>
    </div>
  );
}

/* ================================================================== */
/*  CASE TABLE                                                        */
/* ================================================================== */

function CaseTable({ cases, onInspect }) {
  if (cases.length === 0) return null;

  return (
    <section
      aria-label="Review cases"
      className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
    >
      {/* Desktop table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[1100px] border-collapse text-left text-[12.5px]">
          <caption className="sr-only">
            List of compliance review cases awaiting human adjudication
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="px-5 py-2.5">Case</th>
              <th scope="col" className="px-5 py-2.5">Bidder / Bid</th>
              <th scope="col" className="px-5 py-2.5">Tender</th>
              <th scope="col" className="px-5 py-2.5">Requirement</th>
              <th scope="col" className="px-5 py-2.5">Flag Reason</th>
              <th scope="col" className="px-5 py-2.5">Priority</th>
              <th scope="col" className="px-5 py-2.5">Status</th>
              <th scope="col" className="px-5 py-2.5">Assignee</th>
              <th scope="col" className="px-5 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cases.map((c) => (
              <tr
                key={c.id}
                className="align-top transition-colors hover:bg-slate-50/70"
              >
                <td className="whitespace-nowrap px-5 py-3">
                  <div className="flex flex-col">
                    <span className="font-mono text-[11.5px] font-semibold text-slate-800">
                      {c.id}
                    </span>
                    <span className="mt-0.5 text-[10.5px] text-slate-500">
                      Created {c.createdAt}
                    </span>
                    {c.updatedAt !== c.createdAt ? (
                      <span className="text-[10.5px] text-slate-400">
                        Updated {c.updatedAt}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="max-w-[220px] px-5 py-3">
                  <div className="flex flex-col">
                    <span className="line-clamp-1 font-medium text-slate-800">
                      {c.bidderName}
                    </span>
                    <span className="mt-0.5 font-mono text-[10.5px] text-slate-500">
                      {c.bidId}
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-5 py-3">
                  <Link
                    to={`/tenders/${encodeURIComponent(c.tenderRef)}`}
                    className="font-mono text-[11.5px] font-semibold text-emerald-600 transition-colors hover:text-emerald-700 focus:outline-none focus-visible:underline"
                  >
                    {c.tenderRef}
                  </Link>
                </td>
                <td className="max-w-[200px] px-5 py-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="line-clamp-1 text-[12px] font-medium text-slate-800">
                      {c.requirementName}
                    </span>
                    <CategoryTag category={c.requirementCategory} />
                  </div>
                </td>
                <td className="max-w-[260px] px-5 py-3 text-[11.5px] leading-relaxed text-slate-600">
                  <span className="line-clamp-2">{c.flagReason}</span>
                </td>
                <td className="whitespace-nowrap px-5 py-3">
                  <PriorityBadge priority={c.priority} />
                </td>
                <td className="whitespace-nowrap px-5 py-3">
                  <StatusBadge status={c.status} />
                </td>
                <td className="whitespace-nowrap px-5 py-3">
                  <AssigneeTag assignee={c.assignee} />
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onInspect(c.id)}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-600 transition-colors hover:text-emerald-700 focus:outline-none focus-visible:underline"
                  >
                    Inspect Case
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile card stack */}
      <ul className="divide-y divide-slate-100 lg:hidden">
        {cases.map((c) => (
          <li key={c.id} className="flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[11.5px] font-semibold text-slate-800">
                  {c.id}
                </p>
                <p className="mt-0.5 text-[10.5px] text-slate-500">
                  Created {c.createdAt}
                </p>
              </div>
              <PriorityBadge priority={c.priority} />
            </div>

            <div className="flex flex-col gap-1">
              <p className="text-[12.5px] font-semibold text-slate-800">
                {c.bidderName}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                <span className="font-mono">{c.bidId}</span>
                <span aria-hidden="true">·</span>
                <Link
                  to={`/tenders/${encodeURIComponent(c.tenderRef)}`}
                  className="font-mono font-semibold text-emerald-600 hover:text-emerald-700 focus:outline-none focus-visible:underline"
                >
                  {c.tenderRef}
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <p className="text-[12px] font-medium text-slate-800">
                {c.requirementName}
              </p>
              <CategoryTag category={c.requirementCategory} />
            </div>

            <p className="text-[11.5px] leading-relaxed text-slate-600">
              {c.flagReason}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={c.status} />
              <AssigneeTag assignee={c.assignee} />
            </div>

            <button
              type="button"
              onClick={() => onInspect(c.id)}
              className="inline-flex h-8 w-fit items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
            >
              Inspect Case
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ================================================================== */
/*  INSPECTION DRAWER                                                 */
/* ================================================================== */

function InspectionDrawer({ caseRecord, reviewers = [], onClose, onAssign, onDecide }) {
  const [assignee, setAssignee] = useState(caseRecord.assignee ?? '');
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const drawerRef = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    drawerRef.current?.focus?.();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const band = getConfidenceBand(caseRecord.confidence);

  const decisions = [
    {
      value: 'satisfied',
      label: 'Mark Compliant',
      Icon: CheckCircle2,
      activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/30',
      idleClass: 'border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700',
    },
    {
      value: 'failed',
      label: 'Mark Non-Compliant',
      Icon: XCircle,
      activeClass: 'border-red-500 bg-red-50 text-red-700 ring-2 ring-red-500/30',
      idleClass: 'border-slate-200 bg-white text-slate-700 hover:border-red-500 hover:text-red-700',
    },
    {
      value: 'review',
      label: 'Keep in Review',
      Icon: Clock,
      activeClass: 'border-amber-500 bg-amber-50 text-amber-700 ring-2 ring-amber-500/30',
      idleClass: 'border-slate-200 bg-white text-slate-700 hover:border-amber-500 hover:text-amber-700',
    },
    {
      value: 'escalated',
      label: 'Escalate',
      Icon: ShieldAlert,
      activeClass: 'border-red-500 bg-red-50 text-red-700 ring-2 ring-red-500/30',
      idleClass: 'border-slate-200 bg-white text-slate-700 hover:border-red-500 hover:text-red-700',
    },
  ];

  const handleAssignChange = useCallback(
    (value) => {
      setAssignee(value);
      if (value) onAssign(caseRecord.id, value);
    },
    [caseRecord.id, onAssign]
  );

  const handleSubmit = useCallback(
    (event) => {
      event.preventDefault();

      if (!decision) {
        setNoteError('Select a decision before submitting.');
        return;
      }
      if (note.trim().length < 10) {
        setNoteError('Reviewer note is required and must be at least 10 characters.');
        return;
      }

      setNoteError('');
      onDecide(caseRecord.id, { decision, note: note.trim() });
      setNote('');
      setDecision('');
    },
    [decision, note, caseRecord.id, onDecide]
  );

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="flex-1 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspection-drawer-title"
        tabIndex={-1}
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl focus:outline-none"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11.5px] font-semibold text-slate-500">
                {caseRecord.id}
              </span>
              <StatusBadge status={caseRecord.status} />
              <PriorityBadge priority={caseRecord.priority} />
            </div>
            <h2
              id="inspection-drawer-title"
              className="text-[15px] font-semibold leading-tight text-slate-900"
            >
              {caseRecord.bidderName}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="h-3 w-3 text-slate-400" aria-hidden="true" />
                <span className="font-mono">{caseRecord.bidId}</span>
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3 w-3 text-slate-400" aria-hidden="true" />
                <Link
                  to={`/tenders/${encodeURIComponent(caseRecord.tenderRef)}`}
                  className="font-mono font-semibold text-emerald-600 hover:text-emerald-700 focus:outline-none focus-visible:underline"
                >
                  {caseRecord.tenderRef}
                </Link>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close case inspection"
            className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* Requirement & flag reason */}
          <section aria-labelledby="req-section" className="mb-5">
            <h3
              id="req-section"
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Target Requirement
            </h3>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[12.5px] font-semibold text-slate-800">
                  {caseRecord.requirementName}
                </p>
                <CategoryTag category={caseRecord.requirementCategory} />
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-slate-600">
                <span className="font-semibold text-slate-700">
                  Flag Reason:{' '}
                </span>
                {caseRecord.flagReason}
              </p>
            </div>
          </section>

          {/* Evidence vs expected */}
          <section aria-labelledby="evidence-section" className="mb-5">
            <h3
              id="evidence-section"
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Evidence vs Expected
            </h3>

            <div className="mb-3 flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-3">
              <div className="flex min-w-0 items-center gap-2">
                <FileText
                  className="h-4 w-4 flex-shrink-0 text-slate-500"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-medium text-slate-800">
                    {caseRecord.evidence.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {caseRecord.evidence.fileSize} · Uploaded{' '}
                    {caseRecord.evidence.uploadedAt}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="inline-flex h-7 flex-shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                Preview
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-slate-200 bg-white p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Extracted Value
                </p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-slate-700">
                  {caseRecord.extractedValue}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-white p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Expected Requirement
                </p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-slate-700">
                  {caseRecord.expectedValue}
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <p className="text-[11.5px] leading-relaxed text-amber-800">
                <span className="font-semibold">Mismatch / Uncertainty: </span>
                {caseRecord.mismatchNote}
              </p>
            </div>
          </section>

          {/* AI Decision support */}
          <section aria-labelledby="ai-section" className="mb-5">
            <div className="mb-2 flex items-center gap-2">
              <span
                className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 text-emerald-600"
                aria-hidden="true"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
              </span>
              <h3
                id="ai-section"
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                AI Decision-Support Signal
              </h3>
            </div>

            <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Explanation
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-slate-700">
                  {caseRecord.aiExplanation}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10.5px] font-semibold">
                  <span className="uppercase tracking-wider text-slate-500">
                    Confidence Score
                  </span>
                  <span className={cx('tabular-nums', band.className)}>
                    {band.label} · {caseRecord.confidence}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={caseRecord.confidence}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`AI confidence ${caseRecord.confidence} percent`}
                  className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                >
                  <div
                    style={{ width: `${caseRecord.confidence}%` }}
                    className={cx('h-full rounded-full', band.bar)}
                  />
                </div>
              </div>

              <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-700">
                  Recommended Action
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-emerald-800">
                  {caseRecord.recommendedAction}
                </p>
              </div>

              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
                <Info className="mt-0.5 h-3 w-3 flex-shrink-0" aria-hidden="true" />
                AI confidence and reasoning are decision-support signals, not
                legally binding determinations. Human adjudication required.
              </p>
            </div>
          </section>

          {/* Assignee selector */}
          <section aria-labelledby="assign-section" className="mb-5">
            <h3
              id="assign-section"
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Assign Auditor
            </h3>
            <select
              value={assignee}
              onChange={(event) => handleAssignChange(event.target.value)}
              className="h-9 w-full cursor-pointer appearance-none rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-900 transition-colors focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="">Unassigned</option>
              {reviewers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </section>

          {/* Decision form */}
          <section aria-labelledby="decision-section" className="mb-5">
            <h3
              id="decision-section"
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Reviewer Decision
            </h3>
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {decisions.map((opt) => {
                  const DecisionIcon = opt.Icon;
                  const isActive = decision === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={cx(
                        'flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2.5 text-[12.5px] font-semibold transition-colors focus-within:ring-2 focus-within:ring-emerald-600 focus-within:ring-offset-1',
                        isActive ? opt.activeClass : opt.idleClass
                      )}
                    >
                      <input
                        type="radio"
                        name={`decision-${caseRecord.id}`}
                        value={opt.value}
                        checked={isActive}
                        onChange={(event) => setDecision(event.target.value)}
                        className="sr-only"
                      />
                      <DecisionIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {opt.label}
                    </label>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor={`note-${caseRecord.id}`}
                  className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500"
                >
                  Reviewer Note (required)
                </label>
                <textarea
                  id={`note-${caseRecord.id}`}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    if (noteError) setNoteError('');
                  }}
                  rows={3}
                  placeholder="Explain the decision — this is recorded in the audit trail."
                  aria-invalid={Boolean(noteError)}
                  aria-describedby={noteError ? `note-error-${caseRecord.id}` : undefined}
                  className={cx(
                    'w-full rounded-md border bg-white px-3 py-2 text-[12.5px] leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2',
                    noteError
                      ? 'border-red-200 focus:border-red-600 focus:ring-red-600/20'
                      : 'border-slate-200 focus:border-emerald-600 focus:ring-emerald-600/20'
                  )}
                />
                {noteError ? (
                  <p
                    id={`note-error-${caseRecord.id}`}
                    role="alert"
                    className="mt-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-red-600"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
                    {noteError}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                className="inline-flex h-9 w-fit items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Submit Decision
              </button>
            </form>
          </section>

          {/* Audit trail */}
          <section aria-labelledby="audit-section">
            <h3
              id="audit-section"
              className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Audit Trail
            </h3>
            <ol className="flex flex-col">
              {caseRecord.auditTrail
                .slice()
                .reverse()
                .map((event, index, arr) => {
                  const tone = AUDIT_TONE[event.type] ?? AUDIT_TONE.info;
                  const EventIcon = tone.Icon;
                  const isLast = index === arr.length - 1;
                  return (
                    <li key={event.id} className="relative flex items-start gap-3">
                      {!isLast ? (
                        <span
                          className="absolute left-[13px] top-7 h-[calc(100%-8px)] w-0.5 bg-slate-200"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span
                        className={cx(
                          'relative z-10 inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full',
                          tone.iconBg
                        )}
                        aria-hidden="true"
                      >
                        <EventIcon className="h-3.5 w-3.5" />
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pb-4">
                        <p className="text-[12px] font-semibold text-slate-800">
                          {event.event}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {event.actor}
                        </p>
                        <p className="flex items-center gap-1 text-[10.5px] text-slate-400">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {event.timestamp}
                        </p>
                      </div>
                    </li>
                  );
                })}
            </ol>
          </section>
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 p-4">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-[12.5px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            Close
          </button>
        </footer>
      </aside>
    </div>
  );
}

/* ================================================================== */
/*  PAGE                                                              */
/* ================================================================== */

export default function ReviewCases() {
  const [searchParams] = useSearchParams();

  const [cases, setCases] = useState([]);

  useEffect(() => {
    let isMounted = true;
    fetchReviewQueue()
      .then((data) => {
        if (isMounted) {
          const items = Array.isArray(data) ? data : data?.results ?? [];
          setCases(items.map(normalizeReviewCase));
        }
      })
      .catch((err) => {
        console.error('Failed to load review queue', err);
      });
    return () => {
      isMounted = false;
    };
  }, []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [inspectingId, setInspectingId] = useState(null);
  const [dismissedBidParam, setDismissedBidParam] = useState(false);
  const [toast, setToast] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const bidParam = searchParams.get('bid');
  const activeInspectingId =
    inspectingId ??
    (!dismissedBidParam && bidParam
      ? cases.find((c) => c.bidId === bidParam)?.id ?? null
      : null);

  const reviewers = useMemo(
    () => Array.from(new Set(cases.map((c) => c.assignee).filter(Boolean))),
    [cases]
  );

  /* ---------------- Toast auto-dismiss ---------------- */
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timeout);
  }, [toast]);

  /* ---------------- Dynamic metrics ---------------- */
  const metrics = useMemo(() => {
    return cases.reduce(
      (acc, c) => {
        if (c.status === 'pending' || c.status === 'in-review') {
          acc.pending += 1;
        }
        if (c.priority === 'critical' || c.priority === 'high') {
          if (c.status === 'pending' || c.status === 'in-review') {
            acc.critical += 1;
          }
        }
        if (c.dueToday && c.status !== 'resolved') acc.dueToday += 1;
        if (c.resolvedToday && c.status === 'resolved') acc.resolvedToday += 1;
        return acc;
      },
      { pending: 0, critical: 0, dueToday: 0, resolvedToday: 0 }
    );
  }, [cases]);

  /* ---------------- Filtering pipeline ---------------- */
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((c) => {
      const matchesSearch =
        q === '' ||
        c.id.toLowerCase().includes(q) ||
        c.bidderName.toLowerCase().includes(q) ||
        c.bidId.toLowerCase().includes(q) ||
        c.tenderRef.toLowerCase().includes(q) ||
        c.requirementName.toLowerCase().includes(q) ||
        c.flagReason.toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === 'all' || c.status === statusFilter;

      const matchesPriority =
        priorityFilter === 'all' || c.priority === priorityFilter;

      const matchesAssignee =
        assigneeFilter === 'all' ||
        (assigneeFilter === 'unassigned' && !c.assignee) ||
        c.assignee === assigneeFilter;

      return matchesSearch && matchesStatus && matchesPriority && matchesAssignee;
    });
  }, [cases, search, statusFilter, priorityFilter, assigneeFilter]);

  const hasActiveFilter =
    search.trim() !== '' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    assigneeFilter !== 'all';

  /* ---------------- Handlers ---------------- */
  const handleClearFilters = useCallback(() => {
    setSearch('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setAssigneeFilter('all');
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await fetchReviewQueue();
      const items = Array.isArray(data) ? data : data?.results ?? [];
      setCases(items.map(normalizeReviewCase));
      setToast({ type: 'success', message: 'Review queue refreshed.' });
    } catch (err) {
      console.error('Failed to refresh review queue', err);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleAssign = useCallback((caseId, assigneeName) => {
    setCases((prev) =>
      prev.map((c) =>
        c.id === caseId
          ? {
              ...c,
              assignee: assigneeName || null,
              status: c.status === 'pending' && assigneeName ? 'in-review' : c.status,
              updatedAt: formatTimestampNow(),
              auditTrail: [
                ...c.auditTrail,
                {
                  id: `a-${Date.now()}`,
                  event: assigneeName
                    ? `Assigned to ${assigneeName}`
                    : 'Unassigned',
                  actor: 'Reviewer — Manual action',
                  timestamp: formatTimestampNow(),
                  type: 'info',
                },
              ],
            }
          : c
      )
    );
  }, []);

  const handleDecision = useCallback((caseId, { decision, note }) => {
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;

        const nextStatus =
          decision === 'satisfied'
            ? 'resolved'
            : decision === 'failed'
            ? 'resolved'
            : decision === 'escalated'
            ? 'escalated'
            : 'in-review';

        const decisionLabel =
          decision === 'satisfied'
            ? 'Marked as Compliant'
            : decision === 'failed'
            ? 'Marked as Non-Compliant'
            : decision === 'escalated'
            ? 'Escalated for Senior Review'
            : 'Kept in Review';

        const decisionTone =
          decision === 'satisfied'
            ? 'success'
            : decision === 'failed'
            ? 'error'
            : decision === 'escalated'
            ? 'error'
            : 'warning';

        const now = formatTimestampNow();

        return {
          ...c,
          status: nextStatus,
          updatedAt: now,
          resolvedToday: nextStatus === 'resolved',
          auditTrail: [
            ...c.auditTrail,
            {
              id: `a-${Date.now()}-decision`,
              event: `Human Decision — ${decisionLabel}`,
              actor: `Reviewer — ${c.assignee ?? 'Current User'}`,
              timestamp: now,
              type: decisionTone,
            },
            {
              id: `a-${Date.now()}-note`,
              event: `Reviewer Note: ${note}`,
              actor: `Reviewer — ${c.assignee ?? 'Current User'}`,
              timestamp: now,
              type: 'info',
            },
          ],
        };
      })
    );

    setToast({
      type: 'success',
      message: 'Decision recorded. Case updated and audit trail appended.',
    });
  }, []);

  const handleInspect = useCallback((caseId) => {
    setInspectingId(caseId);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setInspectingId(null);
    setDismissedBidParam(true);
  }, []);

  const inspectingCase = activeInspectingId
    ? cases.find((c) => c.id === activeInspectingId) ?? null
    : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[60] flex max-w-sm items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[12.5px] text-emerald-700 shadow-lg"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 flex-shrink-0"
            aria-hidden="true"
          />
          <span>{toast.message}</span>
        </div>
      ) : null}

      {/* Summary cards + header */}
      <SummaryCards
        metrics={metrics}
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />

      {/* Filter bar */}
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        priority={priorityFilter}
        onPriorityChange={setPriorityFilter}
        assignee={assigneeFilter}
        onAssigneeChange={setAssigneeFilter}
        reviewers={reviewers}
        onClear={handleClearFilters}
        hasActiveFilter={hasActiveFilter}
        resultCount={filtered.length}
      />

      {/* Cases table or empty state */}
      {filtered.length === 0 ? (
        <EmptyState onClear={handleClearFilters} />
      ) : (
        <CaseTable cases={filtered} onInspect={handleInspect} />
      )}

      {/* Inspection drawer */}
      {inspectingCase ? (
        <InspectionDrawer
          key={inspectingCase.id}
          caseRecord={inspectingCase}
          reviewers={reviewers}
          onClose={handleCloseDrawer}
          onAssign={handleAssign}
          onDecide={handleDecision}
        />
      ) : null}
    </div>
  );
}