import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  forgotPasswordConfirmSchema,
  forgotPasswordRequestSchema,
  forgotPasswordVerifySchema,
  type OtpRequestResponse,
} from '@raithupaladairy/shared';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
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
import type { AuthStackParamList } from '../../navigation/AuthNavigator';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

type Step = 'phone' | 'otp' | 'password' | 'done';

export default function ForgotPasswordScreen({ navigation }: Props) {
  const { lang, t } = useLanguage();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRequestOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const parsed = forgotPasswordRequestSchema.safeParse({ phone });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid 10-digit phone number.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<OtpRequestResponse>('/auth/forgot-password/request', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ phone: parsed.data.phone }),
      });
      setPhone(parsed.data.phone);
      setInfoMsg(res.message);
      setStep('otp');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : t('offlineHint'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg(null);
    const parsed = forgotPasswordVerifySchema.safeParse({ phone, code });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter the 6-digit OTP.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch<{ ok: boolean }>('/auth/forgot-password/verify', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify(parsed.data),
      });
      setInfoMsg(null);
      setStep('password');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Invalid or expired OTP code.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    const parsed = forgotPasswordConfirmSchema.safeParse({ phone, code, newPassword });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch<{ ok: boolean; message: string }>('/auth/forgot-password/confirm', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify(parsed.data),
      });
      setStep('done');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not reset password.');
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
            <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
              <MaterialIcons name="arrow-back" size={22} color={colors['on-surface-variant']} />
              <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                {t('commonBack')}
              </Text>
            </Pressable>
            <LanguageToggle />
          </View>

          <Card style={styles.card}>
            <View style={styles.logoBlock}>
              <Image
                source={require('../../../assets/logo-256.png')}
                style={styles.logoImage}
                resizeMode="contain"
                accessibilityLabel="RaithuPalaDairy logo"
              />
              <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
                {t('forgotTitle')}
              </Text>
            </View>
            <Text style={[textStyle('body-md', lang, colors['on-surface-variant']), { textAlign: 'center' }]}>
              {t('forgotSub')}
            </Text>

            {infoMsg ? <Banner tone="info" text={infoMsg} icon="mark-email-read" /> : null}
            {errorMsg ? <Banner tone="error" text={errorMsg} icon="error-outline" /> : null}

            {step === 'phone' ? (
              <View style={styles.form}>
                <TextField
                  label={t('phoneLabel')}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder={t('phonePlaceholder')}
                  keyboardType="phone-pad"
                  prefix="+91"
                />
                <PrimaryButton
                  label={t('forgotSendOtp')}
                  onPress={() => void handleRequestOtp()}
                  loading={busy}
                />
                <Banner tone="warning" text={t('forgotWorkerNote')} icon="support-agent" />
              </View>
            ) : null}

            {step === 'otp' ? (
              <View style={styles.form}>
                <TextField
                  label={t('forgotOtpLabel')}
                  value={code}
                  onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  keyboardType="number-pad"
                  maxLength={6}
                />
                <PrimaryButton
                  label={t('forgotVerifyOtp')}
                  onPress={() => void handleVerifyOtp()}
                  loading={busy}
                />
                <PrimaryButton
                  label={t('resendOtpBtn')}
                  variant="outline"
                  onPress={() => void handleRequestOtp()}
                  disabled={busy}
                />
              </View>
            ) : null}

            {step === 'password' ? (
              <View style={styles.form}>
                <TextField
                  label={t('forgotNewPwLabel')}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder={t('passwordPlaceholderCreate')}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TextField
                  label={t('forgotConfirmPwLabel')}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={t('passwordPlaceholderCreate')}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <PrimaryButton
                  label={t('forgotSetPassword')}
                  onPress={() => void handleConfirm()}
                  loading={busy}
                />
              </View>
            ) : null}

            {step === 'done' ? (
              <View style={styles.form}>
                <Banner tone="success" text={t('forgotSuccess')} icon="check-circle" />
                <PrimaryButton
                  label={t('loginBtn')}
                  onPress={() => navigation.navigate('Login')}
                />
              </View>
            ) : null}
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
    paddingBottom: spacing['section'],
    gap: spacing['gutter-md'],
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
  },
  card: {
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
  },
  logoBlock: {
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
  logoImage: {
    width: 72,
    height: 72,
    borderRadius: 16,
    marginBottom: 4,
  },
  form: { gap: spacing['gutter-md'] },
});
