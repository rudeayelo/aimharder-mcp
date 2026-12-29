# Hosted pilot operating cost and capacity

**The hosted service costs about EUR 7.20 a month, under the EUR 10 target.**

| Item | USD a month |
| --- | --- |
| Cloudflare Workers Paid, shared with other projects of the account | 5.00 |
| Domain `aimdeeper.com`, USD 11.17 a year | 0.93 |
| **Total before tax** | **5.93** |

The euro figure adds 21% tax and counts one euro per dollar. No invoice was inspected. AimHarder and Resend add nothing.

From 2026-11-30 to 2026-12-27 (28 days) everything was far inside what Workers Paid includes:

| Resource | Used |
| --- | --- |
| Worker | 17,260 requests and 268 s of CPU |
| `AUTH_DB` | 2.5 million rows read and 9,880 written |
| `RECOVERY_DB` | 103,000 rows read and 61,000 written |
| Account objects | 31.5 GB-s on the heaviest day, 2026-12-28 |

Twenty active people would fit too, except for a little extra CPU. This estimate takes the busiest measured day of each resource, with one active person, and multiplies it by twenty people and thirty days:

| Resource | Estimate for a month | Included |
| --- | --- | --- |
| Worker requests | 1.6 million | 10 million |
| Worker CPU | 44 million ms | 30 million ms |
| D1 rows read | 170 million | 25,000 million |
| D1 rows written | 3.1 million | 50 million |
| Account objects | 19,000 GB-s | 400,000 GB-s |

The busiest day of the Worker was 2026-12-28, a release day, with 2,620 requests and 73.2 s of CPU. A million extra ms of CPU costs USD 0.02, so the 14 million above the included amount would add about USD 0.30 a month.

The rest of this page is historical: the measurements, assumptions and open questions of each date, in their own words.

Sign-in change, 2026-12-28: people [sign in with the AimHarder account](adr/2026-12-28-sign-in-with-the-aimharder-account.md). Portal passwords and the verification and recovery emails no longer exist, so the figures below about password hashing and those emails describe the earlier service. Signing in now waits for one AimHarder request, and an invitation is the only email.

The accepted target is **20 invited participants and at most EUR 10/month in service operating cost**. These measurements and assumptions were collected on 2026-10-19 for [ticket #84](https://github.com/rudeayelo/aimharder-mcp/issues/84). Sustainable full-runtime capacity and an all-in cost conclusion remain **unverified**. No purchases or plan changes are authorized. Functional success above a nominal CPU allowance does not establish a reliable free service.

## Owner-selected Paid plan (2026-10-29)

The owner reports having completed the Cloudflare upgrade to Paid. This later owner action replaces the Free-only premise for future capacity assessment; it does not rewrite the historical Free observations or establish when earlier invocations ran under a paid subscription. The [capacity-reference amendment](adr/2026-10-28-best-effort-hosted-telemetry-delivery.md#owner-selected-paid-capacity-reference-2026-10-29) preserves the existing budget target and remaining measurement gates. The later [authenticated dashboard review](hosted-telemetry-resource-followup.md#authenticated-dashboard-verification-2026-10-29) independently confirms Paid as the current subscription, with USD 5/month plus usage displayed. No invoice or all-in monthly cost was inspected; the earlier subscription API read returned 403. The agent made no purchase or plan change. Earlier no-upgrade statements describe their original authorization stage; no additional purchase or plan change is authorized by the owner's report.

## Owner-directed deferral (2026-10-27)

The owner deferred cost and capacity validation for the current round, prioritizing [lifecycle and isolation](hosted-pilot-acceptance.md#current-validation-priority-2026-10-27). No new cost or capacity measurements were taken for this checkpoint. The accepted 20-participant/EUR 10-per-month planning target remains unchanged and its feasibility remains unverified; deferral is not budget acceptance or a readiness conclusion. The existing observations, assumptions and outstanding measurements below remain historical evidence and deferred work. No purchase or plan change is authorized.

## Actual observations

| Component | Observation | Scope and limit |
| --- | --- | --- |
| Workers plan | Authenticated dashboard shows Free, USD 0, 100,000 requests/day and nominal 10 ms CPU/invocation | Account state, not a promise that all authentication/maintenance traffic fits |
| Current full-runtime Worker | Source 98da176, 2026-10-19 16:00:00–19:22:28 UTC: 265 requests, 29 subrequests, zero errors; 7,884,987 microseconds total CPU (7,884.987 ms), P50 23.385 ms, P99 132.197 ms. Total CPU / requests is 29.7546679245 ms/request | One exact script; current immutable deployment/source/bundle identity checked before and after, with local artifact rehashed rather than live module bytes refetched. Adaptive sampling and recent ingestion may apply. No HTTP/Cron/password/query/object attribution or individual above-limit count; not a load test, invoice or sustainable-capacity proof |
| Existing test Worker | 2026-10-18 10:32:38–2026-10-19 10:32:38 UTC: 586 requests, 13 subrequests, zero errors; 14,421,791 microseconds total CPU; P50 17.072 ms, P99 110.131 ms | Earlier #74 bundle, not the complete runtime or a password-specific cohort. Adaptive/reservoir metrics may be sampled. Total CPU / requests is 24.610565 ms/request; quantiles are not a mean or total |
| Existing account object | Separate 24-hour window ending 2026-10-19 11:00:22 UTC: nine invocations; 56.751 ms total CPU, 68.618163 seconds active time, 8.783124864 GB-s duration; eight SQLite rows read, one written, 13 subrequests; zero reported CPU/memory/fatal errors | Earlier #74 namespace. Empty storage results mean unavailable, not zero bytes. Not a 20-account workload |
| Actual independent recovery probe | One quiet native scheduled invocation: 0.520 ms CPU, zero errors. One nonempty restored-data purge: 14.579 ms CPU, zero errors | Separate synthetic-only provider experiment using the real deployed maintenance implementation; the purge exceeds the nominal Free CPU allowance. Not sustained load, authentication or billing evidence |
| Shared D1 dashboard | 2026-10-19 account-wide baseline: two of ten databases; 30.38k/5M daily rows read, 117/100k written, 360.45 kB/5 GB current storage, 5.35 kB-month metered | Shared account includes other services; not pilot-only. Later authority creation/resource changes require fresh inventory |
| Full owner-runtime activation | Later 2026-10-19 read-back confirms three account databases, the independent recovery binding and five-minute cron; its new watchdog has one actual `ok` scheduled-handler row | Current topology/handler-health evidence, not attributed scheduled CPU, complete storage usage, sustained workload or billing |
| Resend usage API | Daily 0/100 messages; monthly 5/3,000 (five sent, zero received); domains 2/3; API rate 10/1,000 ms | Actual shared account quotas/counters, not attribution of those five messages. Sender/DNS and invitation/verification/recovery delivery have separate functional evidence |
| Domain renewal | Authenticated registrar shows `ahmcp.link` renewal USD 7.20/year, equivalent to USD 0.60/month amortized; active, expiry 2027-10-17 | Existing registration and auto-renew setting unchanged. Not an invoice, tax determination or actual EUR card charge |

Retired host note (2026-11-25): `ahmcp.link` in the domain renewal row above is the retired host, kept as it was observed or decided at the time. The service moves to `askharder.com`, with the isolated test environment at `pilot-test.askharder.com`, in [#142](https://github.com/rudeayelo/aimharder-mcp/issues/142). There is no redirect, and the old hosts are removed once the switch is verified. The `askharder.com` renewal price has not been inspected. Superseded, 2026-12-27: that switch was deployed, and the product is now AimDeeper on `aimdeeper.com` ([decision](adr/2026-12-27-product-name-aimdeeper.md)).

The current full-runtime aggregate was read at **19:22:35 UTC**. Live GraphQL schema descriptions verify microseconds for both its CPU sum and quantiles. Its quotient and quantiles do not identify which operation consumed CPU or how many invocations exceeded a limit; zero aggregate errors do not establish that all calls fit Free. No provider configuration, purchase or plan change occurred.

The saved provider schema explicitly defines GraphQL `sum.cpuTimeUs` in microseconds. The earlier scheduled-only purge aggregate contains 14,579 microseconds, giving **14.579 ms**; the separate quiet aggregate contains 520 microseconds, giving **0.520 ms**. These existing one-request, zero-error groups are independent of ephemeral WebSocket timing fields. They belong to the synthetic recovery experiment, not newly sampled full-runtime cohorts or invoice evidence; adaptive sampling and the saved scheduled-only attribution remain limits; this follow-up did not reconstruct that attribution from raw request logs.

The [Workers CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) explicitly give **Free Cron 10 ms per invocation**; the 30-second Cron allowance for intervals under one hour belongs to Paid. A five-minute Free schedule does not gain that Paid allowance. The [pinned official limits table](https://github.com/cloudflare/cloudflare-docs/blob/ad94344bd858a8e21de0c6ebd04e5cf904a052fd/src/content/docs/workers/platform/limits.mdx#L67-L82) and its [CPU flexibility note](https://github.com/cloudflare/cloudflare-docs/blob/ad94344bd858a8e21de0c6ebd04e5cf904a052fd/src/content/partials/workers/isolate-cpu-flexibility.mdx#L6) permit occasional excess but do not guarantee recurring headroom or a cold-start exemption. The 14.579 ms purge therefore exceeds the published Free Cron allowance despite its success. The observed zero errors do not remove the capacity concern.

Units of the saved ephemeral `trace-v1` WebSocket top-level `cpuTime`/`wallTime` remain unresolved: public workerd duration conversion alone does not establish the hosted RPC-to-WebSocket JSON bridge. Do not assign those fields inferred units or mix them with the explicitly defined `cpuTimeUs` aggregates. Worker upload/startup time and local wall timings are not authentication CPU. Aggregate totals provide a baseline, while a bounded full-runtime cohort must establish password hashing, ordinary query/OAuth traffic and maintenance separately. Maintained password hashing must not be weakened to fit a plan.

Primary contracts: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [object metrics](https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 billing](https://developers.cloudflare.com/d1/observability/billing/), [Resend usage API](https://www.resend.com/changelog/account-usage-api) and [Resend pricing](https://resend.com/pricing?product=transactional). Published allowances are distinct from the actual account observations above.

## Explicit 20-participant planning case

This is arithmetic for comparison with measurements, not an observed load test. Use 30 days/month, 20 participants, 100 MCP operations per participant/day, 200 password operations/month, at most 200 emails/month and 20,000 additional portal/discovery/OAuth HTTP requests/month. Assume one incoming HTTP request per MCP operation initially; actual client discovery, refresh, retries and fanout must replace this assumption. A five-minute maintenance schedule contributes **8,640 scheduled invocations/month**. This gives **88,840 Worker invocations/month** (60,000 + 200 + 20,000 + 8,640), or about 2,961/day averaged; daily peaks, shared usage and abuse matter independently of the average. No traffic generation is authorized by the arithmetic itself.

| Resource | Published Free boundary | Planning constraint to verify |
| --- | --- | --- |
| Worker requests/CPU | 100,000/day; 10 ms CPU/invocation for Free HTTP and Cron | Count actual HTTP plus scheduled invocations, per-day peaks, retries and other account services. Verify password and maintenance CPU independently; low monthly request count cannot compensate for per-invocation failure |
| Object requests/duration | 100,000/day; 13,000 GB-s/day | At the stated 0.128 GB billing-memory assumption, 20 objects active one hour/day consume 9,216 GB-s/day. Continuous residency consumes 221,184 GB-s/day and exceeds Free. Measure actual active residency/idle release and concurrent sessions; no claim that objects stay active for only one hour |
| D1 reads/writes/storage | 5M rows read/day; 100k written/day; 5 GB/account | Include application and independent authority, request/operation leases, OAuth/refresh, journal, deletion cron, indexes, retained authority history, other services and recovery workload. Actual rows per operation and retained sizes are pending |
| Mail | 3,000/month, 100/day, three domains | 200 messages/month fit the monthly allowance only if shared traffic, invitation/verification/recovery bursts and retries also fit. Twenty password admissions may each send invitation plus verification; recovery and replacement invitations add mail. Successful delivery is separate from quota arithmetic |

Do not scale the old aggregate CPU quotient into password CPU, derive storage from an empty metric group or treat sampled success as a guaranteed quota. Model peak simultaneous users and delayed/uncertain upstream calls: wall wait, object residency and account serialization can dominate duration even when query CPU is small. Include the independent recovery watchdog and retention/copy policy; disabling them is not a cost optimization.

## Preparation residency planning amendment (2026-10-21)

The implemented [bounded residency decision](adr/2026-10-21-bounded-preparation-residency.md) keeps an account actor active while unused action preparations remain, through their original two-minute TTL. The isolated [native comparison](validation.md#bounded-preparation-residency-native-comparison-2026-10-21) passes; code-only test-pilot activation/native context are verified, while measured full-runtime residency/cost remain pending. [Durable Object duration pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/#when-does-a-durable-object-incur-duration-charges) counts non-hibernating wall time at the allocated memory, rather than only CPU execution.

Using the existing **0.128 GB** planning assumption, one otherwise idle, non-overlapping full 120-second preparation window contributes **15.36 GB-s**. Twenty participants with one such window each per day contribute **307.2 GB-s/day**; ten windows each contribute **3,072 GB-s/day**. These are illustrative full-window planning scenarios for those windows, not observed traffic or guaranteed account headroom. Overlap within one actor coalesces; already active work may overlap that time. Distinct actors add. Continually arriving new preparations can keep an actor resident across multiple bounded promises, so there is no two-minute overall daily cap. Ordinary reads do not create a preparation hold; the model must count actual preparations rather than treat every MCP operation as one.

The timer scans at most 32 in-memory bindings and performs no I/O or lease renewal. A 120-second hold is not 120 seconds of CPU. Actual extra object GB-s, CPU, concurrent accounts, shared remaining allowance and 20-participant/monthly-budget sustainability still require measurement. No purchase or plan change follows from this amendment.

## Currency, tax and recurring total

With every service within its existing Free quotas, the **conditional** incremental provider charge is USD 0/month for Workers/D1/objects and USD 0/month for Resend, plus **USD 0.60/month** domain renewal amortization. Existing shared services still consume allowances. This is not an accepted full-runtime quote or permission to incur overages. The selected Free plan may fail a capacity requirement even while its charge remains zero.

For a stated conservative scenario only, use **EUR 1 per USD 1 and 21% tax** on every USD charge: domain amortization becomes **EUR 0.726/month**, leaving **EUR 9.274/month** of the target. These are assumptions, not a current exchange rate or verified tax treatment. Replace them with applicable invoice currency/tax/fees when known, retaining the USD source amounts. No provider invoice or EUR card settlement has been inspected. Published Resend Pro starts at USD 20/month and already exceeds EUR 10 under this scenario; it is not an authorized fallback. Any paid Cloudflare plan needs its own complete, explicitly approved cost decision.

Personal ChatGPT subscriptions and Hermes/LLM usage are excluded from the **service** budget in this planning case and must be identified separately for the actual client/account chosen. This does not claim free client availability. Engineering/support time, participant devices and connectivity are also excluded; no monetary estimate for them has been accepted.

## Measurements required before a readiness decision

Record the exact full deployed source, Free account settings, UTC window, sample size, units and attribution method. Obtain privacy-preserving password admission/sign-in/recovery cohorts and ordinary portal/OAuth/query cohorts; record failures and above-limit CPU instead of averaging them away. Measure real-client refresh/discovery traffic, object requests/GB-s/residency and storage, both D1 databases' rows/storage/growth, five-minute cron CPU and shared remaining quotas. Retain aggregate metadata only; do not enable body/URL logs or fetch email bodies to obtain billing evidence.

Apply the measured per-operation costs to the explicit 20-participant scenario, including daily peaks, retry/abuse allowance, recovery and existing shared consumption. Report observed results separately from extrapolation, provider policy and invoice assumptions. A material CPU, protocol, quota or budget problem leaves #84 open for a revised decision; no scope reduction, purchase or plan change follows automatically.

## Partial bounded telemetry measurement (2026-10-29)

Under the independently confirmed Paid reference above, the owner-authorized [bounded scheduled CPU capture](hosted-telemetry-cpu-capture.md) supplies seventeen integer-ms stateless producer samples, including five no-op baseline runs. The last comparison cell is incomplete after transport closure; cleanup restored disabled export and removed the observer. Separate object/observer consumption, loaded purge capacity, storage, shared allowances, complete invoice and the sustainable twenty-participant budget remain unverified. Raw producer WebSocket timing units are still not inferred. No budget/capacity acceptance, further purchase or sustained activation follows.

## Completed bounded telemetry matrix (2026-10-30)

The owner-authorized [unavailable-only repetition](hosted-telemetry-cpu-capture.md) completes four five-sample stateless producer cells under the Paid reference. Its five fresh rows exclude the original interrupted two. The later window and five-sample, zero-purge scope prevent exact causal-overhead, loaded capacity or sustainable monthly-budget claims. Separate object/observer consumption, storage, shared allowances and the complete invoice remain unverified. Export is disabled and the temporary observer is removed; the budget target and deferred capacity work are unchanged.
