import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  changePasswordSchema,
  type AuthResponse,
  type PublicUser,
} from '@raithupaladairy/shared';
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

export default function AdminProfileScreen() {
  const { user, logout, updateUser, applySession, updateLanguagePreference } = useAuth();
  const { lang, t } = useLanguage();
  const navigation = useNavigation<{ canGoBack: () => boolean; goBack: () => void }>();

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) return null;

  const handleSaveProfile = async () => {
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() }),
      });
      updateUser(res.user);
      setProfileMsg({ ok: true, text: t('profileUpdatedMsg') });
    } catch (err) {
      setProfileMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : t('profileUpdateError'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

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
        text: err instanceof ApiError ? err.message : 'Could not update password.',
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
      <AppHeader
        title={t('adminProfileTitle')}
        userName={user.name}
        showBell
        disableProfileTap
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <ScrollScreen>
        <Card>
          <View style={styles.identityRow}>
            <AvatarInitials name={user.name} size={56} tone="container" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {user.name}
              </Text>
              <Text style={textStyle('label-sm', lang, colors.primary)}>{t('administratorLabel')}</Text>
            </View>
          </View>

          {profileMsg ? (
            <Banner tone={profileMsg.ok ? 'success' : 'error'} text={profileMsg.text} />
          ) : null}

          <TextField label={t('nameLabel')} value={name} onChangeText={setName} />
          <TextField label={t('phoneLabel')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <PrimaryButton
            label={t('saveProfileBtn')}
            loading={savingProfile}
            onPress={() => void handleSaveProfile()}
          />
        </Card>

        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('languageTitle')}
          </Text>
          <View style={styles.row}>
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

        <EmailVerificationCard user={user} onVerified={updateUser} />

        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('passwordSectionTitle')}
          </Text>
          {pwMsg ? (
            <Banner tone={pwMsg.ok ? 'success' : 'error'} text={pwMsg.text} />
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
            loading={pwBusy}
            onPress={() => void handleChangePassword()}
          />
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
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['gutter-md'] },
  row: { flexDirection: 'row', gap: spacing['gutter-sm'] },
});
