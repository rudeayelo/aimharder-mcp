// Development only: the three emails as they are sent, at
// /gallery/email/<invitation|verification|recovery>/<en|es>, and their plain
// text with `.txt`. Served by scripts/gallery-worker.ts and the browser check,
// never by the deployed Worker.
import type { HostedEnvironment } from '../src/auth.js';
import { renderEmail, type EmailKind } from '../src/email.js';

/** Synthetic links of the real shapes; the invitation token has the real 72 characters. */
const sampleLinks: Record<EmailKind, string> = {
  invitation: '/accept-invitation?token=3f8c1a52-7d4e-4b19-9a26-5e0c8b7f1d43c2a9e6f1-08b5-4d7a-b3c4-91f6e2d05a78',
  // The real verification link carries a signed token; this one has a comparable length.
  verification: '/api/auth/verify-email?token=eyJhbGciOiJIUzI1NiJ9.c3ludGhldGljLXZlcmlmaWNhdGlvbi10b2tlbi1mb3ItdGhlLWdhbGxlcnktb25seQc3ludGhldGljLXZlcmlmaWNhdGlvbi10b2tlbi1mb3ItdGhlLWdhbGxlcnktb25seQ.c3ludGhldGljLXNpZ25hdHVyZS1ub3QtcmVhbA&callbackURL=http%3A%2F%2Flocalhost%3A8787%2Fverification-result&delivery=0b6f4c2e-8a1d-4f3b-9c7e-2d5a6b8c9e01',
  recovery: '/api/auth/reset-password/synthetic-reset-token?callbackURL=%2Freset-password',
};

export function emailPreview(request: Request, env: HostedEnvironment): Response | null {
  const match = /^\/gallery\/email\/(invitation|verification|recovery)\/(en|es)(\.txt)?$/.exec(new URL(request.url).pathname);
  if (!match) return null;
  const kind = match[1] as EmailKind;
  const rendered = renderEmail(kind, match[2] as 'en' | 'es', new URL(sampleLinks[kind], env.BASE_URL).href, env.BASE_URL);
  return match[3]
    ? new Response(rendered.text, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
    : new Response(rendered.html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

