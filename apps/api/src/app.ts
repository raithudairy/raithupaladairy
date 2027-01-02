import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, HttpError, notFoundHandler } from './middleware/errorHandler.js';
import { createGlobalApiRateLimiter, type RateLimitConfig } from './middleware/rateLimit.js';
import { adminOverviewRouter } from './routes/adminOverview.js';
import { adminPeopleRouter } from './routes/adminPeople.js';
import { createAuthRouter } from './routes/auth.js';
import { billsRouter } from './routes/bills.js';
import { buffaloesRouter } from './routes/buffaloes.js';
import { deliveryCollectionsRouter } from './routes/deliveryCollections.js';
import { expensesRouter } from './routes/expenses.js';
import { farmersRouter } from './routes/farmers.js';
import { healthRouter } from './routes/health.js';
import { productsRouter } from './routes/products.js';
import { createMeRouter } from './routes/me.js';
import { exportsRouter } from './routes/exports.js';
import { milkEntriesRouter } from './routes/milkEntries.js';
import { milkPriceRouter } from './routes/milkPrice.js';
import { notificationsRouter } from './routes/notifications.js';
import { paymentsRouter } from './routes/payments.js';
import { settingsRouter } from './routes/settings.js';
import { shopSalesRouter } from './routes/shopSales.js';
import { workersRouter } from './routes/workers.js';

export interface CreateAppOptions {
  rateLimit?: Partial<RateLimitConfig>;
  disableRequestLogging?: boolean;
  trustProxy?: boolean | number;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const app = express();

  app.disable('x-powered-by');
  if (options.trustProxy !== undefined) {
    app.set('trust proxy', options.trustProxy);
  } else if (env.NODE_ENV === 'production') {
    // Render sits behind a single reverse proxy hop; trust it so req.ip reflects the real client IP
    app.set('trust proxy', 1);
  }
  app.use(helmet());
  app.use(compression());

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new HttpError(403, `Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (!options.disableRequestLogging && env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        const durationMs = Date.now() - start;
        console.info(`[http] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms`);
      });
      next();
    });
  }

  const rateLimitConfig: RateLimitConfig = {
    windowMs: options.rateLimit?.windowMs ?? env.RATE_LIMIT_WINDOW_MS,
    loginMax: options.rateLimit?.loginMax ?? env.RATE_LIMIT_LOGIN_MAX,
    registerMax: options.rateLimit?.registerMax ?? env.RATE_LIMIT_REGISTER_MAX,
    refreshMax: options.rateLimit?.refreshMax ?? env.RATE_LIMIT_REFRESH_MAX,
    overallMax: options.rateLimit?.overallMax ?? env.RATE_LIMIT_OVERALL_MAX,
    otpMax: options.rateLimit?.otpMax ?? env.RATE_LIMIT_OTP_MAX,
    forgotMax: options.rateLimit?.forgotMax ?? env.RATE_LIMIT_FORGOT_MAX,
  };

  app.use(healthRouter);
  app.use(createGlobalApiRateLimiter(env.NODE_ENV));
  app.use('/auth', createAuthRouter(rateLimitConfig));
  app.use(createMeRouter(rateLimitConfig));
  app.use(notificationsRouter);
  app.use('/admin/people', adminPeopleRouter);
  app.use(milkPriceRouter);
  app.use(settingsRouter);
  app.use(exportsRouter);
  app.use(milkEntriesRouter);
  app.use(billsRouter);
  app.use(paymentsRouter);
  app.use(farmersRouter);
  app.use(workersRouter);
  app.use(buffaloesRouter);
  app.use(deliveryCollectionsRouter);
  app.use(shopSalesRouter);
  app.use(productsRouter);
  app.use(expensesRouter);
  app.use(adminOverviewRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
