import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { resolveRouteGroup } from '../lib/roleRouting';
import ChangePasswordScreen from '../screens/auth/ChangePasswordScreen';
import GrazingComingSoonScreen from '../screens/grazing/GrazingComingSoonScreen';
import StagePlaceholderScreen from '../screens/shared/StagePlaceholderScreen';
import { PrimaryButton } from '../components/UIPrimitives';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import AuthNavigator from './AuthNavigator';
import CustomerTabs from './CustomerTabs';

export default function RootNavigator() {
  const { user, isLoading, isWakingUp, retryBootstrap } = useAuth();
  const { lang, t } = useLanguage();

  if (isLoading) {
    return (
      <View style={styles.loadingWrap}>
        <View style={styles.logoCircle}>
          <MaterialIcons name="water-drop" size={32} color={colors['on-primary']} />
        </View>
        <Text style={textStyle('title-lg', lang, colors['on-surface'])}>{t('brand')}</Text>
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 12 }} />
        <Text style={[textStyle('body-md', lang, colors['on-surface-variant']), styles.center]}>
          {isWakingUp ? t('connectingServer') : t('commonLoading')}
        </Text>
        {isWakingUp ? (
          <View style={styles.wakeBox}>
            <Text style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.center]}>
              {t('connectingHint')}
            </Text>
            <PrimaryButton
              label={t('commonRetry')}
              variant="outline"
              onPress={() => void retryBootstrap()}
            />
          </View>
        ) : null}
      </View>
    );
  }

  const group = resolveRouteGroup(user);

  switch (group) {
    case 'auth':
      return <AuthNavigator />;
    case 'change-password':
      return <ChangePasswordScreen />;
    case 'customer':
      return <CustomerTabs />;
    case 'grazing':
      return <GrazingComingSoonScreen />;
    case 'delivery':
      return <StagePlaceholderScreen title="Delivery" stageLabel="Stage B" />;
    case 'farmer':
      return <StagePlaceholderScreen title="Farmer" stageLabel="Stage B" />;
    case 'buffalo':
      return <StagePlaceholderScreen title="Buffalo Worker" stageLabel="Stage B" />;
    case 'admin':
      return <StagePlaceholderScreen title="Admin" stageLabel="Stage C1" />;
  }
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
  },
  logoCircle: {
    width: 64,
    height: 64,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  center: {
    textAlign: 'center',
  },
  wakeBox: {
    marginTop: spacing['gutter-md'],
    width: '100%',
    maxWidth: 280,
    gap: spacing['gutter-sm'],
  },
});
