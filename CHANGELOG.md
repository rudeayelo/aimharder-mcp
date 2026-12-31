# aimharder-mcp

## 0.6.2

### Patch Changes

- f43685b: Read class schedules in which AimHarder labels a full class's limit with a suffix, such as `20 (2)`. The capacity is the leading number; before, the whole interval failed with `INVALID_CLASS_RESPONSE`.

## 0.6.1

### Patch Changes

- b2910af: The README and the domain glossary (`CONTEXT.md`) name the hosted service AimDeeper, on `aimdeeper.com`, its one hosted environment. The local server and the package name do not change.
- 34e5e00: The README, the domain glossary (`CONTEXT.md`) and the write-confirmation guide describe signing in to the hosted service with the AimHarder account. The local server does not change.
- 697ca54: Your AI app now gets a short explanation of the arguments that are easy to misread: the action reference, the confirmation markers, and the results, loads and difficulty variant when publishing activity. No tool, input or result changes.
  
  The README now helps you choose between this package and AimDeeper, the hosted service, compares them, and explains how to set up and update each one. The configuration, tool and app guides say which of the two they are for, and their links work from the installed package.
- 3f39386: No change to how the local server behaves: booking, cancellation and activity publication still need a gym zone set in `AIMHARDER_GYM_TIME_ZONES` and still fail with `CONFIRMED_GYM_TIME_ZONE_REQUIRED` without one. The shared client gains an internal option, off by default and not read from the environment, that lets the hosted service run these actions under its assumed `Europe/Madrid` zone. The write-confirmation guide now mentions that hosted exception.

## 0.6.0

### Minor Changes

- e2a0e44: Older gym workouts can now be found and prepared for publication, up to about seven weeks back. Before, `get_published_workouts` and `prepare_activity_publication` only looked at the newest page of the gym feed, about the last eight or nine days, so an older WOD came back as unavailable or `missing`. The gym feed is now read page by page, up to six pages. `get_published_workouts` reports how far it searched in its coverage (`pagesRead`, `searchedBackTo`, `endOfFeed`, `stopReason`). A `missing` source now says how many pages were read and back to which date.

## 0.5.8

### Patch Changes

- f66d86d: `prepare_activity_publication` now prepares gym workouts where an exercise has a single load, such as `40` %RM. Before, the whole workout was rejected with `INVALID_ACTIVITY_SOURCE` because the Copy source mirrors that load into its alternative fields. Any other difference between the gym workout and its Copy source is still rejected.

## 0.5.7

### Patch Changes

- e073c6a: Update the README's note on the hosted service: its isolated test environment is configured for `pilot-test.askharder.com`.
- 6eb310f: Fix `prepare_activity_publication` always failing with `INVALID_ACTIVITY_PREFERENCES`. AimHarder's redesigned settings page no longer contains the publication audience, so the server now reads it, and the WOD TV setting, from AimHarder's settings API. Unknown values and Aimfighter accounts still fail closed.

## 0.5.6

### Patch Changes

- 1bf7090: Fix activity preparation for Copy notes with a trailing line break, strength complexes, and confirmed kilogram loads entered in pound-configured fields.

## 0.5.5

### Patch Changes

- b495c89: Correct RFT completed-round and unfinished-round repetition fields. Keep publication in draft until elapsed time and completed rounds are explicitly supplied, and reject rounds above the prescribed target.

## 0.5.4

### Patch Changes

- 28fecf0: Add independent per-account confirmation switches for booking creation and workout publication, both enabled by default. Local stdio supports AIMHARDER_REQUIRE_BOOKING_CONFIRMATION and AIMHARDER_REQUIRE_PUBLICATION_CONFIRMATION. Cancellation and deletion confirmations remain mandatory; all exact preparations, fresh checks, single-use execution and read-back remain in force.
- 9bc49fc: Preserve the EMOM grouping selector and clarify workout interpretation in MCP schemas and read results using a five-weekday API/UI comparison: interval groups, AMRAP ladders, maximum-effort sentinels, RFT rounds versus time limits, independently filtered titles, and outer sets versus inner complex repetitions. Preserve original prescriptions and unknown values.

## 0.5.3

### Patch Changes

- c2925a4: Clarify self-service onboarding terminology in the packaged domain glossary. Hosted product-experience decisions and design references are recorded separately; runtime behavior is unchanged.
- 477afd1: Document optional hosted LogNorth configuration and its isolated-test activation. Local stdio behavior and tool contracts are unchanged.

## 0.5.2

### Patch Changes

- 3762051: Add trusted account identity verification for hosted credential custody while preserving the local MCP tools and behavior.
- 4bcccc4: Add trusted deletion dispatch coordination and read-only original-account reconciliation for hosted use while preserving local MCP inputs and results.
- c9d9bd4: Preserve local activity publication while adding trusted pre-dispatch coordination and read-only original-account recovery for hosted execution.
- edd14f8: Add trusted per-execution dispatch coordination and read-only booking reconciliation interfaces for hosted use while preserving local MCP contracts.
- dfa9a63: Add trusted cancellation dispatch and read-only recovery hooks for the hosted account coordinator, preserving local cancellation contracts and credit uncertainty.
- 9b8d81d: Use manual Fetch redirect handling while rejecting non-success responses, preserving credential forwarding protections and supporting the Worker runtime.

## 0.5.1

### Patch Changes

- 114b17d: Preserve source complex grouping and repeat counts in published workouts, difficulty variants, and personal-activity prescriptions.

## 0.5.0

### Minor Changes

- 02ad64d: Remove booking-creation credit-use warnings so clients request one confirmation of the exact gym, class and local date/time. The `credit` field is removed from `prepare_booking_creation` and `execute_booking_creation` outputs and schemas. Cancellation credit-loss warnings and confirmation requirements remain in effect.

## 0.4.3

### Patch Changes

- 9b48e81: Simplify the README around current setup and capabilities, link to detailed validation evidence, and remove accepted validation gaps from the roadmap.

## 0.4.2

### Patch Changes

- c4be615: Allow an explicitly confirmed actual kilogram load in a verified Copy repetition/load field configured for kilograms even when the original prescribed load is empty. Preserve the empty source prescription and require the same confirmation and fresh read-back as other activity results.

  Report bounded error-array counts and valid Copy-field positions for activity publication rejections without exposing upstream messages or private response data.

  Support EMOM completed rounds in the verified Copy result field and keep incomplete EMOM preparations as read-only drafts listing the missing block results. Preserve source round prescriptions.

  Materialize selected activity-variant prescriptions, scores and actual loads in active top-level payload fields, preserving unselected variant branches, so backends that persist active fields receive the chosen content.

  Reconcile observed own-activity formatting without weakening source verification: canonical integer encodings, unchanged notes text with inserted markup, exact source calorie alternatives, and removed split alternatives when the confirmed actual kilogram value still matches. Retain conflicts for changed identities, scores, loads, units and text.

## 0.4.1

### Patch Changes

- cd71a31: Accept exact split-kilogram Copy normalization, bounded nested variants, and canonical decimal-string exercise IDs when preparing activity publication. Permit explicitly confirmed actual kilograms on exercises already prescribed in kg, while keeping source alternatives and read-back checks intact.

## 0.4.0

### Minor Changes

- bf6aa07: Add confirmation-gated publication of own activity results from a verified gym workout and deletion of a verified own activity entry. Both actions show a read-only preview, recheck the exact target, attempt one write, and report a fresh account view. Document the supported inputs and the remaining live write-contract limits.

## 0.3.0

### Minor Changes

- 6a09a76: Expose validated source exercise IDs, own-account latest 1RM and progression queries, and bounded exercise-name search. Add calculated loads beside eligible current/future workout `%RM` prescriptions, including source-labeled split alternatives, while preserving original instructions and incomplete-coverage statuses.

## 0.2.0

### Minor Changes

- 2e68ea2: Add account-scoped booking creation and cancellation with read-only previews, single-use action references, separate confirmations, and fresh state checks. One standard Open Box booking and cancellation cycle was observed live at 9NBC; late credit loss and credit balances remain unverified.

## 0.1.2

### Patch Changes

- 12cbef4: Prepare reviewed Changesets version pull requests and publish npm releases through GitHub Actions with trusted publishing. Keep the consumer version pins synchronized with each release.

## 0.1.1

- Corrected consumer documentation, added the Codex guide, and kept the MCP behavior of 0.1.0. The exact npm artifact passed the live MCP registry check recorded in [validation](docs/validation.md#public-npm-and-client-checks-2026-09-24).

## 0.1.0

- First public npm release of the local, read-only AimHarder MCP server. The exact npm artifact passed the live MCP registry check recorded in [validation](docs/validation.md#public-npm-and-client-checks-2026-09-24).
