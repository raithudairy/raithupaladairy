import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import NotificationBell from './NotificationBell';
import { AvatarInitials, ConnectingBanner, LanguageToggle } from './UIPrimitives';

export default function AppHeader({
  title,
  userName,
  showBrandIcon = false,
  showLanguageToggle = false,
  showBell = true,
  disableProfileTap = false,
  onBack,
  rightSlot,
}: {
  title: string;
  userName?: string;
  showBrandIcon?: boolean;
  showLanguageToggle?: boolean;
  showBell?: boolean;
  disableProfileTap?: boolean;
  onBack?: () => void;
  rightSlot?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { lang } = useLanguage();
  const { user } = useAuth();
  const navigation = useNavigation<{ navigate: (name: string) => void }>();

  const handleAvatarPress = () => {
    if (disableProfileTap) return;
    if (user?.role === 'admin') {
      navigation.navigate('AdminProfile');
    } else {
      navigation.navigate('Profile');
    }
  };

  return (
    <View style={[styles.wrap, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <View style={styles.left}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <MaterialIcons name="arrow-back" size={22} color={colors['on-surface']} />
            </Pressable>
          ) : null}
          {showBrandIcon ? (
            <View style={styles.brandIcon}>
              <MaterialIcons name="water-drop" size={20} color={colors['on-primary']} />
            </View>
          ) : null}
          <Text
            style={[textStyle('title-lg', lang, colors['on-surface']), { flexShrink: 1 }]}
            numberOfLines={1}
          >
            {title}
          </Text>
        </View>
        <View style={styles.right}>
          {rightSlot}
          {showLanguageToggle ? <LanguageToggle /> : null}
          {showBell ? <NotificationBell /> : null}
          {userName ? (
            disableProfileTap ? (
              <AvatarInitials name={userName} size={36} />
            ) : (
              <Pressable
                onPress={handleAvatarPress}
                accessibilityRole="button"
                accessibilityLabel="Open profile"
              >
                <AvatarInitials name={userName} size={36} />
              </Pressable>
            )
          ) : null}
        </View>
      </View>
      <ConnectingBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  bar: {
    height: 60,
    paddingHorizontal: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
    flex: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIcon: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
});
