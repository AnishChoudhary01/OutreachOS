export type DeliveryFailureKind = 'retryable' | 'permanent' | 'uncertain';
export class DeliveryFailure extends Error {
  constructor(public readonly kind: DeliveryFailureKind, public readonly code: string) { super(code); }
}
export function classifyDeliveryFailure(error: unknown): { kind: DeliveryFailureKind; code: string } {
  if (error instanceof DeliveryFailure) return { kind: error.kind, code: error.code };
  const smtp = error as { responseCode?: number; command?: string; code?: string } | null;
  const rejectionCommand = smtp?.command && /^(CONN|EHLO|HELO|STARTTLS|AUTH|MAIL FROM|RCPT TO|DATA)$/i.test(smtp.command);
  if (rejectionCommand && smtp?.responseCode && smtp.responseCode >= 400 && smtp.responseCode <= 599) return { kind: smtp.responseCode < 500 ? 'retryable' : 'permanent', code: `SMTP_${smtp.responseCode}` };
  if (smtp?.code === 'EAUTH') return { kind: 'permanent', code: 'SMTP_AUTH_REJECTED' };
  // A connection failure is safe only when Nodemailer identifies a pre-DATA command.
  if (smtp?.command && /^(CONN|EHLO|HELO|STARTTLS|AUTH|MAIL FROM|RCPT TO)$/i.test(smtp.command)) return { kind: 'retryable', code: 'SMTP_PRE_ACCEPTANCE_CONNECTION_FAILURE' };
  return { kind: 'uncertain', code: 'SMTP_ACCEPTANCE_UNKNOWN' };
}
