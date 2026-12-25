import type { HostedEnvironment } from './auth.js';
import { renderEmail, type EmailKind } from './email.js';
import type { Locale } from './ui/i18n.js';

export type PortalMail = {
  kind: EmailKind;
  to: string;
  url: string;
  /** The link shown in the fallback and the plain text, when it differs from the button's. */
  shownUrl?: string;
  /** The portal language of whoever asked for it: the administrator for an invitation, the person for verification and recovery. */
  locale: Locale;
};
/** The most a request to the provider may weigh, HTML, plain text and the longest real link included. */
const maxMailRequestBytes = 16_384;
export function mailConfigured(env: HostedEnvironment): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() && !/[\r\n]/.test(env.RESEND_API_KEY) &&
    env.MAIL_FROM?.trim() && !/[\r\n]/.test(env.MAIL_FROM));
}
/** Only this external boundary is substituted by the local harness. Never log requests/responses. */
export async function sendPortalMail(env: HostedEnvironment, message: PortalMail): Promise<void> {
  if (!mailConfigured(env)) throw new Error('Email delivery unavailable');
  try {
    const { subject, html, text } = renderEmail(message.kind, message.locale, message.url, env.BASE_URL, message.shownUrl);
    const body = JSON.stringify({ from: env.MAIL_FROM!, to: [message.to], subject, html, text });
    if (new TextEncoder().encode(body).byteLength > maxMailRequestBytes) throw new Error('Email delivery unavailable');
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Email delivery unavailable');
    }
    // Read only a bounded success acknowledgement; never expose provider bodies.
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Email delivery unavailable');
    const decoder = new TextDecoder();
    let acknowledgement = '', bytes = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 4096) throw new Error('Email delivery unavailable');
        acknowledgement += decoder.decode(chunk.value, { stream: true });
      }
      acknowledgement += decoder.decode();
    } finally { await reader.cancel().catch(() => {}); }
    const result: unknown = JSON.parse(acknowledgement);
    if (!result || typeof result !== 'object' || !('id' in result) ||
      typeof result.id !== 'string' || !result.id.trim() || result.id.length > 256)
      throw new Error('Email delivery unavailable');
  } catch { throw new Error('Email delivery unavailable'); }
}
