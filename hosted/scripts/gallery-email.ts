// Development only: the invitation email as it is sent, at
// /gallery/email/<en|es>, and its plain text with `.txt`. Served by
// scripts/gallery-worker.ts and the browser check, never by the deployed Worker.
import type { HostedEnvironment } from '../src/auth.js';
import { renderEmail } from '../src/email.js';
import type { Locale } from '../src/ui/i18n.js';

export function emailPreview(request: Request, env: HostedEnvironment): Response | null {
  const match = /^\/gallery\/email\/(en|es)(\.txt)?$/.exec(new URL(request.url).pathname);
  if (!match) return null;
  // A synthetic link of the real shape and length.
  const url = new URL('/accept-invitation?token=3f8c1a52-7d4e-4b19-9a26-5e0c8b7f1d43c2a9e6f1-08b5-4d7a-b3c4-91f6e2d05a78', env.BASE_URL).href;
  const rendered = renderEmail(match[1] as Locale, url, env.BASE_URL);
  return match[2]
    ? new Response(rendered.text, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
    : new Response(rendered.html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
