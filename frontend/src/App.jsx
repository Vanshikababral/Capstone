
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { ShieldAlert, ArrowRight } from 'lucide-react';

import AppLayout from './layouts/AppLayout';
import RoleGuard from './RoleGuard';
import { ROLE_PERMISSIONS } from './roleAccess';

import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import ApprovalPending from './pages/auth/ApprovalPending';
import RoleRequests from './pages/admin/RoleRequests';

import Dashboard from './pages/dashboard/Dashboard';
import Bids from './pages/bids';
import SuperAdminDashboard from './pages/admin/SuperAdminDashboard';
import Tenders from './pages/tenders/TendersLive';
import CreateTender from './pages/tenders/CreateTenderLive';
import TenderDetails from './pages/tenders/TenderDetailsLive';

import BidDetails from './pages/bids/BidDetails';
import UploadDocuments from './pages/bids/UploadDocuments';

import ComplianceResults from './pages/compliance/ComplianceResults';
import Compliance from './pages/compliance';
import RequirementDetails from './pages/compliance/RequirementDetails';

import ReviewCases from './pages/review/ReviewCases';
import Reports from './pages/reports/Reports';
import Profile from './pages/account/Profile';
import Settings from './pages/account/Settings';
import Notifications from './pages/account/Notifications';
import PublicTenderDiscovery from './pages/tenders/PublicTenderDiscovery';
import BidderProfileWizard from './pages/auth/BidderProfileWizard';
import BidderProfileGuard from './BidderProfileGuard';

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-slate-800 bg-slate-950/60 p-8 text-center shadow-2xl">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-md bg-slate-800 text-emerald-500">
          <ShieldAlert className="h-6 w-6" />
        </span>

        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-500">
          Error 404
        </p>

        <h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">
          Page Not Found
        </h1>

        <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
          The page you are looking for does not exist, has been moved, or is
          not accessible with your current permissions.
        </p>

        <Link
          to="/login"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-4 text-[13px] font-semibold text-white hover:bg-emerald-700"
        >
          Back to Login
          <ArrowRight className="h-4 w-4" />
        </Link>

        <p className="mt-6 text-[11px] text-slate-500">
          BidSentinel · GeM Compliance Platform
        </p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PublicTenderDiscovery />} />
        <Route
          path="/public/tenders/:id"
          element={<TenderDetails publicMode />}
        />

        {/* Authentication pages */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        {/* Application pages */}
        <Route element={<AppLayout />}>

          <Route
            path="/approval-pending"
            element={<ApprovalPending />}
          />

          <Route path="/profile" element={<Profile />} />
          <Route path="/bidder-profile" element={<BidderProfileWizard />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/notifications" element={<Notifications />} />

          {/* Dashboard and role requests */}
          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.dashboard} />
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/admin/role-requests" element={<RoleRequests />} />
          </Route>

          {/* Super Admin Dashboard */}
          <Route
            element={<RoleGuard allowedRoles={['ADMIN']} />}
          >
            <Route
              path="/super-admin"
              element={<SuperAdminDashboard />}
            />
          </Route>

          {/* Tenders */}
          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.tenders} />
            }
          >
            <Route path="/tenders" element={<Tenders />} />
            <Route path="/tenders/:id" element={<TenderDetails />} />
          </Route>

          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.createTender} />
            }
          >
            <Route path="/tenders/create" element={<CreateTender />} />
          </Route>

          {/* Bids */}
          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.bids} />
            }
          >
            <Route element={<BidderProfileGuard />}>
              <Route path="/bids" element={<Bids />} />
              <Route path="/bids/:id" element={<BidDetails />} />

              <Route element={<RoleGuard allowedRoles={['BIDDER']} />}>
                <Route path="/bids/:id/upload" element={<UploadDocuments />} />
              </Route>
            </Route>
          </Route>

          {/* Compliance */}
          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.compliance} />
            }
          >
            <Route path="/compliance" element={<Compliance />} />
            <Route
              path="/compliance/requirements/:id"
              element={<RequirementDetails />}
            />
            <Route
              path="/compliance/:bidId"
              element={<ComplianceResults />}
            />
          </Route>

          {/* Reviews */}
          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.reviews} />
            }
          >
            <Route path="/review" element={<ReviewCases />} />
          </Route>

          {/* Reports */}
          <Route
            element={
              <RoleGuard allowedRoles={ROLE_PERMISSIONS.reports} />
            }
          >
            <Route path="/reports" element={<Reports />} />
          </Route>

        </Route>

        {/* 404 */}
        <Route path="*" element={<NotFound />} />

      </Routes>
    </BrowserRouter>
  );
}
