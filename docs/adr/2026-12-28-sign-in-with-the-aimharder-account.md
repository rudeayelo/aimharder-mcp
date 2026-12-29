# ADR: sign in with the AimHarder account

Status: accepted by the maintainer on 2026-12-28 ([specification #201](https://github.com/rudeayelo/aimharder-mcp/issues/201)), implemented for [#203](https://github.com/rudeayelo/aimharder-mcp/issues/203), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103). It changes the hosted service only; the local npm package signs in to AimHarder as before.

It replaces:

- [Google sign-in and explicit linking](2026-10-18-google-sign-in-and-explicit-linking.md) and [account sign-in methods and password change](2026-12-25-account-sign-in-methods-and-password-change.md), whole.
- The portal password, its verification and its recovery in [invited password admission](2026-10-18-invited-password-admission.md) and in [access failure states](2026-12-25-access-failure-states-and-sign-in-return.md). Invitations and the way back to Sign in stay.
- The two portal sign-in methods and the independent portal password in [hosted identity and credential custody](2026-10-15-hosted-identity-and-credential-custody.md). Encrypted custody stays.
- Connecting, replacing, updating the password and disconnecting as actions of their own, in the [upstream connection lifecycle](2026-10-19-upstream-connection-lifecycle.md), the [first-gym decision](2026-12-25-first-gym-default-and-settings-connection-pages.md) and [first setup](2026-12-25-first-setup-and-settings-index.md).
- The sign-in method list and the disabled-password marker in [independent deletion and controlled restoration](2026-10-19-independent-deletion-and-controlled-restoration.md).

## Context

The portal asked people for two accounts. They made one here, with a password or Google, and then typed the AimHarder email and password anyway, because the service cannot work without them. That meant two passwords to remember, two to recover, and nine kinds of page (verification, recovery, Google, linking, connect, replace, update, disconnect, sign in again) for a service whose only purpose is one AimHarder account.

AimHarder has no OAuth or other delegated sign-in that we know of. The service already stores the AimHarder password encrypted and signs in with it.

## Decision

- **One sign-in.** A person signs in with the AimHarder email and password, on a page that says whose password it is and that it is stored. One operation checks who may ask, asks AimHarder, finds the person, saves the connection and opens the session. There are no portal passwords, no Google and no separate step to connect.
- **AimHarder answers every time.** The saved password is never compared in its place: only AimHarder knows whether a password is current. A person whose password changed in AimHarder signs in with the new one, and it replaces the saved one in the same operation, without a word about it. Their AI apps work again without a new authorization. The old password is refused.
- **The person is AimHarder's numeric account ID, never the email.** `portal_aimharder_identity` links the portal user to a keyed digest of that ID and to one of the AimHarder email, both unique. The digests are HMAC-SHA-256 with a platform secret of their own, `IDENTITY_KEY`, which the operator creates and also keeps next to the vault keys. Nobody holds the deployed `AUTH_SECRET`, so a command that runs offline cannot use it. Without a usable `IDENTITY_KEY` nobody signs in and the answer is «Something went wrong»; no other secret takes its place. The values themselves exist only inside the encrypted connection. The portal user's email stays the invited address, which counts as verified because the invitation reached it.
- **AimHarder is asked only about people we know.** Without a valid invitation or an active participant's email digest, the answer is the generic refusal and no request is sent. This keeps the service from being a way to test AimHarder passwords.
- **Who the answer opens the account for:**

  | AimHarder identity | Invitation | Result |
  | --- | --- | --- |
  | Known, active | None | That account, if the email is still the one linked to it |
  | Known, active | Valid | That account; the invitation is used, and its address and the AimHarder email become the account's |
  | Known, suspended | Any | Refused; the invitation is not used |
  | Any | Valid, for an address that another participant's account uses | Refused; the invitation is not used |
  | Unknown | None | Refused, also when the email belonged to somebody else before |
  | Unknown | Valid | A new account; the person, the identity link, the admission and the used invitation are one atomic write |

- **Only a change is written.** The same credentials leave the connection as it is. Different ones replace it, keep the default gym and the confirmation preferences, forget the remembered rejection and end the person's earlier portal sessions. The account object decides it: it alone knows whether this sign-in replaced other credentials, and the sessions end after that save and before the new one opens. The same form sent twice therefore ends them once. If the service stops in between, an older portal session of the same person stays open, which is acceptable. Authorizations of AI apps stay.
- **The latest sign-in wins.** Each one reads the saved connection before it asks AimHarder and replaces only that one. When something else was saved meanwhile and the credentials are not the saved ones, nothing is saved, nobody is signed in and the answer is «Something went wrong». A suspension in the middle also wins: the invitation is not used and no session opens.
- **No usable gym:** a new person is refused and keeps the invitation; somebody who already takes part does sign in, because they may need to delete the account; without another destination they land in Account.
- **A limit on failed attempts:** 5 in 15 minutes for one email and 20 for one IP address. Each attempt is reserved in D1 in one conditional statement before AimHarder is asked, so parallel requests cannot pass together. A success clears the email's count. An attempt that AimHarder did not judge does not count. Rows hold keyed digests, and the scheduled maintenance removes old ones.
- **Better Auth keeps the sessions, cookies and OAuth.** Its email, password, social, linking, verification and recovery endpoints are closed. The session is opened by a small server-only plugin endpoint over its public API; there is no session or cookie code of our own.
- **The saved password is rejected later** (an AI app or a page found out): `/` shows the same sign-in form with the saved email and «Not now», which leads to Settings. This replaces the reconnect dialog.
- **Account is one page:** the AimHarder email, the default gym, the confirmation preferences, signing out and deleting the account. To stop the service from using AimHarder a person deletes the account.
- **A restoration ends every session and authorization, as before.** Signing in asks AimHarder again, so it is fresh proof by itself. The seal no longer lists sign-in methods and the plan no longer writes a disabled-password marker; it empties Better Auth's `account` table instead. The identity links are sealed before the restore and put back before reopening (since [2026-12-29](2026-12-29-hosted-operations.md), by the restore command and not by hand), so that people whose password changed since then get back to their account ([protocol](../hosted-account-deletion.md#trusted-restore-protocol)).
- **The migration only adds.** `0010-aimharder-identity.sql` creates the two tables. Existing people are linked by an offline command, `pnpm identity:prepare`, before the new version is deployed. Old passwords and Google links are erased later, by an operator step and not by a migration ([rollout](../hosted-test-environment.md#rollout-of-the-aimharder-sign-in)).

## Alternatives rejected

- **Keep Google or a portal password next to it.** The AimHarder password is needed anyway, so any second method only adds a second thing to lose, recover and secure.
- **Accept the saved password without asking AimHarder.** It would work while AimHarder is down, but it would let an old password in after the person changed it.
- **Identify people by email.** AimHarder emails can change hands between accounts; the numeric ID does not.
- **Fill in the identity links when each person signs in.** The new version could not tell an existing participant from a stranger, and the only administrator would be locked out.

## Consequences

- **While AimHarder is down, nobody signs in.** People who are signed in stay signed in, and AI apps cannot work then either.
- **Whoever has a person's AimHarder password can enter their account here.** They could already use AimHarder itself with it.
- **A forwarded invitation can be used, once, by somebody else** with their own AimHarder account. The administrator sees the invited address and can suspend the account.
- An email that nobody here uses is refused faster than one that AimHarder has to judge. The text and status are the same.
- Somebody who knows a participant's AimHarder email can use up its attempts and keep that person from signing in for up to 15 minutes.
- **Changing `IDENTITY_KEY` breaks the digests.** Run `identity:prepare` with the new key and apply its output in the same maintenance window. Rotating `AUTH_SECRET` does not touch them.
- Two people whose saved connections carry the same AimHarder email, which happens after AimHarder gives an email to somebody else, are not linked by the command and need a new invitation.
- A participant with no saved connection has no identity link and needs a new invitation, to an address other than the one their account uses.
- Administration still refuses to invite an address that a participant already uses («already joined»), so somebody whose AimHarder email changed also needs the new invitation at another address.
- An answer to a sign-in that says neither yes nor no in a way we know is treated as a technical failure: nobody signs in, and it does not count as a failed attempt.
- Signing in costs one AimHarder sign-in, and the account object signs in again for its next request, because sessions are not shared between them.
- The tables `account`, `portal_pending_admission` and `portal_verification_delivery` stay in the schema for rows written before this change. Only deletion, restoration and the cleanup step touch them.
- The administrator has no second factor. That is outside this decision.
- How many failures AimHarder allows, and what it answers for an unknown email, are not known and are not to be tested against it ([observed contract](../api-research.md#rejected-sign-in-2026-12-28)).
