import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { OtpRequestResponse, PublicUser } from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { colors, spacing, textStyle } from '../theme/tokens';
import { Banner, Card, PrimaryButton, StatusChip, TextField } from './UIPrimitives';

export default function EmailVerificationCard({
  user,
  onVerified,
}: {
  user: PublicUser;
  onVerified: (updatedUser: PublicUser) => void;
}) {
  const { lang, t } = useLanguage();
  const [email, setEmail] = useState(user.email ?? '');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setEmail(user.email ?? '');
  }, [user.email]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const handleSendOtp = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setMsg({ ok: false, text: 'Enter a valid email address.' });
      return;
    }
    setSending(true);
    setMsg(null);
    try {
      const res = await apiFetch<OtpRequestResponse>('/me/email/request-otp', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed }),
      });
      setOtpSentTo(trimmed);
      setCode('');
      setCooldown(res.resendCooldownSeconds ?? 60);
      setMsg({ ok: true, text: res.message });
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not send OTP right now.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpSentTo) return;
    const cleaned = code.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setMsg({ ok: false, text: 'Enter the 6-digit OTP code.' });
      return;
    }
    setVerifying(true);
    setMsg(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: PublicUser }>('/me/email/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: otpSentTo, code: cleaned }),
      });
      onVerified(res.user);
      setOtpSentTo(null);
      setCode('');
      setCooldown(0);
      setMsg({ ok: true, text: 'Email verified successfully.' });
    } catch (err) {
      setMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Invalid or expired OTP code.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const alreadyVerified =
    user.emailVerified && user.email && user.email.toLowerCase() === email.trim().toLowerCase();

  return (
    <Card>
      <View style={styles.headerRow}>
        <Text style={textStyle('title-md', lang, colors['on-surface'])}>
          {t('emailSectionTitle')}
        </Text>
        <StatusChip
          status={user.emailVerified ? 'Paid' : 'Partially paid'}
          label={user.emailVerified ? t('emailVerifiedBadge') : t('emailNotVerifiedBadge')}
        />
      </View>

      {msg ? (
        <Banner
          tone={msg.ok ? 'success' : 'error'}
          text={msg.text}
          icon={msg.ok ? 'check-circle' : 'error-outline'}
        />
      ) : null}

      <TextField
        label={t('emailLabel')}
        value={email}
        onChangeText={setEmail}
        placeholder="name@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />

      {!alreadyVerified ? (
        <PrimaryButton
          label={
            cooldown > 0
              ? `${t('resendOtpBtn')} (${cooldown}s)`
              : otpSentTo
                ? t('resendOtpBtn')
                : t('sendOtpBtn')
          }
          onPress={() => void handleSendOtp()}
          loading={sending}
          disabled={cooldown > 0}
          variant="outline"
          icon="mark-email-read"
        />
      ) : null}

      {otpSentTo ? (
        <View style={styles.otpWrap}>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('emailOtpHint')}
          </Text>
          <TextField
            label={t('forgotOtpLabel')}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            keyboardType="number-pad"
            maxLength={6}
          />
          <PrimaryButton
            label={t('verifyOtpBtn')}
            onPress={() => void handleVerifyOtp()}
            loading={verifying}
            icon="verified"
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  otpWrap: {
    gap: spacing['gutter-sm'],
    paddingTop: spacing['gutter-xs'],
  },
});
