/**
 * @raithupaladairy/shared
 *
 * Shared types, Zod validation schemas, phone/money/IST date helpers.
 */

export const APP_NAME = 'RaithuPalaDairy' as const;

export * from './phone.js';
export * from './dates.js';
export * from './money.js';
export * from './milk.js';
export * from './initials.js';
export * from './whatsapp.js';
export * from './i18n.js';
export * from './schemas.js';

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
