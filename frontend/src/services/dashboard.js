// Dashboard service layer – fetch data from Django backend API endpoints
// Adjust the base URL if your dev server runs on a different host/port.

/** Fetch summary statistics (total tenders, active tenders, etc.) */
export async function fetchSummary() {
  const resp = await fetch('/api/dashboard/summary/');
  if (!resp.ok) throw new Error('Failed to load summary');
  return resp.json();
}

/** Fetch compliance breakdown (total bids and segment counts) */
export async function fetchCompliance() {
  const resp = await fetch('/api/dashboard/compliance/');
  if (!resp.ok) throw new Error('Failed to load compliance data');
  return resp.json();
}

/** Fetch recent tender list */
export async function fetchRecentTenders() {
  const resp = await fetch('/api/dashboard/recent-tenders/');
  if (!resp.ok) throw new Error('Failed to load recent tenders');
  return resp.json();
}

/** Fetch recent compliance activity log */
export async function fetchActivity() {
  const resp = await fetch('/api/dashboard/activity/');
  if (!resp.ok) throw new Error('Failed to load activity log');
  return resp.json();
}

/** Fetch pending review queue */
export async function fetchReviewQueue() {
  const resp = await fetch('/api/dashboard/review-queue/');
  if (!resp.ok) throw new Error('Failed to load review queue');
  return resp.json();
}

/** Fetch recent reports data */
export async function fetchReports() {
  const resp = await fetch('/api/dashboard/reports/');
  if (!resp.ok) throw new Error('Failed to load reports');
  return resp.json();
}
