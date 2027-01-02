import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  MILK_SESSIONS,
  SHOP_PAYMENT_METHODS,
  computeMilkAmountPaise,
  formatBusinessDate,
  formatInr,
  formatIstTime,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  shiftIstDate,
  type MilkSession,
  type ShopPaymentMethod,
  type ShopSaleDTO,
  type ShopSalesResponse,
} from '@raithupaladairy/shared';
import KeyboardModalContainer from '../KeyboardModalContainer';
import {
  Banner,
  Card,
  EmptyState,
  PrimaryButton,
} from '../UIPrimitives';
import { useLanguage } from '../../i18n/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';
import ShopMonthCalendar from './ShopMonthCalendar';

const QTY_CHIPS = [
  { label: '+¼ L', ml: 250 },
  { label: '+½ L', ml: 500 },
  { label: '+¾ L', ml: 750 },
  { label: '+1 L', ml: 1000 },
  { label: '+2 L', ml: 2000 },
] as const;

function getDefaultSession(): MilkSession {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  return hour % 24 >= 12 ? 'evening' : 'morning';
}

interface AdminShopSalesSectionProps {
  month: string;
  refreshKey?: number;
}

export default function AdminShopSalesSection({ month, refreshKey = 0 }: AdminShopSalesSectionProps) {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [data, setData] = useState<ShopSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ShopSaleDTO | null>(null);
  const [quantityMl, setQuantityMl] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<ShopPaymentMethod>('cash');
  const [saleDate, setSaleDate] = useState(getIstDate());
  const [saleSession, setSaleSession] = useState<MilkSession>(getDefaultSession());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayItems, setDayItems] = useState<ShopSaleDTO[]>([]);
  const [dayLoading, setDayLoading] = useState(false);

  const loadDay = useCallback(async (dateStr: string) => {
    setDayLoading(true);
    try {
      const res = await apiFetch<ShopSalesResponse>(
        `/admin/shop-sales?month=${encodeURIComponent(dateStr.slice(0, 7))}&date=${encodeURIComponent(dateStr)}&limit=100`,
      );
      setDayItems(res.items);
    } catch {
      setDayItems([]);
    } finally {
      setDayLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedDate(null);
  }, [month]);

  useEffect(() => {
    if (selectedDate) void loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<ShopSalesResponse>(
        `/admin/shop-sales?month=${encodeURIComponent(month)}&limit=50`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load shop sales.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load, refreshKey]);

  const openAdd = (defaultDate?: string) => {
    setEditing(null);
    setQuantityMl(0);
    setPaymentMethod('cash');
    setSaleDate(defaultDate ?? selectedDate ?? data?.todayIst ?? getIstDate());
    setSaleSession(getDefaultSession());
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (sale: ShopSaleDTO) => {
    setEditing(sale);
    setQuantityMl(sale.quantityMl);
    setPaymentMethod(sale.paymentMethod);
    setSaleDate(sale.date);
    setSaleSession(sale.session);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    setFormError(null);
    if (quantityMl <= 0) {
      setFormError(t('buildQtyGtZero'));
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await apiFetch<ShopSaleDTO>(`/admin/shop-sales/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            date: saleDate,
            session: saleSession,
            quantityMl,
            paymentMethod,
          }),
        });
        showToast(t('shopSaleUpdatedMsg'));
      } else {
        await apiFetch<ShopSaleDTO>('/admin/shop-sales', {
          method: 'POST',
          body: JSON.stringify({
            date: saleDate,
            session: saleSession,
            quantityMl,
            paymentMethod,
          }),
        });
        showToast(t('shopSaleAddedMsg'));
      }
      setModalOpen(false);
      await load();
      if (selectedDate) await loadDay(selectedDate);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save shop sale.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (sale: ShopSaleDTO) => {
    Alert.alert(
      t('shopDeleteSaleTitle'),
      `${formatLitres(sale.quantityMl)} · ${formatInr(sale.amountPaise)} (${sale.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')
      })`,
      [
        { text: t('commonCancel'), style: 'cancel' },
        {
          text: t('deleteBtn'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/admin/shop-sales/${sale.id}`, { method: 'DELETE' });
                showToast(t('shopSaleDeletedMsg'));
                await load();
                if (selectedDate) await loadDay(selectedDate);
              } catch (err) {
                const msg = err instanceof ApiError ? err.message : 'Could not delete shop sale.';
                setError(msg);
                showToast(msg, 'error');
              }
            })();
          },
        },
      ],
    );
  };

  const todayIst = data?.todayIst ?? getIstDate();
  const activePrice = editing?.pricePaisePerLitre ?? data?.pricePaisePerLitre ?? null;
  const previewAmount =
    activePrice !== null && quantityMl > 0
      ? computeMilkAmountPaise(quantityMl, activePrice)
      : 0;

  const dayByDate = new Map((data?.byDay ?? []).map((d) => [d.date, d]));
  const selectedDayTotalMl = dayItems.reduce((s, x) => s + x.quantityMl, 0);
  const selectedDayCashPaise = dayItems.filter((x) => x.paymentMethod === 'cash').reduce((s, x) => s + x.amountPaise, 0);
  const selectedDayUpiPaise = dayItems.filter((x) => x.paymentMethod === 'upi').reduce((s, x) => s + x.amountPaise, 0);

  return (
    <View style={styles.container}>
      {selectedDate ? (
        <View style={{ gap: spacing['gutter-sm'] }}>
          <View style={styles.rowBetween}>
            <Pressable
              onPress={() => setSelectedDate(null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 }}
            >
              <MaterialIcons name="arrow-back" size={20} color={colors.primary} />
              <Text style={textStyle('label-lg', lang, colors.primary)}>Back</Text>
            </Pressable>
            <PrimaryButton
              label={t('shopAddMilkBtn')}
              disabled={data?.pricePaisePerLitre === null}
              onPress={() => openAdd(selectedDate)}
            />
          </View>
          <Card>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {formatBusinessDate(selectedDate)}
            </Text>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              Total: {formatLitres(selectedDayTotalMl)} · {formatInr(selectedDayCashPaise + selectedDayUpiPaise)}
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              Cash {formatInr(selectedDayCashPaise)} · UPI {formatInr(selectedDayUpiPaise)}
            </Text>
          </Card>
          {dayLoading ? (
            <Card><Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>{t('commonLoading')}</Text></Card>
          ) : dayItems.length === 0 ? (
            <Card><EmptyState icon="water-drop" title={`No milk sales on ${formatBusinessDate(selectedDate)}`} /></Card>
          ) : (
            dayItems.map((sale) => (
              <Card key={sale.id}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                      {formatLitres(sale.quantityMl)} · {formatInr(sale.amountPaise)}
                    </Text>
                    <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                      {sale.session === 'morning' ? t('morning') : t('evening')} · {sale.paymentMethod.toUpperCase()} · {formatIstTime(sale.createdAt)}
                    </Text>
                  </View>
                  <View style={styles.iconActions}>
                    <Pressable onPress={() => openEdit(sale)} style={styles.iconBtn}>
                      <MaterialIcons name="edit" size={20} color={colors['on-surface-variant']} />
                    </Pressable>
                    <Pressable onPress={() => confirmDelete(sale)} style={styles.iconBtn}>
                      <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                    </Pressable>
                  </View>
                </View>
              </Card>
            ))
          )}
        </View>
      ) : (
        <>
      {/* Top action & global price */}
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('shopSalesTitle')}
          </Text>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('shopGlobalPriceLabel')}:{' '}
            {data?.pricePaisePerLitre != null ? `${formatInr(data.pricePaisePerLitre)} / L` : '—'}
          </Text>
        </View>
        <PrimaryButton
          label={t('shopAddMilkBtn')}
          disabled={data?.pricePaisePerLitre === null}
          onPress={() => openAdd()}
        />
      </View>

      {data && data.pricePaisePerLitre === null ? (
        <Banner tone="warning" text={t('shopNoPriceWarning')} />
      ) : null}

      {error ? <Banner tone="error" text={error} /> : null}

      {/* Today & Month summaries */}
      <Card>
        <View style={styles.rowBetween}>
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {t('shopTodayTotal')} ({formatBusinessDate(todayIst)})
          </Text>
          <View style={styles.qtyBadge}>
            <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
              {formatLitres(data?.todaySummary.totalMl ?? 0)}
            </Text>
          </View>
        </View>
        <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
          {loading ? '—' : formatInr(data?.todaySummary.totalAmountPaise ?? 0)}
        </Text>
        <View style={styles.splitRow}>
          <View style={styles.splitPill}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('shopCashLabel')}
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              {formatInr(data?.todaySummary.cashPaise ?? 0)}
            </Text>
          </View>
          <View style={styles.splitPill}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('shopUpiLabel')}
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              {formatInr(data?.todaySummary.upiPaise ?? 0)}
            </Text>
          </View>
        </View>
      </Card>

      <Card variant="cream">
        <View style={styles.rowBetween}>
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {t('shopMonthTotal')} ({formatMonthLabel(month)})
          </Text>
          <View style={[styles.qtyBadge, { backgroundColor: colors['secondary-container'] }]}>
            <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
              {formatLitres(data?.monthSummary.totalMl ?? 0)}
            </Text>
          </View>
        </View>
        <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
          {loading ? '—' : formatInr(data?.monthSummary.totalAmountPaise ?? 0)}
        </Text>
        <View style={styles.splitRow}>
          <View style={styles.splitPill}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('shopCashLabel')}
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              {formatInr(data?.monthSummary.cashPaise ?? 0)}
            </Text>
          </View>
          <View style={styles.splitPill}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('shopUpiLabel')}
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              {formatInr(data?.monthSummary.upiPaise ?? 0)}
            </Text>
          </View>
        </View>
      </Card>

      {/* Sales entries */}
      <Text style={textStyle('title-md', lang, colors['on-surface'])}>
        {t('shopRecordedEntriesTitle')} ({data?.total ?? 0})
      </Text>

      {loading ? (
        <Card>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('commonLoading')}
          </Text>
        </Card>
      ) : !data || data.items.length === 0 ? (
        <Card>
          <EmptyState icon="storefront" title={t('shopNoSalesYet')} />
        </Card>
      ) : (
        data.items.map((sale) => (
          <Card key={sale.id}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.badgeRow}>
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {formatLitres(sale.quantityMl)}
                  </Text>
                  <Text style={textStyle('title-md', lang, colors.primary)}>
                    {formatInr(sale.amountPaise)}
                  </Text>
                  <View
                    style={[
                      styles.methodBadge,
                      sale.paymentMethod === 'cash'
                        ? { backgroundColor: colors['success-container'] }
                        : { backgroundColor: colors['secondary-container'] },
                    ]}
                  >
                    <Text
                      style={textStyle(
                        'label-sm',
                        lang,
                        sale.paymentMethod === 'cash'
                          ? colors['on-success-container']
                          : colors['on-secondary-container'],
                      )}
                    >
                      {sale.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                    </Text>
                  </View>
                </View>
                <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                  {formatBusinessDate(sale.date)} ·{' '}
                  {sale.session === 'morning' ? t('morning') : t('evening')} ·{' '}
                  {formatIstTime(sale.createdAt)}
                </Text>
              </View>
              <View style={styles.iconActions}>
                <Pressable
                  onPress={() => openEdit(sale)}
                  style={styles.iconBtn}
                  accessibilityLabel={t('editBtn')}
                >
                  <MaterialIcons name="edit" size={20} color={colors['on-surface-variant']} />
                </Pressable>
                <Pressable
                  onPress={() => confirmDelete(sale)}
                  style={styles.iconBtn}
                  accessibilityLabel={t('deleteBtn')}
                >
                  <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                </Pressable>
              </View>
            </View>
          </Card>
        ))
      )}

      <ShopMonthCalendar
        month={month}
        todayIst={todayIst}
        title="Milk Sales Calendar"
        getDayMeta={(date) => {
          const d = dayByDate.get(date);
          if (!d || d.entryCount === 0) return { primary: '', hasData: false };
          return {
            primary: formatLitres(d.totalMl),
            secondary: formatInr(d.totalAmountPaise),
            hasData: true,
          };
        }}
        onSelectDate={(date) => setSelectedDate(date)}
      />
        </>
      )}

      {/* Add / Edit modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardModalContainer>
          <View style={styles.rowBetween}>
            <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
              {editing ? t('shopEditSaleTitle') : t('shopAddMilkBtn')}
            </Text>
            <Pressable onPress={() => setModalOpen(false)} style={styles.iconBtn}>
              <MaterialIcons name="close" size={22} color={colors['on-surface-variant']} />
            </Pressable>
          </View>

          {formError ? <Banner tone="error" text={formError} /> : null}

          {/* Session pills */}
          <View style={styles.splitRow}>
            {MILK_SESSIONS.map((s) => {
              const active = saleSession === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => setSaleSession(s)}
                  style={[styles.choiceBtn, active && styles.choiceBtnActive]}
                >
                  <Text
                    style={textStyle(
                      'label-md',
                      lang,
                      active ? colors['on-primary'] : colors['on-surface'],
                    )}
                  >
                    {s === 'morning' ? t('morning') : t('evening')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Date stepper (default today) */}
          <View style={styles.dateStepper}>
            <Pressable
              onPress={() => setSaleDate((prev) => shiftIstDate(prev, -1))}
              style={styles.iconBtn}
            >
              <MaterialIcons name="chevron-left" size={24} color={colors['on-surface']} />
            </Pressable>
            <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
              {formatBusinessDate(saleDate)}
              {saleDate === todayIst ? ` (${t('farmerSupplyTodayBtn')})` : ''}
            </Text>
            <Pressable
              onPress={() =>
                setSaleDate((prev) => {
                  const next = shiftIstDate(prev, 1);
                  return next <= todayIst ? next : prev;
                })
              }
              disabled={saleDate >= todayIst}
              style={[styles.iconBtn, saleDate >= todayIst && { opacity: 0.35 }]}
            >
              <MaterialIcons name="chevron-right" size={24} color={colors['on-surface']} />
            </Pressable>
          </View>

          {/* Additive quantity builder */}
          <View style={styles.rowBetween}>
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              {t('selectedQuantity')}: {formatLitres(quantityMl)}
              {quantityMl > 0 && activePrice !== null ? ` · ${formatInr(previewAmount)}` : ''}
            </Text>
            <Pressable onPress={() => setQuantityMl(0)}>
              <Text style={textStyle('label-sm', lang, colors.primary)}>{t('clearBtn')}</Text>
            </Pressable>
          </View>
          <View style={styles.qtyGrid}>
            {QTY_CHIPS.map((chip) => (
              <Pressable
                key={chip.ml}
                onPress={() => setQuantityMl((prev) => prev + chip.ml)}
                style={styles.qtyChip}
              >
                <Text style={textStyle('label-sm', lang, colors['on-surface'])}>{chip.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Payment method: Cash / UPI */}
          <Text style={textStyle('label-md', lang, colors['on-surface'])}>
            {t('shopPaymentMethodLabel')}
          </Text>
          <View style={styles.splitRow}>
            {SHOP_PAYMENT_METHODS.map((m) => {
              const active = paymentMethod === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setPaymentMethod(m)}
                  style={[styles.choiceBtn, active && styles.choiceBtnActive]}
                >
                  <MaterialIcons
                    name={m === 'cash' ? 'payments' : 'qr-code-2'}
                    size={18}
                    color={active ? colors['on-primary'] : colors['on-surface']}
                  />
                  <Text
                    style={textStyle(
                      'label-lg',
                      lang,
                      active ? colors['on-primary'] : colors['on-surface'],
                    )}
                  >
                    {m === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.splitRow}>
            <PrimaryButton
              label={t('commonCancel')}
              variant="outline"
              onPress={() => setModalOpen(false)}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label={t('commonSubmit')}
              loading={saving}
              disabled={quantityMl <= 0}
              onPress={() => void handleSubmit()}
              style={{ flex: 1 }}
            />
          </View>
        </KeyboardModalContainer>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing['gutter-sm'],
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  qtyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors['success-container'],
  },
  splitRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  splitPill: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  methodBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  iconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBtn: {
    flex: 1,
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  choiceBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dateStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
    paddingHorizontal: 4,
    minHeight: touchTargetMin,
  },
  qtyGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  qtyChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
