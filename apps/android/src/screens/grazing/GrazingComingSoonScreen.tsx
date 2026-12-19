import { StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import AppHeader from '../../components/AppHeader';
import { Card, PrimaryButton, ScrollScreen } from '../../components/UIPrimitives';

/**
 * Phase 4B (Grazing Worker) is intentionally deferred.
 * No camera capture, photo upload, attendance or wage UI is built here.
 */
export default function GrazingComingSoonScreen() {
  const { user, logout, updateLanguagePreference } = useAuth();
  const { lang, t } = useLanguage();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('grazingTitle')}
        userName={user?.name}
        showBell
      />
      <ScrollScreen>
        <Card style={styles.card}>
          <View style={styles.iconCircle}>
            <MaterialIcons name="grass" size={36} color={colors['on-primary-container']} />
          </View>
          <Text style={[textStyle('headline-md', lang, colors['on-surface']), styles.center]}>
            {t('comingSoonTitle')}
          </Text>
          <Text style={[textStyle('body-lg', lang, colors['on-surface-variant']), styles.center]}>
            {t('comingSoonBody')}
          </Text>
          {user ? (
            <View style={styles.userPill}>
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                {user.name} · {user.phone}
              </Text>
            </View>
          ) : null}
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
    gap: spacing['gutter-md'],
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: borderRadius.full,
    backgroundColor: colors['primary-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    textAlign: 'center',
  },
  userPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
  },
  langRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
});
