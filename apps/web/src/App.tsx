import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireRole,
} from './components/RouteGuards';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import AdminBuffaloWorkerDetailPage from './pages/AdminBuffaloWorkerDetailPage';
import AdminCustomerDetailPage from './pages/AdminCustomerDetailPage';
import AdminDeliveryPersonDetailPage from './pages/AdminDeliveryPersonDetailPage';
import AdminFarmerDetailPage from './pages/AdminFarmerDetailPage';
import AdminGlobalPage from './pages/AdminGlobalPage';
import AdminOverviewPage from './pages/AdminOverviewPage';
import AdminPeoplePage from './pages/AdminPeoplePage';
import AdminPlaceholderPage from './pages/AdminPlaceholderPage';
import AdminProfilePage from './pages/AdminProfilePage';
import BuffaloWorkerDashboardPage from './pages/BuffaloWorkerDashboardPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import CustomerBillsPage from './pages/CustomerBillsPage';
import CustomerHomePage from './pages/CustomerHomePage';
import CustomerMilkPage from './pages/CustomerMilkPage';
import CustomerProfilePage from './pages/CustomerProfilePage';
import DeliveryDashboardPage from './pages/DeliveryDashboardPage';
import FarmerDashboardPage from './pages/FarmerDashboardPage';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import RoleHomePage from './pages/RoleHomePage';

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/register"
              element={
                <RedirectIfAuthenticated>
                  <RegisterPage />
                </RedirectIfAuthenticated>
              }
            />
            <Route
              path="/login"
              element={
                <RedirectIfAuthenticated>
                  <LoginPage />
                </RedirectIfAuthenticated>
              }
            />

            {/* Forced password change after admin reset */}
            <Route element={<RequireAuth allowMustChange />}>
              <Route path="/change-password" element={<ChangePasswordPage />} />
            </Route>

            {/* Admin routes */}
            <Route element={<RequireRole allowed={['admin']} />}>
              <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
              <Route path="/admin/overview" element={<AdminOverviewPage />} />
              <Route path="/admin/people" element={<AdminPeoplePage />} />
              <Route
                path="/admin/people/customers/:customerId"
                element={<AdminCustomerDetailPage />}
              />
              <Route
                path="/admin/people/farmers/:farmerId"
                element={<AdminFarmerDetailPage />}
              />
              <Route
                path="/admin/people/delivery/:workerId"
                element={<AdminDeliveryPersonDetailPage />}
              />
              <Route
                path="/admin/people/buffalo/:workerId"
                element={<AdminBuffaloWorkerDetailPage />}
              />
              <Route
                path="/admin/buffalo"
                element={
                  <AdminPlaceholderPage
                    title="Buffalo"
                    phase="Coming in Phase 5"
                    description="Active buffaloes, daily production, seller claim comparisons, and calf management will appear here in Phase 5."
                  />
                }
              />
              <Route path="/admin/global" element={<AdminGlobalPage />} />
              <Route path="/admin/profile" element={<AdminProfilePage />} />
            </Route>

            {/* Customer Dashboard (Phase 2) */}
            <Route element={<RequireRole allowed={['customer']} />}>
              <Route path="/customer" element={<CustomerHomePage />} />
              <Route path="/customer/milk" element={<CustomerMilkPage />} />
              <Route path="/customer/bills" element={<CustomerBillsPage />} />
              <Route path="/customer/profile" element={<CustomerProfilePage />} />
            </Route>
            <Route element={<RequireRole allowed={['delivery']} />}>
              <Route path="/delivery" element={<DeliveryDashboardPage />} />
            </Route>
            <Route element={<RequireRole allowed={['grazing']} />}>
              <Route path="/grazing" element={<RoleHomePage role="grazing" />} />
            </Route>
            <Route element={<RequireRole allowed={['farmer']} />}>
              <Route path="/farmer" element={<FarmerDashboardPage />} />
            </Route>
            <Route element={<RequireRole allowed={['buffalo']} />}>
              <Route path="/buffalo" element={<BuffaloWorkerDashboardPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}
