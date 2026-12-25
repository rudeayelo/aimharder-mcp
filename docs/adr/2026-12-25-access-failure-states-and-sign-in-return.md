# ADR: access failure states and the way back to Sign in

Status: accepted for [#107](https://github.com/rudeayelo/aimharder-mcp/issues/107) on 2026-12-25. It builds on [invited password admission](2026-10-18-invited-password-admission.md), [Google sign-in and explicit linking](2026-10-18-google-sign-in-and-explicit-linking.md), [participant suspension](2026-10-19-hosted-participant-suspension.md) and the [portal shell](2026-12-25-portal-shell-assets-csp-and-preferences.md). None of them is superseded.

## Context

The invitation, verification, sign-in and recovery pages answered most failures with one generic message, verification links ended in JSON, and Google sign-in landed on `/account`. The approved frames (A2–A9, B2–B6, C1–C10, D8, E15) give each failure its own page. A signed-out visitor must still never learn whether an account exists, by text, status, headers or timing. Suspension must stay indistinguishable from a wrong password ([#150](https://github.com/rudeayelo/aimharder-mcp/issues/150)).

## Decision

- **Pages follow stable codes, never messages.** The portal maps the code Better Auth or the admission policy returns (`INVALID_EMAIL_OR_PASSWORD`, `EMAIL_NOT_VERIFIED`, `ADMISSION_REQUIRED`, `PASSWORD_TOO_SHORT`, `TOKEN_EXPIRED`, `INVALID_TOKEN`, `USER_NOT_FOUND`, `EMAIL_UNAVAILABLE`, `account_not_linked`) to one page each. An unknown code shows «Something went wrong». No provider message, token or internal code reaches a page.
- **Sign-in failures are one answer.** Unknown email, wrong password, an account still pending verification, a Google-only account and a suspended participant all get the same 401 page, headers and body, with no session cookie and no mail. Better Auth hashes a password for unknown and password-less accounts, so the work done is the same. «Verify your email first» appears only after the right password.
- **Resend and recovery answer every address the same way.** `POST /api/auth/send-verification-email` now answers 200 for any address and sends a link only to an identity that is pending under a current invitation; a delivery failure there no longer turns into a distinct 503. Recovery keeps its generic answer. Only a missing mail configuration, which is the same for everyone, shows «We can't send email right now».
- **An invitation says why it cannot be used, on arrival.** `/accept-invitation` checks the token before showing the form. Expired invitations get their own page (410). Used, withdrawn and unknown tokens share one page (410), so a token's history is not revealed. The form shows the invited email read-only; the server still rejects any other address.
- **Google results keep their context.** Google sign-in lands on `/`, on the portal page it was started from, or continues an AI app's authorization. With an invitation, an admission refusal shows «Use the Google account you were invited with» (A6a), any other Google failure shows the invitation form with «Google sign-in is unavailable right now» (A8), and leaving Google returns to the form. Without an invitation, leaving Google returns to the same sign-in. «You already have an account» (A7) appears only when Google proved an email that a password account uses; it names no email. Other refusals show «Google sign-in didn't work» (A6b), with a way back to the same sign-in.
- **Verification link failures are pages.** When Better Auth refuses a verification link, the portal sends the browser to `/verification-result` with the code: an expired or invalid link (B3a) or an invitation that ended before verification (B3b). Verification links work for 1 hour.
- **Signed-out portal pages go to Sign in and come back.** A GET to a settings page or `/consent` without a current participant session redirects (303) to `/sign-in`, carrying the page as `next` (checked by the shared return-path helper, so only portal pages qualify) or the AI app's signed authorization request. When the browser still sent a session cookie, the sign-in page says «You were signed out» and names the place. API, MCP and OAuth routes keep their JSON or protocol answers. Successful sign-in returns to `next`, to the authorization, or to `/`.
- **A password reset keeps AI apps connected.** It signs out portal sessions; MCP grants and tokens stay, as «Password updated» tells the person.

## Consequences

- Every access state is reachable through public HTTP and is covered at the Worker boundary and in Chromium, with synthetic Google and mail.
- Every settings page GET now looks up the session once more before its own handler.
- Resend timing rests on Better Auth's 500 ms floor for this route: a mail send slower than that would be visible in the response time. Sign-in timing rests on Better Auth hashing a password for unknown and password-less accounts. Neither is measured by the tests.
- Errors Better Auth reports outside a Google sign-in started from the portal (for example an AI app's unknown client, or a Google state that no longer exists) keep Better Auth's own error answer.
- A participant suspended while signed in is sent to Sign in with «You were signed out»: the same answer as an ended session, so suspension stays indistinguishable.
- The invitation form no longer asks for a name; accounts created with a password start with an empty name.
- A second sign-up for an address that is already pending gets Better Auth's generic answer and no new mail, while the page still says a link was sent. «Send a new link» covers that case; making the second attempt resend is open.
