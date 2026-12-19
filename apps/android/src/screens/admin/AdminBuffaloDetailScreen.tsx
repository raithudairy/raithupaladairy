import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  formatBusinessDate,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  type BuffaloDetailResponse,
  type BuffaloStatus,
  type CalfDTO,
  type CalfSex,
  type MilkSession,
} from '@raithupaladairy/shared';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  PrimaryButton,
  StatusChip,
  TextField,
} from '../../components/UIPrimitives';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle, touchTargetMin, type StatusKey } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

type Props = NativeStackScreenProps<AdminStackParamList, 'AdminBuffaloDetail'>;
const STATUS_OPTIONS: BuffaloStatus[] = ['milk_giving', 'dry', 'pregnant'];

function mapStatusChip(status: BuffaloStatus): StatusKey {
  if (status === 'milk_giving') return 'Milk-giving';
  if (status === 'pregnant') return 'Pregnant';
  return 'Dry';
}

export default function AdminBuffaloDetailScreen({ route, navigation }: Props) {
  const { buffaloId, initialName } = route.params;
  const { lang } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [detail, setDetail] = useState<BuffaloDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Add/Edit production modal
  const [prodOpen, setProdOpen] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodDate, setProdDate] = useState(getIstDate());
  const [prodSession, setProdSession] = useState<MilkSession>('morning');
  const [prodLitres, setProdLitres] = useState('4');
  const [prodError, setProdError] = useState<string | null>(null);

  // Edit buffalo modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBreed, setEditBreed] = useState('');
  const [editSellerL, setEditSellerL] = useState('');
  const [editStatus, setEditStatus] = useState<BuffaloStatus>('milk_giving');

  // Mark Sold/Deceased modal
  const [stateOpen, setStateOpen] = useState(false);
  const [targetState, setTargetState] = useState<'sold' | 'deceased'>('sold');
  const [stateDate, setStateDate] = useState(getIstDate());
  const [stateReason, setStateReason] = useState('');

  // Add calf modal
  const [calfOpen, setCalfOpen] = useState(false);
  const [calfName, setCalfName] = useState('');
  const [calfDob, setCalfDob] = useState(getIstDate());
  const [calfSex, setCalfSex] = useState<CalfSex>('female');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<BuffaloDetailResponse>(
        `/admin/buffaloes/${buffaloId}?month=${encodeURIComponent(month)}`,
      );
      setDetail(res);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load buffalo details.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [buffaloId, month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleSaveProduction = async () => {
    setProdError(null);
    const litres = Number(prodLitres);
    if (!Number.isFinite(litres) || litres <= 0) {
      setProdError('Enter a valid quantity in litres.');
      return;
    }
    setBusy(true);
    try {
      const quantityMl = Math.round(litres * 1000);
      if (editingProdId) {
        await apiFetch(`/admin/buffalo-production/${editingProdId}`, {
          method: 'PATCH',
          body: JSON.stringify({ date: prodDate.trim(), session: prodSession, quantityMl }),
        });
        setToast({ tone: 'success', text: 'Production updated.' });
      } else {
        await apiFetch(`/buffaloes/${buffaloId}/production`, {
          method: 'POST',
          body: JSON.stringify({ date: prodDate.trim(), session: prodSession, quantityMl }),
        });
        setToast({ tone: 'success', text: 'Production saved.' });
      }
      setProdOpen(false);
      await load();
    } catch (err) {
      setProdError(err instanceof ApiError ? err.message : 'Could not save production.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteProd = (entryId: string, label: string) => {
    Alert.alert('Delete production?', `Remove ${label}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/admin/buffalo-production/${entryId}`, { method: 'DELETE' });
              setToast({ tone: 'success', text: 'Production entry deleted.' });
              await load();
            } catch (err) {
              setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Delete failed.' });
            }
          })();
        },
      },
    ]);
  };

  const handleEditBuffalo = async () => {
    setBusy(true);
    try {
      const sellerNum = Number(editSellerL || '0');
      await apiFetch(`/admin/buffaloes/${buffaloId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          breed: editBreed.trim(),
          sellerReportedMl: Math.round(sellerNum * 1000),
          status: editStatus,
        }),
      });
      setEditOpen(false);
      setToast({ tone: 'success', text: 'Buffalo updated.' });
      await load();
    } catch (err) {
      setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not update buffalo.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkState = async () => {
    setBusy(true);
    try {
      await apiFetch(`/admin/buffaloes/${buffaloId}/state`, {
        method: 'POST',
        body: JSON.stringify({
          state: targetState,
          date: stateDate.trim() || null,
          reason: stateReason.trim() || null,
        }),
      });
      setStateOpen(false);
      setToast({ tone: 'success', text: `Marked as ${targetState}.` });
      await load();
    } catch (err) {
      setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not update state.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAddCalf = async () => {
    if (!calfName.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/buffaloes/${buffaloId}/calves`, {
        method: 'POST',
        body: JSON.stringify({ name: calfName.trim(), dob: calfDob.trim(), sex: calfSex }),
      });
      setCalfOpen(false);
      setCalfName('');
      setToast({ tone: 'success', text: 'Calf added.' });
      await load();
    } catch (err) {
      setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Could not add calf.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkGrown = (calf: CalfDTO) => {
    Alert.alert('Mark calf grown?', `Move ${calf.name} into grown calf history?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark grown',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/admin/calves/${calf.id}/mark-grown`, {
                method: 'POST',
                body: JSON.stringify({ grownOn: getIstDate() }),
              });
              setToast({ tone: 'success', text: `${calf.name} marked as grown.` });
              await load();
            } catch (err) {
              setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Action failed.' });
            }
          })();
        },
      },
    ]);
  };

  const handlePromoteCalf = (calf: CalfDTO) => {
    Alert.alert('Promote female calf?', `Add ${calf.name} to the main Buffaloes list carrying mother & DOB?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Promote',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/admin/calves/${calf.id}/promote`, {
                method: 'POST',
                body: JSON.stringify({ status: 'dry' }),
              });
              setToast({ tone: 'success', text: `${calf.name} promoted to Buffaloes list.` });
              await load();
            } catch (err) {
              setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Promote failed.' });
            }
          })();
        },
      },
    ]);
  };

  const buf = detail?.buffalo;
  const comp = detail?.comparison;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors['on-surface']} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-lg', lang, colors['on-surface'])} numberOfLines={1}>
            {buf?.name ?? initialName ?? 'Buffalo'}
          </Text>
          {buf ? (
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {buf.breed}
              {buf.daysSinceDelivery !== null ? ` · Day ${buf.daysSinceDelivery}` : ''}
            </Text>
          ) : null}
        </View>
        {buf ? (
          <StatusChip
            status={buf.state === 'active' ? mapStatusChip(buf.status) : 'Sold/Deceased'}
            label={buf.state === 'active' ? undefined : buf.state === 'sold' ? 'Sold' : 'Deceased'}
          />
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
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

        {/* Seller Claim vs Reality */}
        {comp ? (
          <Card variant="cream">
            <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
              Seller Claim vs Actual Average
            </Text>
            <View style={styles.actionRow}>
              <View style={{ flex: 1 }}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Seller claim</Text>
                <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                  {formatLitres(comp.sellerReportedMl)}/day
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Actual avg</Text>
                <Text style={textStyle('title-lg', lang, colors['on-success-container'])}>
                  {comp.actualAverageDailyMl !== null ? `${formatLitres(comp.actualAverageDailyMl)}/day` : '—'}
                </Text>
              </View>
            </View>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {comp.basisLabel}
              {comp.differenceMl !== null
                ? ` · Diff: ${comp.differenceMl >= 0 ? '+' : ''}${formatLitres(Math.abs(comp.differenceMl))}`
                : ''}
            </Text>
          </Card>
        ) : null}

        {/* Actions */}
        {buf?.state === 'active' ? (
          <View style={styles.actionsWrap}>
            <PrimaryButton
              label="Add Production"
              icon="water-drop"
              onPress={() => {
                setEditingProdId(null);
                setProdDate(getIstDate());
                setProdSession('morning');
                setProdLitres('4');
                setProdError(null);
                setProdOpen(true);
              }}
              style={styles.halfBtn}
            />
            <PrimaryButton
              label="Edit Buffalo"
              icon="edit"
              variant="outline"
              onPress={() => {
                if (!buf) return;
                setEditName(buf.name);
                setEditBreed(buf.breed);
                setEditSellerL(String(buf.sellerReportedMl / 1000));
                setEditStatus(buf.status);
                setEditOpen(true);
              }}
              style={styles.halfBtn}
            />
            <PrimaryButton
              label="Sold / Deceased"
              icon="archive"
              variant="danger"
              onPress={() => {
                setTargetState('sold');
                setStateDate(getIstDate());
                setStateReason('');
                setStateOpen(true);
              }}
              style={styles.halfBtn}
            />
          </View>
        ) : null}

        {/* Daily Production */}
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Production · {formatMonthLabel(month)} ({formatLitres(detail?.monthSummary.totalMl ?? 0)})
            </Text>
          </View>
          {loading ? (
            <View style={{ padding: 16 }}>
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>Loading...</Text>
            </View>
          ) : (detail?.dailyProduction.length ?? 0) === 0 ? (
            <EmptyState icon="water-drop" title="No production recorded for this month." />
          ) : (
            detail!.dailyProduction.map((row, idx) => (
              <View key={row.date} style={[styles.prodRow, idx > 0 && styles.borderTop]}>
                <View style={styles.rowBetween}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatBusinessDate(row.date)}
                  </Text>
                  <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                    {formatLitres(row.totalMl)}
                  </Text>
                </View>
                <View style={styles.sessionLines}>
                  {row.morning ? (
                    <View style={styles.sessionItem}>
                      <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                        M: {formatLitres(row.morning.quantityMl)}
                      </Text>
                      <Pressable
                        onPress={() => {
                          setEditingProdId(row.morning!.id);
                          setProdDate(row.date);
                          setProdSession('morning');
                          setProdLitres(String(row.morning!.quantityMl / 1000));
                          setProdError(null);
                          setProdOpen(true);
                        }}
                      >
                        <MaterialIcons name="edit" size={18} color={colors.primary} />
                      </Pressable>
                      <Pressable
                        onPress={() => confirmDeleteProd(row.morning!.id, `${row.date} Morning`)}
                      >
                        <MaterialIcons name="delete-outline" size={18} color={colors.error} />
                      </Pressable>
                    </View>
                  ) : null}
                  {row.evening ? (
                    <View style={styles.sessionItem}>
                      <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                        E: {formatLitres(row.evening.quantityMl)}
                      </Text>
                      <Pressable
                        onPress={() => {
                          setEditingProdId(row.evening!.id);
                          setProdDate(row.date);
                          setProdSession('evening');
                          setProdLitres(String(row.evening!.quantityMl / 1000));
                          setProdError(null);
                          setProdOpen(true);
                        }}
                      >
                        <MaterialIcons name="edit" size={18} color={colors.primary} />
                      </Pressable>
                      <Pressable
                        onPress={() => confirmDeleteProd(row.evening!.id, `${row.date} Evening`)}
                      >
                        <MaterialIcons name="delete-outline" size={18} color={colors.error} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </Card>

        {/* Calves */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>Calves</Text>
            {buf?.state === 'active' && !detail?.currentCalf ? (
              <PrimaryButton
                label="Add Calf"
                icon="add"
                onPress={() => {
                  setCalfName('');
                  setCalfDob(getIstDate());
                  setCalfSex('female');
                  setCalfOpen(true);
                }}
                style={{ minHeight: 40, paddingHorizontal: 12 }}
              />
            ) : null}
          </View>

          {detail?.currentCalf ? (
            <View style={styles.calfBox}>
              <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                Current: {detail.currentCalf.name} ({detail.currentCalf.sex})
              </Text>
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                DOB: {formatBusinessDate(detail.currentCalf.dob)}
              </Text>
              <PrimaryButton
                label="Mark Grown"
                variant="outline"
                onPress={() => handleMarkGrown(detail.currentCalf!)}
                style={{ marginTop: 4 }}
              />
            </View>
          ) : (
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              No current calf.
            </Text>
          )}

          {(detail?.grownCalves.length ?? 0) > 0 ? (
            <View style={{ gap: 8, paddingTop: 8 }}>
              <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                Grown Calf History ({detail!.grownCalves.length})
              </Text>
              {detail!.grownCalves.map((c) => (
                <View key={c.id} style={styles.calfBox}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {c.name} ({c.sex})
                  </Text>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    DOB: {formatBusinessDate(c.dob)}
                    {c.grownOn ? ` · Grown: ${formatBusinessDate(c.grownOn)}` : ''}
                  </Text>
                  {c.sex === 'female' && !c.promotedBuffaloId ? (
                    <PrimaryButton
                      label="Promote to Buffaloes"
                      variant="outline"
                      onPress={() => handlePromoteCalf(c)}
                      style={{ marginTop: 4, minHeight: 40 }}
                    />
                  ) : c.promotedBuffaloName ? (
                    <Text style={textStyle('label-sm', lang, colors.primary)}>
                      Promoted as {c.promotedBuffaloName}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      </ScrollView>

      {/* Add / Edit Production Modal */}
      <Modal visible={prodOpen} transparent animationType="slide" onRequestClose={() => setProdOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {editingProdId ? 'Edit Production' : 'Add Production'}
            </Text>
            {prodError ? <Banner tone="error" text={prodError} /> : null}
            <TextField label="Date (YYYY-MM-DD)" value={prodDate} onChangeText={setProdDate} />
            <View style={styles.actionRow}>
              {(['morning', 'evening'] as MilkSession[]).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setProdSession(s)}
                  style={[styles.chipBtn, prodSession === s && styles.chipBtnActive, { flex: 1, alignItems: 'center' }]}
                >
                  <Text style={textStyle('label-md', lang, prodSession === s ? colors['on-primary'] : colors['on-surface'])}>
                    {s === 'morning' ? 'Morning' : 'Evening'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField label="Quantity (Litres)" value={prodLitres} onChangeText={setProdLitres} keyboardType="decimal-pad" />
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setProdOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Save" onPress={() => void handleSaveProduction()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Buffalo Modal */}
      <Modal visible={editOpen} transparent animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Edit Buffalo</Text>
            <TextField label="Name" value={editName} onChangeText={setEditName} />
            <TextField label="Breed" value={editBreed} onChangeText={setEditBreed} />
            <TextField label="Seller-reported daily milk (L)" value={editSellerL} onChangeText={setEditSellerL} keyboardType="decimal-pad" />
            <View style={styles.toggleRow}>
              {STATUS_OPTIONS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setEditStatus(s)}
                  style={[styles.chipBtn, editStatus === s && styles.chipBtnActive]}
                >
                  <Text style={textStyle('label-sm', lang, editStatus === s ? colors['on-primary'] : colors['on-surface'])}>
                    {mapStatusChip(s)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setEditOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Save" onPress={() => void handleEditBuffalo()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Sold / Deceased Modal */}
      <Modal visible={stateOpen} transparent animationType="fade" onRequestClose={() => setStateOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Mark Sold / Deceased</Text>
            <View style={styles.actionRow}>
              {(['sold', 'deceased'] as const).map((st) => (
                <Pressable
                  key={st}
                  onPress={() => setTargetState(st)}
                  style={[styles.chipBtn, targetState === st && styles.chipBtnActive, { flex: 1, alignItems: 'center' }]}
                >
                  <Text style={textStyle('label-md', lang, targetState === st ? colors['on-primary'] : colors['on-surface'])}>
                    {st === 'sold' ? 'Sold' : 'Deceased'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField label="Date (YYYY-MM-DD, optional)" value={stateDate} onChangeText={setStateDate} />
            <TextField label="Reason (optional)" value={stateReason} onChangeText={setStateReason} />
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setStateOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Confirm" variant="danger" onPress={() => void handleMarkState()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Calf Modal */}
      <Modal visible={calfOpen} transparent animationType="fade" onRequestClose={() => setCalfOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Add Calf</Text>
            <TextField label="Calf name" value={calfName} onChangeText={setCalfName} />
            <TextField label="Date of birth (YYYY-MM-DD)" value={calfDob} onChangeText={setCalfDob} />
            <View style={styles.actionRow}>
              {(['female', 'male'] as CalfSex[]).map((sx) => (
                <Pressable
                  key={sx}
                  onPress={() => setCalfSex(sx)}
                  style={[styles.chipBtn, calfSex === sx && styles.chipBtnActive, { flex: 1, alignItems: 'center' }]}
                >
                  <Text style={textStyle('label-md', lang, calfSex === sx ? colors['on-primary'] : colors['on-surface'])}>
                    {sx === 'female' ? 'Female' : 'Male'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setCalfOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Add" onPress={() => void handleAddCalf()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    minHeight: 60,
    paddingHorizontal: spacing['gutter-xs'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
    backgroundColor: colors.surface,
  },
  iconBtn: { width: touchTargetMin - 4, height: touchTargetMin - 4, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: spacing['gutter-md'], gap: spacing['gutter-md'], paddingBottom: spacing['section'] },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing['gutter-sm'] },
  actionRow: { flexDirection: 'row', gap: spacing['gutter-sm'] },
  actionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['gutter-sm'] },
  halfBtn: { minWidth: '47%', flexGrow: 1 },
  sectionHeader: { padding: spacing['gutter-md'], borderBottomWidth: 1, borderBottomColor: colors['outline-variant'] },
  prodRow: { padding: spacing['gutter-md'], gap: 6 },
  borderTop: { borderTopWidth: 1, borderTopColor: colors['outline-variant'] },
  sessionLines: { flexDirection: 'row', gap: spacing['gutter-lg'] },
  sessionItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  calfBox: {
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-md'],
    gap: 4,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(47, 79, 47, 0.45)', justifyContent: 'center', padding: spacing['gutter-md'] },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
  },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  chipBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
});
