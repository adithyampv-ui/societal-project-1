import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { DemoPortalPage } from './pages/DemoPortalPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { AddLandPage } from './pages/AddLandPage.tsx';
import { MyLandsPage } from './pages/MyLandsPage.tsx';
import { ManageStaffPage } from './pages/ManageStaffPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { PlotsPage } from './pages/PlotsPage.tsx';
import { LandRevenuePage } from './pages/LandRevenuePage.tsx';
import { IntegrationsPage } from './pages/IntegrationsPage.tsx';
import { AuditSecurityPage } from './pages/AuditSecurityPage.tsx';
import { PrivacyPolicyPage, TermsOfServicePage } from './pages/LegalPages.tsx';
import { ErrorBoundary, NotFoundPage, ServerErrorPage } from './pages/ErrorPages.tsx';

function HomeRouter() {
  const { user } = useAuth();
  if (user?.role === 'LANDOWNER') {
    return <Navigate to="/landowner/dashboard" replace />;
  }
  return <DashboardPage />;
}

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        {gmpQuotaExceeded && (
          <div
            role="alert"
            className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
          >
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <ToastProvider>
          <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/demo" element={<DemoPortalPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />
            <Route path="/error" element={<ServerErrorPage />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <HomeRouter />
                </ProtectedRoute>
              }
            />
            <Route
              path="/landowner/dashboard"
              element={
                <ProtectedRoute allowedRoles={['LANDOWNER']}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/landowner/add-land"
              element={
                <ProtectedRoute allowedRoles={['LANDOWNER', 'SUPER_ADMIN']}>
                  <AddLandPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/landowner/my-lands"
              element={
                <ProtectedRoute allowedRoles={['LANDOWNER', 'SUPER_ADMIN']}>
                  <MyLandsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/map"
              element={
                <ProtectedRoute>
                  <MapPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/plots"
              element={
                <ProtectedRoute>
                  <PlotsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/land-revenue"
              element={
                <ProtectedRoute
                  allowedRoles={['SUPER_ADMIN', 'ACQUISITION_OFFICER', 'FINANCE_OFFICER', 'LANDOWNER']}
                >
                  <LandRevenuePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/integrations"
              element={
                <ProtectedRoute
                  allowedRoles={['SUPER_ADMIN', 'ACQUISITION_OFFICER', 'FINANCE_OFFICER', 'SURVEY_OFFICER']}
                >
                  <IntegrationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/staff"
              element={
                <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                  <ManageStaffPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/audit-logs"
              element={
                <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                  <AuditSecurityPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
