import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminAuditLogsPage } from './pages/admin/AdminAuditLogsPage';
import { AdminCostPage } from './pages/admin/AdminCostPage';
import { AdminDeploymentsPage } from './pages/admin/AdminDeploymentsPage';
import { AdminDevelopersPage } from './pages/admin/AdminDevelopersPage';
import { AdminInventoryPage } from './pages/admin/AdminInventoryPage';
import { AdminMonitoringPage } from './pages/admin/AdminMonitoringPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminQuotasPage } from './pages/admin/AdminQuotasPage';
import { AdminRequestsPage } from './pages/admin/AdminRequestsPage';
import { AdminSecurityPage } from './pages/admin/AdminSecurityPage';
import { AdminLoginPage } from './pages/auth/AdminLoginPage';
import { DeveloperLoginPage } from './pages/auth/DeveloperLoginPage';
import { FirstLoginResetPasswordPage } from './pages/auth/FirstLoginResetPasswordPage';
import { DeploymentDetailsPage } from './pages/developer/DeploymentDetailsPage';
import { DeveloperOverviewPage } from './pages/developer/DeveloperOverviewPage';
import { MyInfrastructurePage } from './pages/developer/MyInfrastructurePage';
import { MyRequestsPage } from './pages/developer/MyRequestsPage';
import { RequestInfrastructurePage } from './pages/developer/RequestInfrastructurePage';
import { HelpSupportPage } from './pages/shared/HelpSupportPage';
import { ResourceMonitoringDetailPage } from './pages/shared/ResourceMonitoringDetailPage';
import { SettingsPage } from './pages/shared/SettingsPage';
import { ProtectedRoute } from './routes/ProtectedRoute';

function RootRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return (
    <Navigate
      to={user.role === 'admin' ? '/admin' : '/developer'}
      replace
    />
  );
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<DeveloperLoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/change-password" element={<FirstLoginResetPasswordPage />} />

            {/* Developer Portal Routes */}
            <Route element={<ProtectedRoute allowedRole="developer" />}>
              <Route path="/developer" element={<AppShell />}>
                <Route index element={<DeveloperOverviewPage />} />
                <Route path="request" element={<RequestInfrastructurePage />} />
                <Route path="requests" element={<MyRequestsPage />} />
                <Route
                  path="requests/:requestId"
                  element={<DeploymentDetailsPage />}
                />
                <Route
                  path="infrastructure"
                  element={<MyInfrastructurePage />}
                />
                <Route
                  path="infrastructure/:resourceId"
                  element={<ResourceMonitoringDetailPage />}
                />
                <Route
                  path="deployments"
                  element={<DeploymentDetailsPage />}
                />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="help" element={<HelpSupportPage />} />
              </Route>
            </Route>

            {/* Super Admin Portal Routes */}
            <Route element={<ProtectedRoute allowedRole="admin" />}>
              <Route path="/admin" element={<AppShell />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="requests" element={<AdminRequestsPage />} />
                <Route
                  path="requests/:requestId"
                  element={<DeploymentDetailsPage />}
                />
                <Route path="deployments" element={<AdminDeploymentsPage />} />
                <Route path="monitoring" element={<AdminMonitoringPage />} />
                <Route path="costs" element={<AdminCostPage />} />
                <Route path="security" element={<AdminSecurityPage />} />
                <Route path="developers" element={<AdminDevelopersPage />} />
                <Route path="inventory" element={<AdminInventoryPage />} />
                <Route
                  path="inventory/:resourceId"
                  element={<ResourceMonitoringDetailPage />}
                />
                <Route path="quotas" element={<AdminQuotasPage />} />
                <Route path="audit-logs" element={<AdminAuditLogsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="help" element={<HelpSupportPage />} />
              </Route>
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
