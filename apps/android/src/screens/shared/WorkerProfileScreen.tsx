import { Alert, StyleSheet, Text, View } from 'react-native';
import { formatIndianPhone } from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  AvatarInitials,
  Banner,
  Card,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { colors, spacing, textStyle } from '../../theme/tokens';

const ROLE_LABELS: Record<string, string> = {
  delivery: 'Delivery Person',
  farmer: 'Farmer Supplier',
  buffalo: 'Buffalo Worker',
  grazing: 'Grazing Worker',
  admin: 'Admin',
  customer: 'Customer',
};

export default function WorkerProfileScreen() {
  const { user, logout, updateLanguagePreference } = useAuth();
  const { lang, t } = useLanguage();

  if (!user) return null;

  const confirmLogout = () => {
    Alert.alert(t('signOutConfirmTitle'), t('signOutConfirmBody'), [
      { text: t('commonCancel'), style: 'cancel' },
      { text: t('signOut'), style: 'destructive', onPress: () => void logout() },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader title={t('profileTitle')} userName={user.name} showBell />
      <ScrollScreen>
        <Card>
          <View style={styles.row}>
            <AvatarInitials name={user.name} size={56} tone="container" />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {user.name}
              </Text>
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                {formatIndianPhone(user.phone)}
              </Text>
              <StatusChip status="Active" label={ROLE_LABELS[user.role] ?? user.role} />
            </View>
          </View>
          <Banner tone="info" text={t('profileReadOnlyNote')} icon="info" />
        </Card>

        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('languageTitle')}
          </Text>
          <View style={styles.langRow}>
            <PrimaryButton
              label="English"
              variant={lang === 'en' ? 'primary' : 'outline'}
              onPress={() => void updateLanguagePreference('en')}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label="తెలుగు"
              variant={lang === 'te' ? 'primary' : 'outline'}
              onPress={() => void updateLanguagePreference('te')}
              style={{ flex: 1 }}
            />
          </View>
        </Card>

        <Card>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('forgotWorkerNote')}
          </Text>
        </Card>

        <PrimaryButton
          label={t('signOut')}
          variant="danger"
          icon="logout"
          onPress={confirmLogout}
        />
      </ScrollScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-md'],
  },
  langRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
});
