import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireRole,
} from './components/RouteGuards';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { ToastProvider } from './context/ToastContext';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';

const AdminBuffaloDetailPage = lazy(() => import('./pages/AdminBuffaloDetailPage'));
const AdminBuffaloPage = lazy(() => import('./pages/AdminBuffaloPage'));
const AdminBuffaloWorkerDetailPage = lazy(() => import('./pages/AdminBuffaloWorkerDetailPage'));
const AdminCustomerDetailPage = lazy(() => import('./pages/AdminCustomerDetailPage'));
const AdminDeliveryPersonDetailPage = lazy(() => import('./pages/AdminDeliveryPersonDetailPage'));
const AdminExpensesPage = lazy(() => import('./pages/AdminExpensesPage'));
const AdminFarmerDetailPage = lazy(() => import('./pages/AdminFarmerDetailPage'));
const AdminGlobalPage = lazy(() => import('./pages/AdminGlobalPage'));
const AdminOverviewPage = lazy(() => import('./pages/AdminOverviewPage'));
const AdminPeoplePage = lazy(() => import('./pages/AdminPeoplePage'));
const AdminProfilePage = lazy(() => import('./pages/AdminProfilePage'));
const BuffaloWorkerDashboardPage = lazy(() => import('./pages/BuffaloWorkerDashboardPage'));
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage'));
const CustomerBillsPage = lazy(() => import('./pages/CustomerBillsPage'));
const CustomerHomePage = lazy(() => import('./pages/CustomerHomePage'));
const CustomerMilkPage = lazy(() => import('./pages/CustomerMilkPage'));
const CustomerProfilePage = lazy(() => import('./pages/CustomerProfilePage'));
const DeliveryDashboardPage = lazy(() => import('./pages/DeliveryDashboardPage'));
const FarmerDashboardPage = lazy(() => import('./pages/FarmerDashboardPage'));
const RoleHomePage = lazy(() => import('./pages/RoleHomePage'));

function RouteRobotsMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    meta.content = pathname === '/' ? 'index, follow' : 'noindex, nofollow';
  }, [pathname]);
  return null;
}

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-background text-on-surface-variant flex items-center justify-center font-body text-body-md">
      Loading...
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
          <RouteRobotsMeta />
          <Suspense fallback={<RouteLoadingFallback />}>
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
              <Route path="/admin/buffalo" element={<AdminBuffaloPage />} />
              <Route path="/admin/buffalo/:buffaloId" element={<AdminBuffaloDetailPage />} />
              <Route path="/admin/expenses" element={<AdminExpensesPage />} />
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
          </Suspense>
        </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}
