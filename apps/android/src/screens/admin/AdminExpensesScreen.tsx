import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  formatBusinessDate,
  formatInr,
  formatIstTime,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  shiftIstDate,
  type ExpenseCategory,
  type ExpenseDTO,
  type ExpensePaymentMethod,
  type ExpensesResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import ExpenseTemplatesCard from '../../components/ExpenseTemplatesCard';
import KeyboardModalContainer from '../../components/KeyboardModalContainer';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  PrimaryButton,
  ScrollScreen,
  TextField,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { formatRupeeInputToPaise } from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';

const PLACE_META: Record<
  ExpenseCategory,
  {
    icon: keyof typeof MaterialIcons.glyphMap;
    labelKey: 'expenseHouse' | 'expenseFarm' | 'expenseField' | 'expenseShop';
    bgColor: string;
    fgColor: string;
  }
> = {
  house: {
    icon: 'home',
    labelKey: 'expenseHouse',
    bgColor: colors['primary-container'],
    fgColor: colors['on-primary-container'],
  },
  farm: {
    icon: 'agriculture',
    labelKey: 'expenseFarm',
    bgColor: colors['success-container'],
    fgColor: colors['on-success-container'],
  },
  field: {
    icon: 'grass',
    labelKey: 'expenseField',
    bgColor: colors['warning-container'],
    fgColor: colors['on-warning-container'],
  },
  shop: {
    icon: 'storefront',
    labelKey: 'expenseShop',
    bgColor: colors['secondary-container'],
    fgColor: colors['on-secondary-container'],
  },
};

export default function AdminExpensesScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const [month, setMonth] = useState(getIstMonth());
  const [searchQuery, setSearchQuery] = useState('');
  const [activePlace, setActivePlace] = useState<ExpenseCategory | null>(null);
  const [data, setData] = useState<ExpensesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseDTO | null>(null);
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('house');
  const [title, setTitle] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getIstDate());
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('cash');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ month, limit: '50' });
      if (activePlace) params.set('category', activePlace);
      const res = await apiFetch<ExpensesResponse>(`/admin/expenses?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load expenses.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [month, activePlace]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const openAdd = (cat: ExpenseCategory) => {
    setEditing(null);
    setFormCategory(cat);
    setTitle('');
    setAmountRupees('');
    setDescription('');
    setDate(data?.todayIst ?? getIstDate());
    setPaymentMethod('cash');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (exp: ExpenseDTO) => {
    setEditing(exp);
    setFormCategory(exp.category);
    setTitle(exp.title);
    setAmountRupees(String(exp.amountPaise / 100));
    setDescription(exp.description ?? '');
    setDate(exp.date);
    setPaymentMethod(exp.paymentMethod);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    setFormError(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }
    const amountPaise = formatRupeeInputToPaise(amountRupees);
    if (amountPaise === null || amountPaise <= 0) {
      setFormError('Enter a valid amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        category: formCategory,
        title: trimmedTitle,
        amountPaise,
        description: description.trim() ? description.trim() : null,
        date,
        paymentMethod,
      };
      if (editing) {
        await apiFetch<ExpenseDTO>(`/admin/expenses/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(t('expenseUpdatedMsg'));
      } else {
        await apiFetch<ExpenseDTO>('/admin/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(t('expenseAddedMsg'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (exp: ExpenseDTO) => {
    Alert.alert(
      t('expenseDeleteTitle'),
      `${exp.title} · ${formatInr(exp.amountPaise)}`,
      [
        { text: t('commonCancel'), style: 'cancel' },
        {
          text: t('deleteBtn'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/admin/expenses/${exp.id}`, { method: 'DELETE' });
                showToast(t('expenseDeletedMsg'));
                await load();
              } catch (err) {
                const msg = err instanceof ApiError ? err.message : 'Could not delete expense.';
                setError(msg);
                showToast(msg, 'error');
              }
            })();
          },
        },
      ],
    );
  };

  const getBucket = (cat: ExpenseCategory) =>
    data?.byCategory.find((b) => b.category === cat) ?? {
      category: cat,
      monthAmountPaise: 0,
      monthCashPaise: 0,
      monthUpiPaise: 0,
      monthCount: 0,
      todayAmountPaise: 0,
      todayCount: 0,
    };

  const todayIst = data?.todayIst ?? getIstDate();
  const monthLabel = formatMonthLabel(month);
  const activeBucket = activePlace ? getBucket(activePlace) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={activePlace ? t(PLACE_META[activePlace].labelKey) : t('tabExpenses')}
        userName={user?.name}
        showBell
        onBack={activePlace ? () => setActivePlace(null) : undefined}
        rightSlot={
          activePlace ? (
            <Pressable
              onPress={() => openAdd(activePlace)}
              style={styles.addHeaderBtn}
              accessibilityLabel={t('expenseAddBtn')}
            >
              <MaterialIcons name="add" size={22} color={colors['on-primary']} />
            </Pressable>
          ) : undefined
        }
      />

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

        {error ? <Banner tone="error" text={error} /> : null}

        {!activePlace ? (
          <>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('expenseAllPlacesHint')}
            </Text>

            {/* 4 Place Cards: House, Farm, Field, Shop */}
            <View style={styles.placeGrid}>
              {EXPENSE_CATEGORIES.map((cat) => {
                const meta = PLACE_META[cat];
                const bucket = getBucket(cat);
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setActivePlace(cat)}
                    style={styles.placeCard}
                  >
                    <View style={styles.rowBetween}>
                      <View style={[styles.placeIcon, { backgroundColor: meta.bgColor }]}>
                        <MaterialIcons name={meta.icon} size={22} color={meta.fgColor} />
                      </View>
                      <MaterialIcons
                        name="chevron-right"
                        size={20}
                        color={colors['on-surface-variant']}
                      />
                    </View>
                    <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                      {t(meta.labelKey)}
                    </Text>
                    <Text style={textStyle('title-lg', lang, colors.primary)}>
                      {loading ? '—' : formatInr(bucket.monthAmountPaise)}
                    </Text>
                    <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                      {bucket.monthCount} {t('expenseEntriesSuffix')}
                    </Text>
                    {(() => {
                      const totalM = data?.monthTotalPaise ?? 0;
                      const pct = totalM > 0 ? Math.round((bucket.monthAmountPaise / totalM) * 100) : 0;
                      return (
                        <View style={{ gap: 2, marginTop: 4 }}>
                          <View style={{ height: 5, borderRadius: 999, backgroundColor: colors['surface-container'], overflow: 'hidden' }}>
                            <View style={{ height: '100%', width: `${pct}%`, backgroundColor: meta.fgColor, borderRadius: 999 }} />
                          </View>
                          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                            {pct}% of month
                          </Text>
                        </View>
                      );
                    })()}
                  </Pressable>
                );
              })}
            </View>

            {/* Overview of all 4 places below */}
            <Card>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {t('expenseOverviewTitle')} ({monthLabel})
              </Text>
              <View style={styles.splitRow}>
                <View style={styles.summaryPill}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {t('expenseTodayTotal')}
                  </Text>
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {loading ? '—' : formatInr(data?.todayTotalPaise ?? 0)}
                  </Text>
                </View>
                <View style={[styles.summaryPill, { backgroundColor: colors['primary-container'] }]}>
                  <Text style={textStyle('label-sm', lang, colors['on-primary-container'])}>
                    {t('expenseMonthTotal')}
                  </Text>
                  <Text style={textStyle('title-md', lang, colors['on-primary-container'])}>
                    {loading ? '—' : formatInr(data?.monthTotalPaise ?? 0)}
                  </Text>
                </View>
              </View>

              <View style={styles.splitRow}>
                <View style={[styles.methodPill, { backgroundColor: colors['success-container'] }]}>
                  <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
                    {t('shopCashLabel')}
                  </Text>
                  <Text style={textStyle('label-md', lang, colors['on-success-container'])}>
                    {formatInr(data?.monthCashPaise ?? 0)}
                  </Text>
                </View>
                <View style={[styles.methodPill, { backgroundColor: colors['secondary-container'] }]}>
                  <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
                    {t('shopUpiLabel')}
                  </Text>
                  <Text style={textStyle('label-md', lang, colors['on-secondary-container'])}>
                    {formatInr(data?.monthUpiPaise ?? 0)}
                  </Text>
                </View>
              </View>

              {EXPENSE_CATEGORIES.map((cat, idx) => {
                const meta = PLACE_META[cat];
                const bucket = getBucket(cat);
                return (
                  <View
                    key={cat}
                    style={[styles.overviewRow, idx > 0 && styles.borderTop]}
                  >
                    <View style={styles.overviewLeft}>
                      <View style={[styles.smallIcon, { backgroundColor: meta.bgColor }]}>
                        <MaterialIcons name={meta.icon} size={18} color={meta.fgColor} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                          {t(meta.labelKey)}
                        </Text>
                        <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                          {bucket.monthCount} {t('expenseEntriesSuffix')} · {t('shopCashLabel')}{' '}
                          {formatInr(bucket.monthCashPaise)} · {t('shopUpiLabel')}{' '}
                          {formatInr(bucket.monthUpiPaise)}
                        </Text>
                      </View>
                    </View>
                    <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                      {formatInr(bucket.monthAmountPaise)}
                    </Text>
                  </View>
                );
              })}
            </Card>
          </>
        ) : (
          <>
            <View style={styles.rowBetween}>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {t(PLACE_META[activePlace].labelKey)}
              </Text>
              <PrimaryButton
                label={t('expenseAddBtn')}
                icon="add"
                onPress={() => openAdd(activePlace)}
              />
            </View>

            <View style={styles.splitRow}>
              <Card style={{ flex: 1 }}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {t('expenseTodayTotal')}
                </Text>
                <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                  {formatInr(activeBucket?.todayAmountPaise ?? 0)}
                </Text>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {activeBucket?.todayCount ?? 0} {t('expenseEntriesSuffix')}
                </Text>
              </Card>
              <Card variant="cream" style={{ flex: 1 }}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {t('expenseMonthTotal')}
                </Text>
                <Text style={textStyle('headline-sm', lang, colors.primary)}>
                  {formatInr(activeBucket?.monthAmountPaise ?? 0)}
                </Text>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {activeBucket?.monthCount ?? 0} {t('expenseEntriesSuffix')}
                </Text>
              </Card>
            </View>

            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('expenseRecentTitle')} ({data?.total ?? 0})
            </Text>
            <TextField
              label="Search"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search title or note..."
            />

            {loading ? (
              <Card>
                <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                  {t('commonLoading')}
                </Text>
              </Card>
            ) : !data || data.items.length === 0 ? (
              <Card>
                <EmptyState icon="account-balance-wallet" title={t('expenseNoEntries')} />
              </Card>
            ) : (
              data.items
                .filter((exp) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    exp.title.toLowerCase().includes(q) ||
                    (exp.description ?? '').toLowerCase().includes(q)
                  );
                })
                .map((exp) => (
                <Card key={exp.id}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.badgeRow}>
                        <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                          {exp.title}
                        </Text>
                        <Text style={textStyle('title-md', lang, colors.primary)}>
                          {formatInr(exp.amountPaise)}
                        </Text>
                        <View
                          style={[
                            styles.methodBadge,
                            exp.paymentMethod === 'cash'
                              ? { backgroundColor: colors['success-container'] }
                              : { backgroundColor: colors['secondary-container'] },
                          ]}
                        >
                          <Text
                            style={textStyle(
                              'label-sm',
                              lang,
                              exp.paymentMethod === 'cash'
                                ? colors['on-success-container']
                                : colors['on-secondary-container'],
                            )}
                          >
                            {exp.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                          </Text>
                        </View>
                      </View>
                      {exp.description ? (
                        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                          {exp.description}
                        </Text>
                      ) : null}
                      <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                        {formatBusinessDate(exp.date)} · {formatIstTime(exp.createdAt)}
                      </Text>
                    </View>
                    <View style={styles.iconActions}>
                      <Pressable
                        onPress={() => openEdit(exp)}
                        style={styles.iconBtn}
                        accessibilityLabel={t('editBtn')}
                      >
                        <MaterialIcons name="edit" size={20} color={colors['on-surface-variant']} />
                      </Pressable>
                      <Pressable
                        onPress={() => confirmDelete(exp)}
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
          </>
        )}
        <ExpenseTemplatesCard onExpenseLogged={() => void load()} />
      </ScrollScreen>

      {/* Add / Edit Expense Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardModalContainer>
          <View style={styles.rowBetween}>
            <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
              {editing ? t('expenseEditTitle') : t('expenseAddBtn')} ·{' '}
              {t(PLACE_META[formCategory].labelKey)}
            </Text>
            <Pressable onPress={() => setModalOpen(false)} style={styles.iconBtn}>
              <MaterialIcons name="close" size={22} color={colors['on-surface-variant']} />
            </Pressable>
          </View>

          {formError ? <Banner tone="error" text={formError} /> : null}

          {/* Date stepper */}
          <Text style={textStyle('label-md', lang, colors['on-surface'])}>
            {t('expenseDateLabel')}
          </Text>
          <View style={styles.dateStepper}>
            <Pressable
              onPress={() => setDate((prev) => shiftIstDate(prev, -1))}
              style={styles.iconBtn}
            >
              <MaterialIcons name="chevron-left" size={24} color={colors['on-surface']} />
            </Pressable>
            <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
              {formatBusinessDate(date)}
              {date === todayIst ? ` (${t('farmerSupplyTodayBtn')})` : ''}
            </Text>
            <Pressable
              onPress={() =>
                setDate((prev) => {
                  const next = shiftIstDate(prev, 1);
                  return next <= todayIst ? next : prev;
                })
              }
              disabled={date >= todayIst}
              style={[styles.iconBtn, date >= todayIst && { opacity: 0.35 }]}
            >
              <MaterialIcons name="chevron-right" size={24} color={colors['on-surface']} />
            </Pressable>
          </View>

          <TextField
            label={t('expenseTitleLabel')}
            value={title}
            onChangeText={setTitle}
            placeholder={t('expenseTitlePlaceholder')}
          />

          <TextField
            label={t('expenseAmountLabel')}
            value={amountRupees}
            onChangeText={setAmountRupees}
            placeholder="0"
            keyboardType="decimal-pad"
          />

          <TextField
            label={t('expenseDescriptionLabel')}
            value={description}
            onChangeText={setDescription}
            placeholder={t('expenseDescriptionPlaceholder')}
          />

          <Text style={textStyle('label-md', lang, colors['on-surface'])}>
            {t('shopPaymentMethodLabel')}
          </Text>
          <View style={styles.splitRow}>
            {EXPENSE_PAYMENT_METHODS.map((m) => {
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
  addHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  placeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
  },
  placeCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    padding: spacing['gutter-md'],
    gap: 6,
  },
  placeIcon: {
    width: 42,
    height: 42,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  summaryPill: {
    flex: 1,
    padding: 12,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    gap: 2,
  },
  methodPill: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: spacing['gutter-sm'],
  },
  overviewLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
    flex: 1,
  },
  smallIcon: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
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
});
