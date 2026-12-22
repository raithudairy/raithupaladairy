import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  formatLitres,
  type BuffaloListResponse,
  type BuffaloStateFilter,
  type BuffaloStatus,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
  TextField,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle, type StatusKey } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

const STATUS_OPTIONS: BuffaloStatus[] = ['milk_giving', 'dry', 'pregnant'];

function mapStatusChip(status: BuffaloStatus): StatusKey {
  if (status === 'milk_giving') return 'Milk-giving';
  if (status === 'pregnant') return 'Pregnant';
  return 'Dry';
}

export default function AdminBuffaloScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<AdminStackParamList>>();
  const [filter, setFilter] = useState<BuffaloStateFilter>('active');
  const [data, setData] = useState<BuffaloListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add Buffalo modal
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [sellerLitres, setSellerLitres] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [status, setStatus] = useState<BuffaloStatus>('milk_giving');
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<BuffaloListResponse>(`/buffaloes?state=${filter}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load buffaloes.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleAdd = async () => {
    setAddError(null);
    if (!name.trim() || !breed.trim()) {
      setAddError('Name and breed are required.');
      return;
    }
    const sellerNum = sellerLitres.trim() ? Number(sellerLitres) : 0;
    if (!Number.isFinite(sellerNum) || sellerNum < 0) {
      setAddError('Enter a valid seller-reported daily milk in litres.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/admin/buffaloes', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          breed: breed.trim(),
          sellerReportedMl: Math.round(sellerNum * 1000),
          deliveryDate: deliveryDate.trim() || null,
          status,
        }),
      });
      setAddOpen(false);
      setName('');
      setBreed('');
      setSellerLitres('');
      setDeliveryDate('');
      await load();
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Could not add buffalo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('tabBuffalo')}
        userName={user?.name}
        showBell
        rightSlot={
          <Pressable
            onPress={() => {
              setAddError(null);
              setAddOpen(true);
            }}
            style={styles.addBtn}
            accessibilityLabel={t('addBuffaloBtn')}
          >
            <MaterialIcons name="add" size={22} color={colors['on-primary']} />
          </Pressable>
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
        <View style={styles.filterRow}>
          <Pressable
            onPress={() => setFilter('active')}
            style={[styles.filterChip, filter === 'active' && styles.filterChipActive]}
          >
            <Text
              style={textStyle('label-md', lang, filter === 'active' ? colors['on-primary'] : colors['on-surface'])}
            >
              {t('activeBadge')}{data?.counts ? ` (${data.counts.active})` : ''}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setFilter('archived')}
            style={[styles.filterChip, filter === 'archived' && styles.filterChipActive]}
          >
            <Text
              style={textStyle('label-md', lang, filter === 'archived' ? colors['on-primary'] : colors['on-surface'])}
            >
              {t('buffaloSold')} / {t('buffaloDeceased')}{data?.counts ? ` (${data.counts.soldOrDeceased})` : ''}
            </Text>
          </Pressable>
        </View>

        {error ? <Banner tone="error" text={error} /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>{t('commonLoading')}</Text>
          </Card>
        ) : (data?.buffaloes.length ?? 0) === 0 ? (
          <Card>
            <EmptyState
              icon="agriculture"
              title={filter === 'active' ? 'No active buffaloes yet.' : 'No sold or deceased buffaloes.'}
            />
          </Card>
        ) : (
          data!.buffaloes.map((b) => (
            <Pressable
              key={b.id}
              onPress={() =>
                navigation.navigate('AdminBuffaloDetail', { buffaloId: b.id, initialName: b.name })
              }
            >
              <Card>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                      {b.name}
                    </Text>
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {b.breed}
                      {b.daysSinceDelivery !== null ? ` · Day ${b.daysSinceDelivery}` : ''}
                    </Text>
                  </View>
                  <StatusChip
                    status={b.state === 'active' ? mapStatusChip(b.status) : 'Sold/Deceased'}
                    label={
                      b.state === 'active'
                        ? undefined
                        : b.state === 'sold'
                          ? 'Sold'
                          : 'Deceased'
                    }
                  />
                </View>

                <View style={styles.metaRow}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    Today: {formatLitres(b.todayTotalMl)}
                  </Text>
                  {b.sellerReportedMl > 0 ? (
                    <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                      Seller claim: {formatLitres(b.sellerReportedMl)}/day
                    </Text>
                  ) : null}
                  <MaterialIcons name="chevron-right" size={18} color={colors['on-surface-variant']} />
                </View>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollScreen>

      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Add Buffalo</Text>
            {addError ? <Banner tone="error" text={addError} /> : null}
            <TextField label="Name" value={name} onChangeText={setName} placeholder="e.g. Godavari" />
            <TextField label="Breed" value={breed} onChangeText={setBreed} placeholder="e.g. Murrah" />
            <TextField
              label="Seller-reported daily milk (L, optional)"
              value={sellerLitres}
              onChangeText={setSellerLitres}
              placeholder="e.g. 10"
              keyboardType="decimal-pad"
            />
            <TextField
              label="Delivery date (YYYY-MM-DD, optional)"
              value={deliveryDate}
              onChangeText={setDeliveryDate}
              placeholder="2026-10-15"
            />
            <View style={styles.statusRow}>
              {STATUS_OPTIONS.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setStatus(s)}
                  style={[styles.filterChip, status === s && styles.filterChipActive]}
                >
                  <Text style={textStyle('label-sm', lang, status === s ? colors['on-primary'] : colors['on-surface'])}>
                    {mapStatusChip(s)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setAddOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Create" onPress={() => void handleAdd()} loading={saving} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { flexDirection: 'row', gap: spacing['gutter-sm'] },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing['gutter-xs'],
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(47, 79, 47, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
  },
  actionRow: { flexDirection: 'row', gap: spacing['gutter-sm'], marginTop: 4 },
});
