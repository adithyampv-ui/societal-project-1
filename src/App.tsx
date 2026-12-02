import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { PlotsPage } from './pages/PlotsPage.tsx';
import { LandRevenuePage } from './pages/LandRevenuePage.tsx';
import { IntegrationsPage } from './pages/IntegrationsPage.tsx';
import { AuditSecurityPage } from './pages/AuditSecurityPage.tsx';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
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
            path="/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                <AuditSecurityPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
