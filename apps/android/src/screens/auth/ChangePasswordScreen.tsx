import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { changePasswordSchema, type AuthResponse } from '@raithupaladairy/shared';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { colors, spacing, textStyle } from '../../theme/tokens';
import {
  Banner,
  Card,
  LanguageToggle,
  PrimaryButton,
  TextField,
} from '../../components/UIPrimitives';

/**
 * Shown whenever user.mustChangePassword is true (after admin password reset).
 * Stores the newly rotated access + refresh tokens on success.
 */
export default function ChangePasswordScreen() {
  const { user, applySession, logout } = useAuth();
  const { lang, t } = useLanguage();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    const parsed = changePasswordSchema.safeParse({ newPassword });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Password must be at least 8 characters.');
      return;
    }

    setBusy(true);
    try {
      const session = await apiFetch<AuthResponse>('/me/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword: parsed.data.newPassword }),
      });
      await applySession(session);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Text style={textStyle('title-md', lang, colors.primary)}>{t('brand')}</Text>
            <LanguageToggle />
          </View>

          <Card style={styles.card}>
            <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
              {t('changePasswordTitle')}
            </Text>
            {user ? (
              <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                {user.name} · {user.phone}
              </Text>
            ) : null}

            <Banner tone="warning" text={t('changePasswordForcedNote')} icon="lock-reset" />
            {errorMsg ? <Banner tone="error" text={errorMsg} icon="error-outline" /> : null}

            <TextField
              label={t('newPasswordLabel')}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={t('passwordPlaceholderCreate')}
              secureTextEntry
              autoCapitalize="none"
            />
            <TextField
              label={t('confirmPasswordLabel')}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder={t('passwordPlaceholderCreate')}
              secureTextEntry
              autoCapitalize="none"
            />

            <PrimaryButton
              label={t('changePasswordBtn')}
              onPress={() => void handleSubmit()}
              loading={busy}
            />

            <PrimaryButton
              label={t('signOut')}
              variant="danger"
              icon="logout"
              onPress={() => void logout()}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: {
    flexGrow: 1,
    padding: spacing['gutter-md'],
    gap: spacing['gutter-md'],
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  card: {
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
  },
});
