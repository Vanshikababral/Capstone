import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, Search, ShieldCheck } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import { getPublicTenders } from '../../services/tenders';

function formatDate(value) {
  if (!value) return 'Deadline not specified';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function PublicTenderDiscovery() {
  const [tenders, setTenders] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [department, setDepartment] = useState('ALL');
  const [deadline, setDeadline] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    getPublicTenders()
      .then((result) => {
        if (active) setTenders(Array.isArray(result) ? result : []);
      })
      .catch((requestError) => {
        if (active) setError(getApiErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(
    () => [...new Set(tenders.map((item) => item.category).filter(Boolean))].sort(),
    [tenders]
  );
  const departments = useMemo(
    () => [...new Set(tenders.map((item) => item.department).filter(Boolean))].sort(),
    [tenders]
  );
  const filteredTenders = useMemo(() => {
    const query = search.trim().toLowerCase();
    const twoWeeks = now + 14 * 24 * 60 * 60 * 1000;

    return tenders.filter((tender) => {
      const matchesSearch =
        !query ||
        [
          tender.reference_number,
          tender.title,
          tender.department,
          tender.category,
          tender.description,
        ]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(query));
      const dueAt = tender.submission_deadline
        ? new Date(tender.submission_deadline).getTime()
        : Number.NaN;
      const matchesDeadline =
        deadline === 'ALL' ||
        (deadline === 'OPEN' && dueAt >= now) ||
        (deadline === 'CLOSING_SOON' && dueAt >= now && dueAt <= twoWeeks) ||
        (deadline === 'PAST' && dueAt < now);

      return (
        matchesSearch &&
        (category === 'ALL' || tender.category === category) &&
        (department === 'ALL' || tender.department === department) &&
        matchesDeadline
      );
    });
  }, [tenders, search, category, department, deadline, now]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link to="/" className="inline-flex items-center gap-2.5 text-slate-900">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-emerald-700 text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-base font-semibold">BidSentinel</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="inline-flex h-9 items-center rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Register
            </Link>
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
              Public notices
            </p>
            <h1 className="mt-1 text-3xl font-semibold text-slate-900">
              Discover published tenders
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Search live procurement notices, review eligibility requirements, and check submission deadlines before you sign in.
            </p>
          </div>
          <p className="text-sm font-medium text-slate-600" aria-live="polite">
            {loading ? 'Loading notices…' : `${filteredTenders.length} tenders`}
          </p>
        </div>

        <section
          className="mt-7 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-[minmax(240px,1fr)_180px_220px_190px]"
          aria-label="Search and filter tenders"
        >
          <label className="relative">
            <span className="sr-only">Search published tenders</span>
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search title, reference, or keyword"
              className="h-10 w-full rounded-md border border-slate-300 pl-9 pr-3 text-sm"
            />
          </label>
          <label>
            <span className="sr-only">Filter by category</span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="ALL">All categories</option>
              {categories.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Filter by department</span>
            <select
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="ALL">All departments</option>
              {departments.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Filter by deadline</span>
            <select
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="ALL">Any deadline</option>
              <option value="OPEN">Accepting submissions</option>
              <option value="CLOSING_SOON">Closing within 14 days</option>
              <option value="PAST">Deadline passed</option>
            </select>
          </label>
        </section>

        {error ? (
          <div role="alert" className="mt-5 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <section className="mt-6" aria-label="Published tender results">
          {loading ? (
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white" aria-hidden="true">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-24 animate-pulse bg-slate-50" />
              ))}
            </div>
          ) : !error && filteredTenders.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-5 py-12 text-center">
              <p className="font-medium text-slate-900">
                {tenders.length ? 'No tenders match these filters.' : 'No published tenders are available.'}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {tenders.length ? 'Adjust your search or filters and try again.' : 'Please check back for new notices.'}
              </p>
            </div>
          ) : null}

          {!loading && !error && filteredTenders.length > 0 ? (
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {filteredTenders.map((tender) => (
                <li key={tender.id}>
                  <Link
                    to={`/public/tenders/${tender.id}`}
                    className="grid gap-3 px-4 py-4 transition-colors hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_190px_150px] sm:items-center sm:px-5"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold uppercase text-emerald-700">
                        {tender.reference_number}
                      </span>
                      <span className="mt-1 block text-base font-semibold text-slate-900">
                        {tender.title}
                      </span>
                      <span className="mt-1 block text-sm text-slate-600">
                        {[tender.department, tender.category].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="text-sm text-slate-600">
                      <span className="block text-xs font-semibold uppercase text-slate-500">Submission deadline</span>
                      <span className="mt-1 block">{formatDate(tender.submission_deadline)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-800">
                      View details
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </main>
    </div>
  );
}