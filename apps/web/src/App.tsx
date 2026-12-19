import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireRole,
} from './components/RouteGuards';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import AdminGlobalPage from './pages/AdminGlobalPage';
import AdminPeoplePage from './pages/AdminPeoplePage';
import AdminPlaceholderPage from './pages/AdminPlaceholderPage';
import AdminProfilePage from './pages/AdminProfilePage';
import ChangePasswordPage from './pages/ChangePasswordPage';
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
              <Route path="/admin" element={<Navigate to="/admin/people" replace />} />
              <Route
                path="/admin/overview"
                element={
                  <AdminPlaceholderPage
                    title="Overview"
                    phase="Coming in Phase 2"
                    description="Daily milk totals, monthly bills, payments, revenue, and alerts will appear here once Phase 2 is built."
                  />
                }
              />
              <Route path="/admin/people" element={<AdminPeoplePage />} />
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

            {/* Non-admin role landing placeholders */}
            <Route element={<RequireRole allowed={['customer']} />}>
              <Route path="/customer" element={<RoleHomePage role="customer" />} />
            </Route>
            <Route element={<RequireRole allowed={['delivery']} />}>
              <Route path="/delivery" element={<RoleHomePage role="delivery" />} />
            </Route>
            <Route element={<RequireRole allowed={['grazing']} />}>
              <Route path="/grazing" element={<RoleHomePage role="grazing" />} />
            </Route>
            <Route element={<RequireRole allowed={['farmer']} />}>
              <Route path="/farmer" element={<RoleHomePage role="farmer" />} />
            </Route>
            <Route element={<RequireRole allowed={['buffalo']} />}>
              <Route path="/buffalo" element={<RoleHomePage role="buffalo" />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}
