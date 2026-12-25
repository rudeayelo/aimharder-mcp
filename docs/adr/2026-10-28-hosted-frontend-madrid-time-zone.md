# ADR: fixed Madrid time zone in the hosted frontend

Status: accepted hosted frontend product requirement on 2026-10-28. The provenance and action policy below was specified on 2026-12-25 under #108 and implemented in the same delivery; deployment and real-client acceptance remain separate. Amends hosted presentation/setup under the [default gym time-zone decision](2026-09-24-default-gym-time-zone.md). Local stdio configuration and backend overrides remain supported.

## Context

The current portal exposes per-gym IANA fields and time-zone provenance. Some sporting-action paths also require user-confirmed time-zone provenance. The owner considers these controls and references unnecessary for the current participants, and requires the hosted frontend to use `Europe/Madrid` without mentioning time zones. Support for other regions can be exposed later.

## Decision

Do not display time-zone controls, provenance labels, confirmation steps or explanatory time-zone copy in the hosted frontend. Use `Europe/Madrid` for the current frontend experience. Retain the backend's ability to configure a zone manually for future needs. The onboarding test is a useful class query, not verification of the zone.

This is a product configuration choice, not discovery of a gym's authoritative zone or proof of participant confirmation. Do not label an application-selected default as `user-confirmed`. The owner subsequently confirmed that AI-chat answers and confirmations should also omit time-zone explanations/checks while backend configuration and truthful tool-result metadata remain available. This decision does not remove tool-result metadata or change output contracts.

## Provenance and action policy (2026-12-25, #108)

Hiding the HTML fields alone was insufficient: action preparation and execution required `user-confirmed` provenance, and a settings save without zone fields replaced saved mappings with an empty object. The compatible policy is:

- **Provenance stays truthful, with no new value.** A gym without a stored zone reports `timeZone: "Europe/Madrid"` and `timeZoneStatus: "assumed"`. A stored override reports its zone with `timeZoneStatus: "user-confirmed"`. Tool output contracts do not change.
- **Only the hosted service accepts a service-selected zone for actions.** The shared client has one configuration option, `serviceSelectedTimeZone`, off by default. The hosted service turns it on for every client it builds from a participant’s connection and never stores it in the encrypted connection. With it on, booking creation, both cancellations, activity publication and activity deletion can be prepared and executed for a gym whose zone is `assumed`. With it off, as in the local stdio server, behavior, messages and tests are unchanged: booking, cancellation and publication preparation keep requiring a `user-confirmed` zone and return `CONFIRMED_GYM_TIME_ZONE_REQUIRED`, while activity deletion can still be prepared under an assumed zone and comes back `stale` at execution, as before.
- **An action never runs under a zone or provenance other than the one it was prepared under.** Execution and original-account reconciliation compare the current gym's zone and provenance with the prepared preview or recovery facts. In the hosted service a stored-zone change also writes a new connection revision, which already discards unused preparations and refuses reconciliation under another revision. Booking, cancellation and deletion recovery facts already carried provenance in their preview. Only publication recovery facts lacked it: those written before this change have no provenance field, were only ever prepared under `user-confirmed` provenance and are read that way.
- **Stored zones win.** A stored override stays effective and `user-confirmed`. A portal form or settings API request without zone fields keeps the stored zones, including those for gyms the account no longer reaches. Explicitly submitted zones are validated against the verified gyms and replace the stored ones; an explicit empty object in the settings API is the only way to clear them. Replacing the AimHarder account starts without the previous account's zones. A password update keeps them.
- **The portal shows no zone fields, labels or explanations.** Manual zone configuration remains available through the authenticated settings API.

Connections stored before this change, with or without overrides, need no migration: the hosted option is applied when the client is built, not read from the stored envelope.

## Consequences

Existing non-Madrid overrides keep working unchanged and stay labelled `user-confirmed`. A participant without overrides can use date queries and every confirmation-gated action under the assumed Madrid zone, and each result still says `assumed`. If an assumed zone is wrong for a gym, relative dates and gym-local wall times can be wrong; the fix is a manual backend override, not a participant setting.

The hosted booking preparation tool descriptions no longer state a user-confirmed zone requirement, because that requirement no longer applies there. Service-authored AI-chat wording that mentioned zones was removed under #115: the [hosted chat texts decision](2026-12-25-hosted-chat-texts.md) leaves zone explanations out of hosted notices, tool descriptions and errors, while results keep `timeZone` and `timeZoneStatus`.

Exact sporting-action previews, the confirmation switches defined in the [write confirmation preference decision](2026-10-30-account-write-confirmation-preference.md), mandatory confirmation for cancellations and deletion, role rules, single-use execution, upstream state checks and honest original-account read-back are unchanged. A change to zone confirmation is not removal of those action safeguards.
