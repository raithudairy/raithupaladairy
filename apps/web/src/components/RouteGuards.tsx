import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { UserRole } from '@raithupaladairy/shared';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function FullScreenLoader() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-gutter-md">
      <div className="flex items-center gap-gutter-sm text-on-surface-variant">
        <span className="material-symbols-outlined text-headline-sm text-primary" aria-hidden="true">
          water_drop
        </span>
        <span className="font-label text-label-lg">{t('commonLoading')}</span>
      </div>
    </div>
  );
}

export function RequireAuth({ allowMustChange = false }: { allowMustChange?: boolean }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <FullScreenLoader />;

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (user.mustChangePassword && !allowMustChange) {
    return <Navigate to="/change-password" replace />;
  }

  return <Outlet />;
}

export function RequireRole({ allowed }: { allowed: UserRole[] }) {
  const { user, isLoading } = useAuth();

  if (isLoading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;

  if (!allowed.includes(user.role)) {
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }

  return <Outlet />;
}

export function RedirectIfAuthenticated({ children }: { children: JSX.Element }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <FullScreenLoader />;
  if (user) {
    if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }
  return children;
}
