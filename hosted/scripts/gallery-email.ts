// Development only: the three emails as they are sent, at
// /gallery/email/<invitation|verification|recovery>/<en|es>, and their plain
// text with `.txt`. Served by scripts/gallery-worker.ts and the browser check,
// never by the deployed Worker.
import type { HostedEnvironment } from '../src/auth.js';
import { renderEmail, type EmailKind } from '../src/email.js';
import type { Locale } from '../src/ui/i18n.js';

/** Synthetic links of the real shapes; the invitation token has the real 72 characters. */
function sampleLink(kind: EmailKind, baseURL: string): string {
  const url = (path: string, query: Record<string, string>) => `${new URL(path, baseURL).href}?${new URLSearchParams(query)}`;
  if (kind === 'invitation') return url('/accept-invitation', { token: '3f8c1a52-7d4e-4b19-9a26-5e0c8b7f1d43c2a9e6f1-08b5-4d7a-b3c4-91f6e2d05a78' });
  // The real verification link carries a signed token; this one has a comparable length.
  if (kind === 'verification') return url('/api/auth/verify-email', {
    token: 'eyJhbGciOiJIUzI1NiJ9.c3ludGhldGljLXZlcmlmaWNhdGlvbi10b2tlbi1mb3ItdGhlLWdhbGxlcnktb25seQc3ludGhldGljLXZlcmlmaWNhdGlvbi10b2tlbi1mb3ItdGhlLWdhbGxlcnktb25seQ.c3ludGhldGljLXNpZ25hdHVyZS1ub3QtcmVhbA',
    callbackURL: new URL('/verification-result', baseURL).href, delivery: '0b6f4c2e-8a1d-4f3b-9c7e-2d5a6b8c9e01' });
  return url('/api/auth/reset-password/synthetic-reset-token', { callbackURL: new URL('/reset-password', baseURL).href });
}

export function emailPreview(request: Request, env: HostedEnvironment): Response | null {
  const match = /^\/gallery\/email\/(invitation|verification|recovery)\/(en|es)(\.txt)?$/.exec(new URL(request.url).pathname);
  if (!match) return null;
  const kind = match[1] as EmailKind;
  // The portal's own recovery shows the page link; the button keeps the library's.
  const shown = kind === 'recovery' ? `${new URL('/reset-password', env.BASE_URL).href}?token=synthetic-reset-token` : undefined;
  const rendered = renderEmail(kind, match[2] as Locale, sampleLink(kind, env.BASE_URL), env.BASE_URL, shown);
  return match[3]
    ? new Response(rendered.text, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
    : new Response(rendered.html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

