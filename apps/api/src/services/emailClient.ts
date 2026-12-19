import { env } from '../config/env.js';

export interface EmailAttachment {
  name: string;
  contentBase64: string;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  htmlContent: string;
  textContent: string;
  attachments?: EmailAttachment[];
  /** Marks OTP emails so plaintext codes are only printed in NODE_ENV=development. */
  isOtp?: boolean;
}

export interface EmailSendResult {
  provider: 'brevo' | 'console';
  messageId?: string;
}

export type EmailSenderFn = (email: OutgoingEmail) => Promise<EmailSendResult>;

const BREVO_SMTP_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Strips any occurrence of the Brevo API key from error text before logging or storing.
 */
export function redactEmailSecrets(message: string): string {
  const apiKey = env.BREVO_API_KEY;
  if (!apiKey || apiKey.length === 0) return message;
  return message.split(apiKey).join('[REDACTED]');
}

let customSenderForTests: EmailSenderFn | null = null;

export function setEmailSenderForTests(sender: EmailSenderFn | null): void {
  customSenderForTests = sender;
}

export function getDefaultFrom() {
  return {
    name: env.EMAIL_FROM_NAME,
    email: env.EMAIL_FROM_ADDRESS,
  };
}

/**
 * Sends a transactional email via Brevo v3 REST API.
 * In development/test with no BREVO_API_KEY set, logs the email to stdout instead of sending.
 * Never logs BREVO_API_KEY.
 */
export async function sendTransactionalEmail(email: OutgoingEmail): Promise<EmailSendResult> {
  if (customSenderForTests) {
    return customSenderForTests(email);
  }

  const apiKey = env.BREVO_API_KEY;
  const from = getDefaultFrom();

  if (!apiKey) {
    if (env.NODE_ENV === 'production') {
      throw new Error('BREVO_API_KEY is not configured in production.');
    }

    const attachmentSummary =
      email.attachments && email.attachments.length > 0
        ? ` | attachments: ${email.attachments.map((a) => `${a.name} (${Math.round((a.contentBase64.length * 3) / 4)} bytes)`).join(', ')}`
        : '';

    const bodyToLog =
      email.isOtp && env.NODE_ENV !== 'development'
        ? '[OTP body suppressed outside development]'
        : email.textContent;

    console.info(
      `[email:console] From: ${from.name} <${from.email}> | To: ${email.to} | Subject: ${email.subject}${attachmentSummary}\n${bodyToLog}`,
    );
    return { provider: 'console', messageId: `console-${Date.now()}` };
  }

  const body: Record<string, unknown> = {
    sender: { name: from.name, email: from.email },
    to: [{ email: email.to }],
    subject: email.subject,
    htmlContent: email.htmlContent,
    textContent: email.textContent,
  };

  if (email.attachments && email.attachments.length > 0) {
    body.attachment = email.attachments.map((a) => ({
      name: a.name,
      content: a.contentBase64,
    }));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(BREVO_SMTP_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const rawText = await response.text().catch(() => '');
      const safeDetail = redactEmailSecrets(rawText.slice(0, 400));
      const detailText = safeDetail || response.statusText;
      const errMsg = `Brevo API error (${response.status}): ${detailText}`;
      console.error(
        `[email:brevo] Send failed (HTTP ${response.status}) to=${email.to} subject="${redactEmailSecrets(email.subject)}": ${detailText}`,
      );
      const httpErr = new Error(errMsg) as Error & { brevoLogged?: boolean };
      httpErr.brevoLogged = true;
      throw httpErr;
    }

    const data = (await response.json().catch(() => ({}))) as { messageId?: string };
    return { provider: 'brevo', messageId: data.messageId };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const cause =
      err instanceof Error && err.cause && typeof err.cause === 'object'
        ? (err.cause as { code?: unknown; message?: unknown; errno?: unknown })
        : null;
    const causeParts: string[] = [];
    if (cause?.code) causeParts.push(String(cause.code));
    if (cause?.message && String(cause.message) !== rawMsg) {
      causeParts.push(String(cause.message));
    }
    const detail = causeParts.length > 0 ? `${rawMsg} (${causeParts.join(': ')})` : rawMsg;
    const safeMsg = redactEmailSecrets(detail);
    if (!(err instanceof Error && (err as { brevoLogged?: boolean }).brevoLogged)) {
      console.error(
        `[email:brevo] Send failed (network/timeout) to=${email.to} subject="${redactEmailSecrets(email.subject)}": ${safeMsg}`,
      );
    }
    throw new Error(safeMsg);
  } finally {
    clearTimeout(timeout);
  }
}
