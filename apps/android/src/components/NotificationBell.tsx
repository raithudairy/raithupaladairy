import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatIstDateTime,
  type NotificationDTO,
  type NotificationsListResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { apiFetch } from '../lib/api';
import { getNotificationVisual } from '../lib/notifications';
import {
  borderRadius,
  colors,
  spacing,
  textStyle,
  touchTargetMin,
} from '../theme/tokens';
import { EmptyState } from './UIPrimitives';

export default function NotificationBell() {
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCount = useCallback(async () => {
    try {
      const res = await apiFetch<NotificationsListResponse>('/notifications?unreadOnly=true', {
        retryOnWakeUp: false,
      });
      setUnreadCount(res.unreadCount);
    } catch {
      // Silent background poll failure
    }
  }, []);

  const loadList = useCallback(
    async (filterUnread: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<NotificationsListResponse>(
          `/notifications?unreadOnly=${filterUnread ? 'true' : 'false'}`,
        );
        setItems(res.items);
        setUnreadCount(res.unreadCount);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load notifications');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadCount();
    const id = setInterval(() => {
      void loadCount();
    }, 60_000);
    return () => clearInterval(id);
  }, [loadCount]);

  const handleOpen = () => {
    setOpen(true);
    void loadList(unreadOnly);
  };

  const handleToggleFilter = (nextUnreadOnly: boolean) => {
    setUnreadOnly(nextUnreadOnly);
    void loadList(nextUnreadOnly);
  };

  const handleMarkRead = async (notif: NotificationDTO) => {
    if (notif.isRead) return;
    try {
      await apiFetch(`/notifications/${notif.id}/read`, { method: 'PATCH' });
      setUnreadCount((c) => Math.max(0, c - 1));
      setItems((prev) =>
        unreadOnly
          ? prev.filter((item) => item.id !== notif.id)
          : prev.map((item) => (item.id === notif.id ? { ...item, isRead: true } : item)),
      );
    } catch {
      // Ignore error
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      setUnreadCount(0);
      setItems((prev) =>
        unreadOnly ? [] : prev.map((item) => ({ ...item, isRead: true })),
      );
    } catch {
      // Ignore error
    }
  };

  return (
    <>
      <Pressable
        onPress={handleOpen}
        accessibilityRole="button"
        accessibilityLabel={`${t('notificationsTitle')}${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        style={({ pressed }) => [styles.bellBtn, pressed && { backgroundColor: colors['surface-container'] }]}
      >
        <MaterialIcons name="notifications-none" size={24} color={colors['on-surface']} />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
          </View>
        ) : null}
      </Pressable>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {t('notificationsTitle')}
            </Text>
            <Pressable
              onPress={() => setOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={t('commonClose')}
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={24} color={colors['on-surface']} />
            </Pressable>
          </View>

          <View style={styles.filterBar}>
            <View style={styles.filterTabs}>
              <Pressable
                onPress={() => handleToggleFilter(false)}
                style={[styles.filterChip, !unreadOnly && styles.filterChipActive]}
              >
                <Text
                  style={textStyle(
                    'label-md',
                    lang,
                    !unreadOnly ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {t('allTab')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => handleToggleFilter(true)}
                style={[styles.filterChip, unreadOnly && styles.filterChipActive]}
              >
                <Text
                  style={textStyle(
                    'label-md',
                    lang,
                    unreadOnly ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {t('unreadOnly')} ({unreadCount})
                </Text>
              </Pressable>
            </View>
            {unreadCount > 0 ? (
              <Pressable onPress={() => void handleMarkAllRead()}>
                <Text style={textStyle('label-md', lang, colors.primary)}>
                  {t('markAllRead')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : error ? (
            <View style={{ padding: spacing['gutter-md'] }}>
              <Text style={textStyle('body-md', lang, colors.error)}>{error}</Text>
            </View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingBottom: spacing['gutter-xl'] }}
              ListEmptyComponent={
                <EmptyState icon="notifications-none" title={t('noNotifications')} />
              }
              ItemSeparatorComponent={() => <View style={styles.sep} />}
              renderItem={({ item }) => {
                const visual = getNotificationVisual(item.type);
                return (
                  <Pressable
                    onPress={() => void handleMarkRead(item)}
                    style={[
                      styles.row,
                      !item.isRead && { backgroundColor: colors['success-container'] },
                    ]}
                  >
                    <View style={[styles.iconWrap, { backgroundColor: visual.bgColor }]}>
                      <MaterialIcons name={visual.iconName} size={20} color={visual.fgColor} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                        {visual.label}
                      </Text>
                      <Text style={textStyle('body-md', lang, colors['on-surface'])}>
                        {item.message}
                      </Text>
                      <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                        {formatIstDateTime(item.createdAt)}
                      </Text>
                    </View>
                    {!item.isRead ? <View style={styles.unreadDot} /> : null}
                  </Pressable>
                );
              }}
            />
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: colors['on-error'],
    fontSize: 10,
    fontWeight: '700',
  },
  modalSafe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  modalHeader: {
    minHeight: 56,
    paddingHorizontal: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
  },
  closeBtn: {
    width: touchTargetMin,
    height: touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    padding: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  filterTabs: {
    flexDirection: 'row',
    gap: spacing['gutter-xs'],
  },
  filterChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sep: {
    height: 1,
    backgroundColor: colors['outline-variant'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing['gutter-md'],
    gap: spacing['gutter-sm'],
    backgroundColor: colors['surface-container-lowest'],
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    marginTop: 6,
  },
});
