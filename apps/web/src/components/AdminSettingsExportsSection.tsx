import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  EXPORT_RESOURCES,
  formatIstDateTime,
  formatMonthLabel,
  type AppSettingsDTO,
  type ExportResource,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

const RESOURCE_META: Record<
  ExportResource,
  {
    labelKey:
      | 'exportCustomersCsv'
      | 'exportMilkEntriesCsv'
      | 'exportBillsCsv'
      | 'exportPaymentsCsv'
      | 'exportShopSalesCsv'
      | 'exportProductSalesCsv'
      | 'exportExpensesCsv';
    monthly: boolean;
  }
> = {
  customers: { labelKey: 'exportCustomersCsv', monthly: false },
  'milk-entries': { labelKey: 'exportMilkEntriesCsv', monthly: true },
  bills: { labelKey: 'exportBillsCsv', monthly: true },
  payments: { labelKey: 'exportPaymentsCsv', monthly: true },
  'shop-sales': { labelKey: 'exportShopSalesCsv', monthly: true },
  'product-sales': { labelKey: 'exportProductSalesCsv', monthly: true },
  expenses: { labelKey: 'exportExpensesCsv', monthly: true },
};

export default function AdminSettingsExportsSection({ month }: { month: string }) {
  const { t } = useLanguage();
  const [settings, setSettings] = useState<AppSettingsDTO | null>(null);
  const [eveningHour, setEveningHour] = useState('12');
  const [eveningMinute, setEveningMinute] = useState('0');
  const [tempMin, setTempMin] = useState('30');
  const [tempMax, setTempMax] = useState('45');
  const [lactoMin, setLactoMin] = useState('15');
  const [lactoMax, setLactoMax] = useState('40');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<ExportResource | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ settings: AppSettingsDTO }>('/admin/settings');
      setSettings(res.settings);
      setEveningHour(String(res.settings.eveningStartHourIst));
      setEveningMinute(String(res.settings.eveningStartMinuteIst));
      setTempMin(String(res.settings.farmerReadingBounds.thermometerMin));
      setTempMax(String(res.settings.farmerReadingBounds.thermometerMax));
      setLactoMin(String(res.settings.farmerReadingBounds.lactometerMin));
      setLactoMax(String(res.settings.farmerReadingBounds.lactometerMax));
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Failed to load global settings',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: AppSettingsDTO }>('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          eveningStartHourIst: Number(eveningHour),
          eveningStartMinuteIst: Number(eveningMinute),
          farmerReadingBounds: {
            thermometerMin: Number(tempMin),
            thermometerMax: Number(tempMax),
            lactometerMin: Number(lactoMin),
            lactometerMax: Number(lactoMax),
          },
        }),
      });
      setSettings(res.settings);
      setMsg({ ok: true, text: t('settingsUpdatedMsg') });
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : t('settingsUpdateError'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (resource: ExportResource) => {
    setMsg(null);
    setExporting(resource);
    try {
      const useMonth = RESOURCE_META[resource].monthly;
      const qs = useMonth ? `?format=csv&month=${encodeURIComponent(month)}` : '?format=csv';
      const fallback = `raithupaladairy-${resource}-${useMonth ? month : 'all'}.csv`;
      await downloadAuthorizedFile(`/admin/exports/${resource}${qs}`, fallback);
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not download CSV export',
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-title-lg text-on-surface">
            {t('sessionTimingsTitle')}
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            {t('lastRecordedBackup')}:{' '}
            <span className="font-label text-label-md text-on-surface tabular-nums">
              {settings?.lastBackupAt ? `${formatIstDateTime(settings.lastBackupAt)} IST` : t('notRecordedYet')}
            </span>
          </p>
        </div>
      </div>

      {msg && (
        <div
          role={msg.ok ? 'status' : 'alert'}
          className={
            msg.ok
              ? 'rounded-md bg-success-container text-on-success-container p-gutter-sm px-gutter-md font-label text-label-md'
              : 'rounded-md bg-error-container text-on-error-container p-gutter-sm px-gutter-md font-label text-label-md'
          }
        >
          {msg.text}
        </div>
      )}

      {loading ? (
        <p className="font-body text-body-md text-on-surface-variant">{t('loadingSettings')}</p>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">{t('eveningHourIst')}</span>
              <input
                type="number"
                min={0}
                max={23}
                value={eveningHour}
                onChange={(e) => setEveningHour(e.target.value)}
                className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">{t('eveningMin')}</span>
              <input
                type="number"
                min={0}
                max={59}
                value={eveningMinute}
                onChange={(e) => setEveningMinute(e.target.value)}
                className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">{t('tempMin')}</span>
              <input
                type="number"
                step="0.1"
                value={tempMin}
                onChange={(e) => setTempMin(e.target.value)}
                className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">{t('tempMax')}</span>
              <input
                type="number"
                step="0.1"
                value={tempMax}
                onChange={(e) => setTempMax(e.target.value)}
                className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">{t('lactoMin')}</span>
              <input
                type="number"
                step="0.1"
                value={lactoMin}
                onChange={(e) => setLactoMin(e.target.value)}
                className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">{t('lactoMax')}</span>
              <input
                type="number"
                step="0.1"
                value={lactoMax}
                onChange={(e) => setLactoMax(e.target.value)}
                className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface tabular-nums"
              />
            </label>
          </div>
          <div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
            >
              {saving ? t('commonSaving') : t('saveSettingsBtn')}
            </button>
          </div>
        </form>
      )}

      <div className="border-t border-outline-variant pt-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-headline text-title-md text-on-surface">
            {t('csvExportsTitle')}
          </h3>
          <span className="font-label text-label-sm text-on-surface-variant">
            {t('monthlyExportsHint')} {formatMonthLabel(month)}
          </span>
        </div>
        <div className="flex flex-wrap gap-gutter-sm">
          {EXPORT_RESOURCES.map((resource) => (
            <button
              key={resource}
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport(resource)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-md hover:border-primary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                download
              </span>
              <span>
                {exporting === resource ? t('exportingBtn') : t(RESOURCE_META[resource].labelKey)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}
