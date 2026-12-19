import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { changePasswordSchema, formatIndianPhone, type AuthResponse } from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import EmailVerificationCard from '../../components/EmailVerificationCard';
import {
  AvatarInitials,
  Banner,
  Card,
  PrimaryButton,
  ScrollScreen,
  TextField,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { colors, spacing, textStyle } from '../../theme/tokens';

export default function CustomerProfileScreen() {
  const { user, logout, updateUser, applySession, updateLanguagePreference } = useAuth();
  const { lang, t } = useLanguage();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) return null;

  const canChangePassword = user.emailVerified && Boolean(user.email);

  const handleChangePassword = async () => {
    setPwMsg(null);
    if (!currentPassword) {
      setPwMsg({ ok: false, text: 'Enter your current password.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setPwMsg({
        ok: false,
        text: parsed.error.issues[0]?.message ?? 'Password must be at least 8 characters.',
      });
      return;
    }
    setPwBusy(true);
    try {
      const session = await apiFetch<AuthResponse>('/me/password', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      await applySession(session);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg({ ok: true, text: 'Password updated successfully.' });
    } catch (err) {
      setPwMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not change password.',
      });
    } finally {
      setPwBusy(false);
    }
  };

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
        {/* Identity Card (Read-only name & phone for customers) */}
        <Card>
          <View style={styles.identityRow}>
            <AvatarInitials name={user.name} size={56} tone="container" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {user.name}
              </Text>
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                {formatIndianPhone(user.phone)}
              </Text>
            </View>
          </View>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('profileReadOnlyNote')}
          </Text>
        </Card>

        {/* Language Selector */}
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

        {/* Email OTP Verification */}
        <EmailVerificationCard user={user} onVerified={updateUser} />

        {/* Change Password (unlocked after verified email) */}
        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('passwordSectionTitle')}
          </Text>
          {!canChangePassword ? (
            <Banner tone="warning" text={t('verifyEmailFirst')} icon="lock" />
          ) : (
            <View style={{ gap: spacing['gutter-sm'] }}>
              {pwMsg ? (
                <Banner
                  tone={pwMsg.ok ? 'success' : 'error'}
                  text={pwMsg.text}
                  icon={pwMsg.ok ? 'check-circle' : 'error-outline'}
                />
              ) : null}
              <TextField
                label={t('currentPasswordLabel')}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextField
                label={t('newPasswordLabel')}
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                autoCapitalize="none"
              />
              <TextField
                label={t('confirmPasswordLabel')}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                autoCapitalize="none"
              />
              <PrimaryButton
                label={t('changePasswordBtn')}
                onPress={() => void handleChangePassword()}
                loading={pwBusy}
              />
            </View>
          )}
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
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-md'],
  },
  langRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
});
