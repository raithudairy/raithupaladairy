import type { PublicUser, UserRole } from '@raithupaladairy/shared';

export type AppRouteGroup =
  | 'auth'
  | 'change-password'
  | 'admin'
  | 'customer'
  | 'delivery'
  | 'farmer'
  | 'buffalo'
  | 'grazing';

export const ROLE_ROUTE_MAP: Record<UserRole, Exclude<AppRouteGroup, 'auth' | 'change-password'>> = {
  admin: 'admin',
  customer: 'customer',
  delivery: 'delivery',
  farmer: 'farmer',
  buffalo: 'buffalo',
  grazing: 'grazing',
};

/**
 * Resolves the top-level navigator group for the current session state.
 * - No user -> 'auth'
 * - Deactivated user (defensive check) -> 'auth'
 * - Forced password change after admin reset -> 'change-password'
 * - Active user -> role-specific navigator group
 */
export function resolveRouteGroup(
  user: Pick<PublicUser, 'role' | 'isActive' | 'mustChangePassword'> | null,
): AppRouteGroup {
  if (!user || !user.isActive) {
    return 'auth';
  }
  if (user.mustChangePassword) {
    return 'change-password';
  }
  return ROLE_ROUTE_MAP[user.role];
}

export function getHomeGroupForRole(
  role: UserRole,
): Exclude<AppRouteGroup, 'auth' | 'change-password'> {
  return ROLE_ROUTE_MAP[role];
}
