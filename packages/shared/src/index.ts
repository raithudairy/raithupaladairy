/**
 * @raithupaladairy/shared
 *
 * Phase 0 skeleton only. Domain types, Zod schemas, currency/litre helpers,
 * and IST date utilities will be added starting in Phase 1.
 */

export const APP_NAME = 'RaithuPalaDairy' as const;

export const USER_ROLES = [
  'admin',
  'customer',
  'delivery',
  'grazing',
  'farmer',
  'buffalo',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  database: {
    status: 'connected' | 'connecting' | 'disconnected' | 'unconfigured';
  };
}
