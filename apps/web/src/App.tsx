import { useCallback, useEffect, useState } from 'react';
import type { HealthResponse } from '@raithupaladairy/shared';
import { APP_NAME } from '@raithupaladairy/shared';

type CheckState =
  | { status: 'loading' }
  | { status: 'ok'; data: HealthResponse }
  | { status: 'error'; message: string };

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000').replace(
  /\/$/,
  '',
);

const DB_BADGE_MAP: Record<
  HealthResponse['database']['status'],
  { label: string; classes: string }
> = {
  connected: {
    label: 'Connected',
    classes:
      'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm',
  },
  connecting: {
    label: 'Connecting',
    classes:
      'px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm',
  },
  unconfigured: {
    label: 'Unconfigured',
    classes:
      'px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm',
  },
  disconnected: {
    label: 'Disconnected',
    classes:
      'px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm',
  },
};

function formatIst(isoTimestamp: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(isoTimestamp));
  } catch {
    return isoTimestamp;
  }
}

export default function App() {
  const [state, setState] = useState<CheckState>({ status: 'loading' });

  const checkHealth = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      const data = (await response.json()) as HealthResponse;
      setState({ status: 'ok', data });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach API health endpoint';
      setState({ status: 'error', message });
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const apiBadge =
    state.status === 'ok'
      ? {
          label: 'Healthy',
          classes:
            'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm',
        }
      : state.status === 'error'
        ? {
            label: 'Unreachable',
            classes:
              'px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm',
          }
        : {
            label: 'Checking',
            classes:
              'px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm',
          };

  return (
    <div className="min-h-screen bg-background text-on-background flex flex-col justify-between p-gutter-md sm:p-page-margin">
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between gap-gutter-md py-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              water_drop
            </span>
          </div>
          <div>
            <p className="font-headline text-title-lg text-on-surface">{APP_NAME}</p>
            <p className="font-body text-body-md text-on-surface-variant">
              Phase 0 · System Health Check
            </p>
          </div>
        </div>
        <span className={apiBadge.classes}>{apiBadge.label}</span>
      </header>

      <main className="max-w-3xl w-full mx-auto my-gutter-lg flex flex-col gap-gutter-lg">
        <section className="bg-surface-container rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-on-surface">
              Fresh milk, honest accounts
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant">
              Foundation setup is running. This page verifies design tokens loaded from{' '}
              <code className="px-1.5 py-0.5 rounded-sm bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface">
                @raithupaladairy/ui-tokens
              </code>{' '}
              and calls the backend{' '}
              <code className="px-1.5 py-0.5 rounded-sm bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface">
                /health
              </code>{' '}
              endpoint.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-outline-variant">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface-variant">
                API endpoint
              </span>
              <span className="font-body text-body-md text-on-surface break-all">
                {API_BASE_URL}/health
              </span>
            </div>
            <button
              type="button"
              onClick={() => void checkHealth()}
              disabled={state.status === 'loading'}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 transition-opacity duration-state-change ease-state-change disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                refresh
              </span>
              <span>{state.status === 'loading' ? 'Checking...' : 'Check again'}</span>
            </button>
          </div>
        </section>

        <section
          aria-live="polite"
          className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-sm text-on-surface">API Status</h2>
            {state.status === 'ok' && (
              <span className={DB_BADGE_MAP[state.data.database.status].classes}>
                DB: {DB_BADGE_MAP[state.data.database.status].label}
              </span>
            )}
          </div>

          {state.status === 'loading' && (
            <div className="flex items-center gap-gutter-sm py-gutter-md text-on-surface-variant">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                hourglass_top
              </span>
              <span className="font-body text-body-lg">Contacting API server...</span>
            </div>
          )}

          {state.status === 'error' && (
            <div className="rounded-md bg-error-container border border-error p-gutter-md flex items-start gap-gutter-sm">
              <span
                className="material-symbols-outlined text-title-lg text-on-error-container shrink-0"
                aria-hidden="true"
              >
                error
              </span>
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-label text-label-lg text-on-error-container">
                  Could not reach the API
                </p>
                <p className="font-body text-body-md text-on-error-container">{state.message}</p>
              </div>
            </div>
          )}

          {state.status === 'ok' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-md">
                <p className="font-label text-label-md text-on-surface-variant">Service</p>
                <p className="font-title text-title-md text-on-surface mt-gutter-xs">
                  {state.data.service}
                </p>
              </div>
              <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-md">
                <p className="font-label text-label-md text-on-surface-variant">Environment</p>
                <p className="font-title text-title-md text-on-surface mt-gutter-xs">
                  {state.data.environment}
                </p>
              </div>
              <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-md">
                <p className="font-label text-label-md text-on-surface-variant">Uptime</p>
                <p className="font-title text-title-md text-on-surface tabular-nums mt-gutter-xs">
                  {state.data.uptimeSeconds}s
                </p>
              </div>
              <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-md">
                <p className="font-label text-label-md text-on-surface-variant">
                  Last Checked (IST)
                </p>
                <p className="font-title text-title-md text-on-surface tabular-nums mt-gutter-xs">
                  {formatIst(state.data.timestamp)}
                </p>
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="max-w-3xl w-full mx-auto py-gutter-sm text-center font-body text-body-md text-on-surface-variant">
        {APP_NAME} · Phase 0 foundation only (no features enabled yet)
      </footer>
    </div>
  );
}
