import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, FileText, FolderOpen } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import { getAccessToken, getCurrentUser } from '../../services/auth';
import {
  createBid,
  getBids,
  getPublicTenderDocuments,
  getPublicTenderRequirements,
  getTenderRequirements,
} from '../../services/documents';
import { getPublicTender, getTender } from '../../services/tenders';

const STATUS_LABELS = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  CLOSED: 'Closed',
};

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
}

export default function TenderDetailsLive({ publicMode = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState({
    id: null,
    tender: null,
    requirements: [],
    documents: [],
    role: '',
    profileComplete: false,
    existingBidId: null,
    error: '',
  });
  const [startingBid, setStartingBid] = useState(false);
  const [bidError, setBidError] = useState('');

  useEffect(() => {
    let active = true;

    const tenderRequest = publicMode ? getPublicTender(id) : getTender(id);
    const requirementsRequest = publicMode
      ? getPublicTenderRequirements(id)
      : getTenderRequirements(id);
    const documentsRequest = publicMode
      ? getPublicTenderDocuments(id)
      : Promise.resolve([]);
    const userRequest = publicMode
      ? getAccessToken()
        ? getCurrentUser().catch(() => null)
        : Promise.resolve(null)
      : getCurrentUser();

    Promise.all([
      tenderRequest,
      requirementsRequest,
      documentsRequest,
      userRequest,
    ])
      .then(async ([tender, requirements, documents, user]) => {
        let existingBidId = null;
        if (user?.role === 'BIDDER') {
          try {
            const bids = await getBids();
            const match = bids.find((b) => String(b.tender) === String(tender.id));
            if (match) existingBidId = match.id;
          } catch {
            // ignore bid lookup error
          }
        }
        if (active) {
          setResult({
            id,
            tender,
            requirements: Array.isArray(requirements) ? requirements : [],
            documents: Array.isArray(documents) ? documents : [],
            role: user?.role || '',
            profileComplete: Boolean(user?.is_profile_complete),
            existingBidId,
            error: '',
          });
        }
      })
      .catch((requestError) => {
        if (active) {
          setResult({
            id,
            tender: null,
            requirements: [],
            documents: [],
            role: '',
            profileComplete: false,
            existingBidId: null,
            error: getApiErrorMessage(requestError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [id, publicMode]);

  const loading = result.id !== id;
  const tender = loading ? null : result.tender;
  const requirements = useMemo(
    () => (loading ? [] : result.requirements),
    [loading, result.requirements]
  );
  const documents = loading ? [] : result.documents;
  const error = loading ? '' : result.error;

  const coverGroups = useMemo(() => {
    const groups = new Map();
    for (const req of requirements) {
      const coverNo = req.cover_number || '1';
      const coverName = req.cover_name || req.category || 'General';
      const key = `${coverNo}::${coverName}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          coverNumber: coverNo,
          coverName,
          items: [],
        });
      }
      groups.get(key).items.push(req);
    }
    return Array.from(groups.values());
  }, [requirements]);

  async function handleStartOrOpenBid() {
    if (!tender) return;
    if (result.role === 'BIDDER' && !result.profileComplete) {
      navigate(
        `/bidder-profile?next=${encodeURIComponent(`/public/tenders/${id}`)}`
      );
      return;
    }
    if (result.existingBidId) {
      navigate(`/bids/${result.existingBidId}/upload`);
      return;
    }
    setStartingBid(true);
    setBidError('');
    try {
      const created = await createBid({ tender: tender.id });
      navigate(`/bids/${created.id}/upload`);
    } catch (requestError) {
      setBidError(getApiErrorMessage(requestError));
    } finally {
      setStartingBid(false);
    }
  }

  if (loading) return <p className="p-8 text-sm text-slate-600">Loading tender…</p>;

  return (
    <section className="mx-auto w-full max-w-4xl p-5 sm:p-8">
      <Link to={publicMode ? '/' : '/tenders'} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to tenders
      </Link>
      {error ? (
        <div role="alert" className="mt-5 flex gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : tender ? (
        <>
          <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-emerald-700">
            {tender.reference_number}
          </p>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{tender.title}</h1>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {STATUS_LABELS[tender.status] || tender.status}
            </span>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{tender.description}</p>
          <dl className="mt-6 grid gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">Department</dt>
              <dd className="mt-1 text-sm text-slate-900">{tender.department}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">Category</dt>
              <dd className="mt-1 text-sm text-slate-900">{tender.category || 'Not specified'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">Estimated value</dt>
              <dd className="mt-1 text-sm text-slate-900">
                {tender.estimated_value
                  ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(tender.estimated_value))
                  : 'Not specified'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">Submission deadline</dt>
              <dd className="mt-1 text-sm text-slate-900">{formatDate(tender.submission_deadline)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">Published</dt>
              <dd className="mt-1 text-sm text-slate-900">{formatDate(tender.published_at)}</dd>
            </div>
            {!publicMode ? <div>
              <dt className="text-xs font-semibold uppercase text-slate-500">Created by</dt>
              <dd className="mt-1 text-sm text-slate-900">{tender.created_by_email || '—'}</dd>
            </div> : null}
          </dl>

          {result.role === 'BIDDER' && tender.status === 'PUBLISHED' ? (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {result.existingBidId
                    ? 'You have an active bid for this tender'
                    : 'Ready to participate in this tender?'}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Upload required documents cover-wise and run sample compliance verification.
                </p>
              </div>
              <button
                type="button"
                disabled={startingBid}
                onClick={handleStartOrOpenBid}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {startingBid
                  ? 'Opening…'
                    : !result.profileComplete
                    ? 'Complete Profile to Bid'
                  : result.existingBidId
                  ? 'Open My Bid & Upload'
                  : 'Start Bid & Upload Documents'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {publicMode && !result.role && tender.status === 'PUBLISHED' ? (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">Ready to submit a bid?</p>
                <p className="mt-0.5 text-xs text-slate-600">Sign in or register as a bidder to continue.</p>
              </div>
              <div className="flex gap-2">
                <Link
                  to={`/login?next=${encodeURIComponent(`/public/tenders/${id}`)}`}
                  className="inline-flex h-9 items-center rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Sign in to bid
                </Link>
                <Link
                  to="/register"
                  className="inline-flex h-9 items-center rounded-md border border-emerald-700 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Register
                </Link>
              </div>
            </div>
          ) : null}

          {bidError ? (
            <div role="alert" className="mt-3 flex gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span>{bidError}</span>
            </div>
          ) : null}

          <section className="mt-6" aria-label="Cover-wise required documents">
            <h2 className="text-base font-semibold text-slate-900">
              Required Documents by Cover ({requirements.length})
            </h2>
            {coverGroups.length === 0 ? (
              <p className="mt-2 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
                No requirements have been attached to this tender yet.
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-4">
                {coverGroups.map((group) => (
                  <div
                    key={group.key}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
                  >
                    <header className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FolderOpen className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          Cover {group.coverNumber} — {group.coverName}
                        </h3>
                      </div>
                      <span className="text-xs font-medium text-slate-500">
                        {group.items.length} {group.items.length === 1 ? 'document' : 'documents'}
                      </span>
                    </header>
                    <ul className="divide-y divide-slate-100">
                      {group.items.map((req) => (
                        <li key={req.id} className="flex items-start justify-between gap-3 px-4 py-3">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <FileText className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
                            <div>
                              <p className="text-sm font-medium text-slate-900">{req.title}</p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {req.document_type ? `Type: ${req.document_type}` : req.category}
                                {req.reference_page ? ` · Source page ${req.reference_page}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="flex-shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {req.priority}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          {publicMode ? (
            <section className="mt-7" aria-label="Public tender documents">
              <h2 className="text-base font-semibold text-slate-900">
                Public tender documents ({documents.length})
              </h2>
              {documents.length === 0 ? (
                <p className="mt-2 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
                  No public files have been attached to this tender.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {documents.map((document) => (
                    <li key={document.id} className="px-4 py-3">
                      <a
                        href={document.file}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-sm font-medium text-emerald-800 hover:underline"
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        {document.title || document.original_filename}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
