import { useEffect, useState, type FormEvent } from 'react';
import {
  OTP_LENGTH,
  emailFieldSchema,
  type OtpRequestResponse,
  type PublicUser,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import OtpCodeInput from './OtpCodeInput';

interface EmailVerificationCardProps {
  user: PublicUser | null;
  onUserUpdated: (user: PublicUser) => void;
  label?: string;
  placeholder?: string;
  helperNote?: string;
}

export default function EmailVerificationCard({
  user,
  onUserUpdated,
  label,
  placeholder,
  helperNote,
}: EmailVerificationCardProps) {
  const { t } = useLanguage();
  const resolvedLabel = label ?? t('emailAddressLabel');
  const resolvedPlaceholder = placeholder ?? t('emailPlaceholder');
  const [emailInput, setEmailInput] = useState(user?.email ?? '');
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (user?.email && !pendingEmail) {
      setEmailInput(user.email);
    }
  }, [user?.email, pendingEmail]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const isVerifiedMatch =
    Boolean(user?.emailVerified) &&
    Boolean(user?.email) &&
    emailInput.trim().toLowerCase() === (user?.email ?? '').toLowerCase() &&
    !pendingEmail;

  const handleRequestOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    setStatus(null);
    const parsed = emailFieldSchema.safeParse(emailInput);
    if (!parsed.success) {
      setStatus({ ok: false, text: parsed.error.issues[0]?.message ?? t('otpInvalidEmail') });
      return;
    }

    setSending(true);
    try {
      const res = await apiFetch<OtpRequestResponse>('/me/email/request-otp', {
        method: 'POST',
        body: JSON.stringify({ email: parsed.data }),
      });
      setPendingEmail(parsed.data);
      setOtpCode('');
      setCooldown(res.resendCooldownSeconds ?? 60);
      setStatus({
        ok: true,
        text: res.message || `${t('enterOtpSentTo')} ${parsed.data}`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds) {
        setCooldown(err.retryAfterSeconds);
      }
      setStatus({
        ok: false,
        text: err instanceof ApiError ? err.message : t('otpSendError'),
      });
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    setStatus(null);
    if (otpCode.length !== OTP_LENGTH) {
      setStatus({ ok: false, text: t('otpIncompleteError') });
      return;
    }

    setVerifying(true);
    try {
      const res = await apiFetch<{ ok: true; user: PublicUser }>('/me/email/verify-otp', {
        method: 'POST',
        body: JSON.stringify({
          email: pendingEmail ?? emailInput.trim().toLowerCase(),
          code: otpCode,
        }),
      });
      onUserUpdated(res.user);
      setEmailInput(res.user.email ?? '');
      setPendingEmail(null);
      setOtpCode('');
      setCooldown(0);
      setStatus({
        ok: true,
        text: t('otpVerifiedSuccess'),
      });
    } catch (err) {
      setStatus({
        ok: false,
        text: err instanceof ApiError ? err.message : t('otpVerifyError'),
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
        <label htmlFor="profile-email-input" className="font-label text-label-md text-on-surface">
          {resolvedLabel}
        </label>
        {user?.emailVerified && user.email ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              verified
            </span>
            <span>{t('emailVerifiedBadge')}</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
            <span>{t('emailNotVerifiedBadge')}</span>
          </span>
        )}
      </div>

      <form onSubmit={(e) => void handleRequestOtp(e)} className="flex flex-col sm:flex-row gap-gutter-sm">
        <input
          id="profile-email-input"
          type="email"
          value={emailInput}
          onChange={(e) => {
            setEmailInput(e.target.value);
            if (pendingEmail && e.target.value.trim().toLowerCase() !== pendingEmail) {
              setPendingEmail(null);
              setOtpCode('');
            }
          }}
          placeholder={resolvedPlaceholder}
          autoComplete="email"
          className="flex-1 min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || isVerifiedMatch || cooldown > 0}
          className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shrink-0 hover:opacity-95 disabled:opacity-50"
        >
          {sending
            ? t('sendingBtn')
            : cooldown > 0
              ? `${t('resendInPrefix')} (${cooldown}s)`
              : isVerifiedMatch
                ? t('emailVerifiedBadge')
                : t('verifyWithOtp')}
        </button>
      </form>

      {helperNote && !pendingEmail && (
        <p className="font-body text-label-sm text-on-surface-variant">{helperNote}</p>
      )}

      {status && (
        <div
          role={status.ok ? 'status' : 'alert'}
          className={
            status.ok
              ? 'rounded-md bg-success-container text-on-success-container p-gutter-sm font-body text-body-md'
              : 'rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md'
          }
        >
          {status.text}
        </div>
      )}

      {pendingEmail && (
        <div className="p-gutter-md rounded-md bg-surface-container border border-outline-variant flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">
              {t('enterOtpSentTo')} {pendingEmail}
            </span>
            <button
              type="button"
              disabled={sending || cooldown > 0}
              onClick={() => void handleRequestOtp()}
              className="font-label text-label-sm text-primary hover:underline disabled:opacity-50"
            >
              {cooldown > 0 ? `${t('resendInPrefix')} (${cooldown}s)` : t('resendOtpBtn')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={verifying} />
            <button
              type="button"
              disabled={verifying || otpCode.length !== OTP_LENGTH}
              onClick={() => void handleVerifyOtp()}
              className="min-h-[48px] px-gutter-lg py-2 rounded-md bg-primary text-on-primary font-label text-label-md hover:opacity-95 disabled:opacity-50"
            >
              {verifying ? t('verifyingBtn') : t('confirmOtpBtn')}
            </button>
          </div>
          <span className="font-body text-label-sm text-on-surface-variant">
            {t('otpExpiryNote')}
          </span>
        </div>
      )}
    </div>
  );
}
