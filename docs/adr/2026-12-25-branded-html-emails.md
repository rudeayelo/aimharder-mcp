# ADR: branded HTML emails in two languages

Status: accepted on 2026-12-25 for the branded emails ([#171](https://github.com/rudeayelo/aimharder-mcp/issues/171), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103)). It amends the [Resend transactional delivery decision](2026-10-18-resend-transactional-delivery.md), which sent plain text only, and adds one exception to the rebrand rule of the [provisional product name and domain decision](2026-11-24-provisional-product-name-and-domain.md). Delivery rules are unchanged.

## Context

Invitation, verification and recovery emails were one English plain-text message each: subject, link, «This link expires…» and the product name. The approved design (Figma «Emails · Round 9», [#138](https://github.com/rudeayelo/aimharder-mcp/issues/138)) gives the three one layout, a written plain text, a subject and a preheader in English and Spanish, Light and Dark, and a header logo. Email clients do not run scripts, rarely load web fonts, drop much CSS, cannot read CSS variables, and some (the Gmail apps, Outlook) force their own dark inversion while leaving images alone.

## Decision

- **One renderer, two parts.** `hosted/src/email.ts` renders subject, HTML and plain text for the three kinds; the texts are in `hosted/src/messages/email.ts` in English and Spanish. `hosted/src/mail.ts` stays the only delivery boundary and now sends `html` and `text` in the same Resend request.
- **Language of whoever asks.** Verification and recovery use the portal language of the person who asks for them; the invitation uses the portal language of the administrator who sends it. «Portal language» is the same rule as the pages: the saved choice, then `Accept-Language`, then English. No stored field is added. The portal forms forward the reader's `Accept-Language` to the authentication handler for this.
- **Tables and inline styles.** The HTML is nested tables, at most 600 px wide and fluid below, with every style inline: no flexbox, no CSS variable, no remote or self-hosted web font (the fallback stacks from the Figma Email/Layout description, with Geist only where it is installed), no script, no tracking. One `<style>` block narrows the paddings below 600 px and maps the colors to our Dark tokens under `prefers-color-scheme: dark`; a client that drops it shows the Light email.
- **Colors from the tokens.** Every color is the value of a Figma color role (`surface/raised`, `surface/subtle`, `border/subtle`, `text/primary`, `text/secondary`, `text/link`, `action/primary/bg`, `action/primary/text`) resolved from the bundled export and `brand.ts` by `resolveToken`, in Light and Dark. The button is flat (one fill, no depth).
- **Two logo images.** The header shows the lockup on its light plate (an opaque plate with rounded corners, so the dark letters stay readable under a forced inversion) and, inside the dark media query, the transparent dark logo. Both have `alt` = brand name and fixed 181 × 48 size, so the layout holds with images blocked. They are exported from the Round 9 frames at 2x and 3x and published as Static Assets under `/assets/email/` with content-hashed names. The email addresses them from `BASE_URL`, never from the brand domain, so each environment's emails load its own files.
- **The link as sent.** The button and the fallback carry the exact link the flow produced, escaped. The fallback breaks anywhere (`word-break: break-all`, `overflow-wrap: anywhere`) so a 72-character invitation token or a signed verification link wraps inside the width. Recovery keeps the maintained library link; the design's `/reset-password?token=…` is the visible form of the same link.
- **Same bound.** The provider request stays within 16 KiB. The longest real link is a verification for a 254-character address, because the signed token carries the address; on a local origin that request measured 9,383 bytes.

## Consequences

- Every email shows the support address. It receives no mail until [#116](https://github.com/rudeayelo/aimharder-mcp/issues/116), which must be active before the first real invitation is sent.
- Delivery is unchanged: same recipients, expiry, one bounded request, no retry, generic recovery answers, discarded provider bodies and no logged content.
- Images load from the service. The address is the same for every recipient and carries no identifier, so it cannot tell who opened an email; Static Assets serve it without reaching the Worker. A client that blocks images shows the brand name in the alt text.
- A rebrand is no longer only `brand.ts`: the two email logo PNGs in `hosted/assets/email/` bake in the wordmark and must be exported again. Name, domain, support address, alt text and colors still come from `brand.ts`, and `hosted/tests/brand.test.ts` checks them under a substitute brand.
- The hashed logo names change only when an image changes. An email already sent keeps working until a deployment replaces its logo file; it then shows the alt text.
- Rendering in real clients (Gmail, Outlook, Apple Mail), including forced inversion, is not established by the local Chromium checks; it is recorded separately after a deployment the maintainer approves.
