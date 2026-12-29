import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  EXPORT_RESOURCES,
  formatInr,
  formatIstDateTime,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type AppSettingsDTO,
  type BulkBillGenerateResponse,
  type BulkBillPreviewResponse,
  type EmailQueueSummaryDTO,
  type ExportResource,
  type MilkPriceResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  MonthSelector,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
  TextField,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { formatRupeeInputToPaise } from '../../lib/calendar';
import { downloadAndShareCsv } from '../../lib/pdf';
import { colors, spacing, textStyle } from '../../theme/tokens';

const EXPORT_LABELS: Record<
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

export default function AdminGlobalScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [priceData, setPriceData] = useState<MilkPriceResponse | null>(null);
  const [priceRupees, setPriceRupees] = useState('');
  const [preview, setPreview] = useState<BulkBillPreviewResponse | null>(null);
  const [emailSummary, setEmailSummary] = useState<EmailQueueSummaryDTO | null>(null);
  const [settings, setSettings] = useState<AppSettingsDTO | null>(null);
  const [eveningHour, setEveningHour] = useState('12');
  const [eveningMinute, setEveningMinute] = useState('0');
  const [tempMin, setTempMin] = useState('30');
  const [tempMax, setTempMax] = useState('45');
  const [lactoMin, setLactoMin] = useState('15');
  const [lactoMax, setLactoMax] = useState('40');
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    try {
      const [priceRes, prevRes, emailRes, settingsRes] = await Promise.all([
        apiFetch<MilkPriceResponse>(`/settings/milk-price?month=${encodeURIComponent(month)}`),
        apiFetch<BulkBillPreviewResponse>(`/admin/bills/preview?month=${encodeURIComponent(month)}`),
        apiFetch<EmailQueueSummaryDTO>('/admin/email-queue/summary'),
        apiFetch<{ settings: AppSettingsDTO }>('/admin/settings'),
      ]);
      setPriceData(priceRes);
      setPriceRupees(
        priceRes.pricePaisePerLitre !== null ? String(priceRes.pricePaisePerLitre / 100) : '',
      );
      setPreview(prevRes);
      setEmailSummary(emailRes);
      setSettings(settingsRes.settings);
      setEveningHour(String(settingsRes.settings.eveningStartHourIst));
      setEveningMinute(String(settingsRes.settings.eveningStartMinuteIst));
      setTempMin(String(settingsRes.settings.farmerReadingBounds.thermometerMin));
      setTempMax(String(settingsRes.settings.farmerReadingBounds.thermometerMax));
      setLactoMin(String(settingsRes.settings.farmerReadingBounds.lactometerMin));
      setLactoMax(String(settingsRes.settings.farmerReadingBounds.lactometerMax));
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Could not load global settings.',
      });
    } finally {
      setRefreshing(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const isCurrentMonth = priceData ? month === priceData.currentIstMonth : month === getIstMonth();

  const handleSavePrice = async () => {
    const paise = formatRupeeInputToPaise(priceRupees);
    if (paise === null) {
      setToast({ tone: 'error', text: 'Enter a valid milk price in rupees.' });
      return;
    }
    setBusy(true);
    setToast(null);
    try {
      await apiFetch('/settings/milk-price', {
        method: 'PUT',
        body: JSON.stringify({ pricePaisePerLitre: paise }),
      });
      setToast({ tone: 'success', text: `Milk price updated to ${formatInr(paise)}/L for this month.` });
      await load();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Could not update milk price.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBulk = () => {
    if (!preview || preview.eligibleCount === 0) {
      setToast({ tone: 'info', text: 'No eligible customers to bill for this month.' });
      return;
    }
    Alert.alert(
      'Generate bulk bills?',
      `Generate bills for ${preview.eligibleCount} eligible customer${preview.eligibleCount === 1 ? '' : 's'} for ${formatMonthLabel(month)}? Existing bills (${preview.skippedCount}) will be skipped.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate',
          onPress: () => {
            void (async () => {
              setBusy(true);
              setToast(null);
              try {
                const res = await apiFetch<BulkBillGenerateResponse>('/admin/bills/generate-bulk', {
                  method: 'POST',
                  body: JSON.stringify({ month }),
                });
                setToast({
                  tone: 'success',
                  text: `Created ${res.createdCount} bill${res.createdCount === 1 ? '' : 's'} (${res.skippedCount} skipped).`,
                });
                await load();
              } catch (err) {
                setToast({
                  tone: 'error',
                  text: err instanceof ApiError ? err.message : 'Bulk generation failed.',
                });
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleRetryEmail = async (id: string) => {
    setBusy(true);
    try {
      await apiFetch(`/admin/email-queue/${id}/retry`, { method: 'POST' });
      setToast({ tone: 'success', text: 'Email re-queued for retry.' });
      await load();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Retry failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearFailedEmails = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ deletedCount: number }>('/admin/email-queue/failed', {
        method: 'DELETE',
      });
      setToast({
        tone: 'success',
        text: `Cleared ${res.deletedCount} failed email${res.deletedCount === 1 ? '' : 's'}.`,
      });
      await load();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Could not clear failed emails.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setBusy(true);
    setToast(null);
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
      setToast({ tone: 'success', text: t('settingsUpdatedMsg') });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : t('settingsUpdateError'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (resource: ExportResource) => {
    setBusy(true);
    setToast(null);
    try {
      const useMonth = EXPORT_LABELS[resource].monthly;
      const qs = useMonth ? `?format=csv&month=${encodeURIComponent(month)}` : '?format=csv';
      const filename = `raithupaladairy-${resource}-${useMonth ? month : 'all'}.csv`;
      await downloadAndShareCsv(`/admin/exports/${resource}${qs}`, filename);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not export CSV.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader title={t('tabGlobal')} userName={user?.name} showBell />
      <ScrollScreen
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            colors={[colors.primary]}
          />
        }
      >
        <View style={{ alignSelf: 'flex-start' }}>
          <MonthSelector month={month} onChange={setMonth} />
        </View>

        {toast ? <Banner tone={toast.tone} text={toast.text} /> : null}

        {/* Milk Price */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Customer Milk Price ({formatMonthLabel(month)})
            </Text>
            {priceData?.isInherited ? <StatusChip status="Partially paid" label="Inherited" /> : null}
          </View>
          <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
            {priceData?.pricePaisePerLitre != null
              ? `${formatInr(priceData.pricePaisePerLitre)} / L`
              : 'Not set'}
          </Text>
          {isCurrentMonth ? (
            <>
              <TextField
                label="New price per litre (₹)"
                value={priceRupees}
                onChangeText={setPriceRupees}
                keyboardType="decimal-pad"
                placeholder="e.g. 72"
              />
              <PrimaryButton
                label="Update Current Month Price"
                loading={busy}
                onPress={() => void handleSavePrice()}
              />
            </>
          ) : (
            <Banner tone="info" text="Past months keep their recorded price and cannot be changed." />
          )}
        </Card>

        {/* Bulk Bill Generation */}
        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            Generate Bills · {formatMonthLabel(month)}
          </Text>
          <View style={styles.countsRow}>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Eligible</Text>
              <Text style={textStyle('headline-sm', lang, colors.primary)}>
                {preview?.eligibleCount ?? 0}
              </Text>
            </View>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Already billed</Text>
              <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                {preview?.skippedCount ?? 0}
              </Text>
            </View>
          </View>

          {preview && preview.items.length > 0 ? (
            <View style={{ gap: 6 }}>
              {preview.items.slice(0, 5).map((item) => (
                <View key={item.customerId} style={styles.previewRow}>
                  <Text style={textStyle('body-md', lang, colors['on-surface'])}>
                    {item.customerName}
                  </Text>
                  <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                    {formatLitres(item.totalMl)} · {formatInr(item.finalAmountPaise)}
                    {item.alreadyExists ? ' (skip)' : ''}
                  </Text>
                </View>
              ))}
              {preview.items.length > 5 ? (
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  + {preview.items.length - 5} more customer(s)
                </Text>
              ) : null}
            </View>
          ) : null}

          <PrimaryButton
            label={`Generate ${preview?.eligibleCount ?? 0} Eligible Bills`}
            icon="receipt-long"
            loading={busy}
            disabled={!preview || preview.eligibleCount === 0}
            onPress={handleGenerateBulk}
          />
        </Card>

        {/* Email Queue Summary */}
        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            Email Queue (Brevo)
          </Text>
          {emailSummary ? (
            <>
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                Sent today: {emailSummary.sentTodayCount} / {emailSummary.dailyLimit} · Pending:{' '}
                {emailSummary.pendingCount} · Failed: {emailSummary.failedCount}
              </Text>
              {emailSummary.failedCount > 0 ? (
                <PrimaryButton
                  label={`${t('clearFailedBtn')} (${emailSummary.failedCount})`}
                  variant="danger"
                  icon="delete-sweep"
                  loading={busy}
                  onPress={() => void handleClearFailedEmails()}
                />
              ) : null}
              {emailSummary.recentFailed.length > 0 ? (
                <View style={{ gap: spacing['gutter-sm'], paddingTop: 4 }}>
                  {emailSummary.recentFailed.map((f) => (
                    <View key={f.id} style={styles.failedBox}>
                      <View style={{ flex: 1 }}>
                        <Text style={textStyle('label-md', lang, colors['on-error-container'])}>
                          {f.subject}
                        </Text>
                        <Text style={textStyle('label-sm', lang, colors['on-error-container'])}>
                          {f.to} ({f.attempts}/{f.maxAttempts})
                        </Text>
                      </View>
                      <PrimaryButton
                        label="Retry"
                        variant="outline"
                        onPress={() => void handleRetryEmail(f.id)}
                        style={{ minHeight: 38, paddingHorizontal: 12 }}
                      />
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          ) : (
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>Loading...</Text>
          )}
        </Card>

        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('sessionTimingsTitle')}
          </Text>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('lastRecordedBackup')}:{' '}
            {settings?.lastBackupAt ? `${formatIstDateTime(settings.lastBackupAt)} IST` : t('notRecordedYet')}
          </Text>
          <View style={styles.pairRow}>
            <View style={{ flex: 1 }}>
              <TextField label={t('eveningHourIst')} value={eveningHour} onChangeText={setEveningHour} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label={t('eveningMin')} value={eveningMinute} onChangeText={setEveningMinute} keyboardType="number-pad" />
            </View>
          </View>
          <View style={styles.pairRow}>
            <View style={{ flex: 1 }}>
              <TextField label={t('tempMin')} value={tempMin} onChangeText={setTempMin} keyboardType="decimal-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label={t('tempMax')} value={tempMax} onChangeText={setTempMax} keyboardType="decimal-pad" />
            </View>
          </View>
          <View style={styles.pairRow}>
            <View style={{ flex: 1 }}>
              <TextField label={t('lactoMin')} value={lactoMin} onChangeText={setLactoMin} keyboardType="decimal-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label={t('lactoMax')} value={lactoMax} onChangeText={setLactoMax} keyboardType="decimal-pad" />
            </View>
          </View>
          <PrimaryButton label={t('saveSettingsBtn')} loading={busy} onPress={() => void handleSaveSettings()} />
        </Card>

        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('csvExportsTitle')} ({formatMonthLabel(month)})
          </Text>
          <View style={styles.exportsGrid}>
            {EXPORT_RESOURCES.map((resource) => (
              <PrimaryButton
                key={resource}
                label={t(EXPORT_LABELS[resource].labelKey)}
                variant="outline"
                icon="download"
                disabled={busy}
                onPress={() => void handleExport(resource)}
                style={{ minWidth: '47%', flexGrow: 1 }}
              />
            ))}
          </View>
        </Card>
      </ScrollScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  countsRow: {
    flexDirection: 'row',
    gap: spacing['gutter-xl'],
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  failedBox: {
    backgroundColor: colors['error-container'],
    borderRadius: 12,
    padding: spacing['gutter-sm'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  pairRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  exportsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
  },
});
