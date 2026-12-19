import { describe, expect, it } from 'vitest';
import type { UserRole } from '@raithupaladairy/shared';
import { getHomeGroupForRole, resolveRouteGroup } from '../lib/roleRouting';

describe('roleRouting', () => {
  it('routes unauthenticated users to auth', () => {
    expect(resolveRouteGroup(null)).toBe('auth');
  });

  it('routes deactivated users to auth even if role is set', () => {
    expect(
      resolveRouteGroup({
        role: 'customer',
        isActive: false,
        mustChangePassword: false,
      }),
    ).toBe('auth');
  });

  it('forces password change before entering any role dashboard', () => {
    const roles: UserRole[] = ['admin', 'customer', 'delivery', 'farmer', 'buffalo', 'grazing'];
    for (const role of roles) {
      expect(
        resolveRouteGroup({
          role,
          isActive: true,
          mustChangePassword: true,
        }),
      ).toBe('change-password');
    }
  });

  it('maps every active role to its dedicated route group', () => {
    const expected: Array<[UserRole, string]> = [
      ['admin', 'admin'],
      ['customer', 'customer'],
      ['delivery', 'delivery'],
      ['farmer', 'farmer'],
      ['buffalo', 'buffalo'],
      ['grazing', 'grazing'],
    ];

    for (const [role, group] of expected) {
      expect(getHomeGroupForRole(role)).toBe(group);
      expect(
        resolveRouteGroup({
          role,
          isActive: true,
          mustChangePassword: false,
        }),
      ).toBe(group);
    }
  });
});
