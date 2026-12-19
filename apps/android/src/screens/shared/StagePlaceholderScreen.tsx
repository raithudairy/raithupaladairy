import { StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import AppHeader from '../../components/AppHeader';
import { Card, PrimaryButton, ScrollScreen } from '../../components/UIPrimitives';

/**
 * Temporary Stage A landing screen for roles built in Stage B (delivery, farmer, buffalo)
 * and Stage C (admin) so role routing and notifications can be verified immediately.
 */
export default function StagePlaceholderScreen({
  title,
  stageLabel,
}: {
  title: string;
  stageLabel: string;
}) {
  const { user, logout } = useAuth();
  const { lang, t } = useLanguage();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader title={title} userName={user?.name} showLanguageToggle showBell />
      <ScrollScreen>
        <Card style={styles.card}>
          <View style={styles.iconCircle}>
            <MaterialIcons name="construction" size={32} color={colors['on-accent-container']} />
          </View>
          <Text style={[textStyle('headline-sm', lang, colors['on-surface']), styles.center]}>
            {t('stagePendingTitle')} ({stageLabel})
          </Text>
          <Text style={[textStyle('body-md', lang, colors['on-surface-variant']), styles.center]}>
            {t('stagePendingBody')}
          </Text>
          {user ? (
            <Text style={textStyle('label-md', lang, colors.primary)}>
              Signed in as {user.name} ({user.role})
            </Text>
          ) : null}
        </Card>

        <PrimaryButton
          label={t('signOut')}
          variant="danger"
          icon="logout"
          onPress={() => void logout()}
        />
      </ScrollScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: spacing['gutter-xl'],
    gap: spacing['gutter-sm'],
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: borderRadius.full,
    backgroundColor: colors['accent-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    textAlign: 'center',
  },
});
