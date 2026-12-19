import { Router } from 'express';
import type { HealthResponse } from '@raithupaladairy/shared';
import { getDatabaseStatus } from '../config/db.js';
import { env } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  const payload: HealthResponse = {
    status: 'ok',
    service: 'raithupaladairy-api',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    environment: env.NODE_ENV,
    database: {
      status: getDatabaseStatus(),
    },
  };

  res.status(200).json(payload);
});
