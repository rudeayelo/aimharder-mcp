# Product experience design

The decision record for the AimDeeper user experience: the approved design of the portal, administration and emails, how a person moves through them, and the landing content that is still to be designed. It describes the current state. History lives in the issues and at tag [`archive/95-iteration-1`](https://github.com/rudeayelo/aimharder-mcp/tree/archive/95-iteration-1).

- Design source: the Figma file [«AIHarder»](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder), per the [Figma decision](adr/2026-11-24-figma-design-source-of-truth.md). Its pages and the round rule: [design/README.md](../design/README.md).
- Map: [#103 — Deliver the remote MCP UX/UI and GitHub documentation](https://github.com/rudeayelo/aimharder-mcp/issues/103). Each implementation ticket links the frames it builds and wins over this record on behavior.
- Landing: [#95](https://github.com/rudeayelo/aimharder-mcp/issues/95) stays open for it; its design is [#139](https://github.com/rudeayelo/aimharder-mcp/issues/139).
- Name and domain: [the product name is AimDeeper](adr/2026-12-27-product-name-aimdeeper.md).

Nothing here is implemented or deployed by being written down. The [implementation baseline](#implementation-baseline) says what runs today.

## Who it is for and the journey

The primary user is a member of the maintainer's gym who wants to use their AimHarder account from an AI chat, without learning what MCP is and without asking an operator for help. The pilot is invitation-only.

**Invitation → sign in with AimHarder → default gym (only with several gyms) → connect the AI app → Settings.**

There is one account to remember: the person signs in with the AimHarder email and password they already have ([decision](adr/2026-12-28-sign-in-with-the-aimharder-account.md)).

The portal never claims that a query worked: an authorized app is not evidence that a sporting query succeeded, and no telemetry is added to find out.

## Decisions

1. **Scope: invitation-only pilot, designed to be opened later.** No open registration, waiting list or sign-up flow. Access copy and entry actions are one component variant, so opening the service later is a variant change, not a redesign.
2. **Order: the portal is implemented before the landing is designed.** Portal order, from #103: #170 and #108 → #107, #171, #109, #110, #113, #172, #114, #115 → #112 → #117. Then the landing: design in #139, implementation in #106.
3. **Name: AimDeeper** in everything a user sees: web, emails, the hosted MCP server display name, service-authored text, OAuth consent and user documentation. `aimharder-mcp` is only the npm package and repository name. Domain `aimdeeper.com`, support address `support@aimdeeper.com`. The brand stays cheap to change; the rationale and reopening triggers are in the [name ADR](adr/2026-12-27-product-name-aimdeeper.md).
4. **There is no Home.** The signed-in landing is the **Settings index** with two entries: Account and AI apps. On desktop the two are tabs and Settings opens on Account. When AimHarder rejects the saved password, `/` asks for the current one first, with «Not now» to go on to Settings, where a notice leads back to it. Administrators also get a way in to Administration.
5. **First setup is a linear onboarding that resumes where the person left:** choose the default gym, only with several gyms (D3) → connect the AI app (D5, D6). Two steps with several gyms, and no step count with one. It needs no new stored state: a person who never authorized an app is in onboarding; anyone who ever did lands on Settings ([#112](https://github.com/rudeayelo/aimharder-mcp/issues/112)).
6. **No suggested first question in the portal.** Example questions live in the FAQ.
7. **AI apps: ChatGPT, Hermes and any app that can register itself.** «Connect an app» (D5) is one generic guide: copy the address, add it as an MCP server or custom connector, sign in and allow. It works for an app that supports OAuth with Dynamic Client Registration as a public client with PKCE ([#151](https://github.com/rudeayelo/aimharder-mcp/issues/151), [decision](adr/2026-12-28-ai-apps-register-themselves.md)), and the consent page (D10) tells known web apps, apps on this device and unknown addresses apart by the address the app returns to. ChatGPT and Hermes keep a step-by-step guide (D6) and a shared client ID; Claude has none and would use the generic guide; no real Claude on the web has been tried. (Until 2026-12-28 only ChatGPT and Hermes were offered.)
8. **Language and Theme live in the footer on every width.** The header has only the logo.
9. **The Kettle appears in the portal only in the celebration** (D15) after the first authorized app: `tilted-spin` once at 200 px, and the poster without WebGL or with reduced motion. There is no Kettle guide in onboarding.
10. **Scripts are first-party and only an improvement:** every page works without them. Pages where a password is typed or an AI app is authorized carry no script; their «Loading» frames are not built.
11. **Every confirmation uses one pattern, the full-screen layer** (confirmation, destructive, celebration).
12. **Logo: no new investment** beyond the approved lockup on the new tokens.

### Rules for every screen

- The latest Figma round wins ([design/README.md](../design/README.md#figma-file)). Texts are the ones in the frames.
- Mobile and desktop, Light, Dark and System, English and Spanish. Every state in the linked frames exists in the browser.
- Pages use only the tokens and components of the portal foundation ([#170](https://github.com/rudeayelo/aimharder-mcp/issues/170)); a missing piece is added there, never drawn inside a page.
- Contrast at least 4.5:1 for text and 3:1 for large text and non-text UI, in both themes; every control labeled and reachable by keyboard with a visible focus ring; nothing clipped at 200 % text.

### Brand seam rule

The product name, domain, support address and brand colors are defined **once**:

- **In Figma:** a brand variable collection with string variables (product name, domain, support email) and color variables. Every text layer that contains the name, domain or support email is bound to the string variables. Components reference semantic color roles, never raw hex values.
- **In code:** one brand module, [brand.ts](../hosted/src/brand.ts), that every user-facing string reads from, with a test that fails when a user-facing surface hard-codes the name or domain ([#141](https://github.com/rudeayelo/aimharder-mcp/issues/141)).

A screen, email or document that types the name, domain, support address or a brand hex value by hand is a defect.

## Navigation map

«Today» means the route exists in [`hosted/src`](../hosted/src) now; «target» means the approved design adds it. A target route marked «set by» has no fixed path yet: the ticket decides it. Page codes (A2, D5, …) are the frame names in Figma.

### Public visitor (signed out)

| Page | Route | State | Ticket |
| --- | --- | --- | --- |
| Landing | Set by #106 | Target, not designed yet | #139, #106 |
| `/` without a session | `/` → Sign in | Today: redirect | #170, #112 |
| Sign in with AimHarder, and its results | `/sign-in` | Today | #203 |
| Sign in from the AI app | `/sign-in`, reached from `/oauth2/authorize` | Today | #203 |
| Accept invitation; expired; can't be used | `/accept-invitation?token=…` | Today | #203 |
| AimHarder password recovery | AimHarder's own page, linked from the form | Today | #203 |
| FAQ page | `/faq` | Today | #170 |
| Something went wrong | Any page on failure | Target | #170 |
| Privacy | `/privacy`, linked from the footer of every page | Today | AIMH-26 |

### Participant (signed in)

| Page | Route | State | Ticket |
| --- | --- | --- | --- |
| Where a signed-in person lands | `/`: the Settings index once any AI app was ever authorized; otherwise a redirect to the onboarding step the stored state is at | Today | #112 |
| Onboarding: default gym (D3), only with several gyms | `/setup/gym` | Today | #112, #113 |
| Onboarding: connect an app (D5), guides (D6) | `/setup/app`, `/setup/app/chatgpt`, `/setup/app/hermes` | Today | #112, #109, #110, #151 |
| Settings index (mobile); wide screens open the Account tab | `/` | Today | #112 |
| Celebration (D15) | Layer over the Settings index, once after the first authorized app | Today | #112 |
| Saved password rejected by AimHarder | `/`; «Not now» leads to `/?later=1` | Today | #203 |
| AI apps: list, empty state (E13); each app named as its consent page named it | `/connections` | Today | #109, #151 |
| Revoke an AI app (F1) | `/connections/revoke?client=…` | Today | #109 |
| Connect an app (D5): the generic guide and the step-by-step list | `/connect-clients` | Today, from Settings; the onboarding step is #112 | #109, #110, #151 |
| Guides (D6) | `/connect-clients/chatgpt`, `/connect-clients/hermes` | Today, with each app's shared client ID to copy | #109, #110, #185 |
| Consent (D10): known app, app on this device, unknown address | `/consent` | Today | #109, #151 |
| App can't connect (D11), request expired (D12) | `/consent/unavailable`, `/consent/expired` | Today | #109 |
| Account: AimHarder email, default gym, confirmations, sign out | `/account` | Today | #203 |
| Delete account (F8), deleted (F9), pending (F10) | `/account/delete`, then `POST /portal/account/delete` | Today | #172 |
| Session expired (E15) | Back to Sign in, then the same page | Today | #107 |
| Sign out | `POST /portal/sign-out` from Account | Today | #172 |
| FAQ page | `/faq`, linked from the footer | Today | #170 |

### Administrator

Administrators have everything a participant has, plus:

| Page | Route | State | Ticket |
| --- | --- | --- | --- |
| Way in | Mobile: a second group on the Settings index. Desktop: a navigation link | Today | #114 |
| Administration index (mobile) | `/admin` | Today | #114 |
| Invitations (desktop landing) | `/admin/invitations` | Today | #114 |
| Participants | `/admin/participants` | Today | #114 |
| Permissions | `/admin/permissions` | Today; `/admin/activity-access` redirects there | #114 |
| No access (H8) | Any `/admin` route for a non-administrator | Today (403) | #114 |

## Product requirements

These are accepted requirements that every screen has to respect.

### Portal scope

- The portal configures and manages the service. Sporting queries and actions happen in the AI chat: no sporting calendar, training history or booking forms in the portal.
- The portal account and each MCP client connection (an AI app's authorization) are separate things, each with its own lifecycle (see [CONTEXT.md](../CONTEXT.md)). Revoking an AI app and deleting the portal account are distinct actions, and each confirmation says exactly what it removes.
- Account holds the default gym and the two independent confirmation preferences from the [confirmation-preference decision](adr/2026-10-30-account-write-confirmation-preference.md): **Ask for confirmation when making a reservation** and **Ask for confirmation when posting a new workout**, both on by default and shared across apps. There is no global confirmation-off switch; cancellations and deletions keep mandatory confirmation.
- Administration (invitations, participants, permissions) is visibly distinct from the participant portal but built from the same components.

### Onboarding and AI apps

- Onboarding is self-service after the invitation, per the [self-service onboarding decision](adr/2026-10-28-self-service-invited-onboarding.md). Routine setup never depends on an administrator registering callbacks or sending configuration.
- Guides are very clear and concise. The person picks an app and sees only that app's guide: prerequisites, steps, the expected outcome of each step and recovery.
- Public configuration may be copied between the portal and the app. Passwords, tokens and live authorization URLs never appear in copyable text.
- Returning from consent lands the person back in the context of that connection.
- No time zones on the website, in AI-chat answers or in confirmations. The frontend uses `Europe/Madrid`; backend configuration and truthful tool metadata stay available ([hosted Madrid decision](adr/2026-10-28-hosted-frontend-madrid-time-zone.md)).
- Mobile priority: the invitation and signing in are fully usable on a phone. A mobile-ready website does not mean every AI app can be set up from a phone.

### Support and help

- Support is a dedicated human-operated address, `support@aimdeeper.com`, whose mail Cloudflare forwards to a mailbox at Google and whose replies go out through Resend, as the approved [Privacy text](../hosted/src/messages/privacy.ts) says ([#116](https://github.com/rudeayelo/aimharder-mcp/issues/116)). The address is not configured or tested. Before activation, check the domain's receiving setup, preserve existing mail routing, and test one inbound message and one reply ([Resend decision](adr/2026-10-18-resend-transactional-delivery.md)).
- Provider capabilities, from Resend's public documentation: the [Inboxes dashboard](https://resend.com/docs/dashboard/inboxes/introduction) receives, organizes and replies to threads, so a human-operated inbox needs no custom UI or receiving webhook here. [Creating an inbox](https://resend.com/docs/dashboard/inboxes/create-inboxes) requires a verified sending domain and either MX records or forwarding to a Resend receiving address; sending-domain verification alone does not make the address receive mail. [Pricing](https://resend.com/pricing) lists three inboxes on the free plan, counted against the transactional quota; these are published allowances, not this account's quota. No account, inbox, DNS or mail change has been made for this.
- **Contact support** opens a plain `mailto:` with no prefilled user data, configuration, credentials or diagnostic logs.
- Help is the FAQ page, linked from the footer: short expandable answers, each resolving one question with a next action when needed, and example questions to ask the AI app. Setup instructions stay in the guides; recovery instructions stay next to the state they recover from. No search, ticketing or custom inbox in the portal.
- GitHub is the technical entry point for local and remote usage. Finishing routine onboarding never requires reading GitHub documentation.

### Language and appearance

- English and Spanish for every text, including navigation, actions, examples, FAQ, alternative text and accessible names. The Language menu says **English** / **Español**, with no flags or country choice. Brand names, technical identifiers, workout prescriptions and user data are not translated. Project documentation stays in English.
- **System**, **Light** and **Dark** appearance, default System.
- Language and Theme sit in the footer on every width, never a gate before reading or signing in. Both work with a form or link and a cookie, without a script. The saved choice wins; otherwise the browser's language with English fallback, and `prefers-color-scheme` for the theme. No flash of the wrong theme ([#170](https://github.com/rudeayelo/aimharder-mcp/issues/170)).

## Kept from iteration 1

### Landing structure and content

The landing is designed after the portal is implemented ([#139](https://github.com/rudeayelo/aimharder-mcp/issues/139)). This is its agreed content.

| # | Section | Content |
| --- | --- | --- |
| 1 | Header | Logo, section anchors and **Sign in** (primary, compact). Language, Theme and GitHub are in the footer. |
| 2 | Hero | Three-line benefit headline (working copy: **Focus more on training, less on tapping.**, with the last phrase in blue), supporting line (owner-supplied: **Book classes, see your workouts and review the activity in your AimHarder account.**), **Sign in** as the primary action, and a **Works with** row of app marks at reduced emphasis. The Kettle sits beside an animated fictional conversation: a question arrives, the Kettle thinks, an answer appears. |
| 3 | Question wall | Centered title **Your classes, workouts and records, one question away**, three topic pills (Classes & bookings, Workouts & weights, Activity & records) and four rows of fictional questions drifting in alternating directions with faded edges; one question and its topic are emphasized at a time. |
| 4 | How you get started | Three steps, each with a small animated UI illustration: **Sign in with AimHarder → Connect your AI chat → Ask your first question.** App-specific instructions belong after sign-in, not on the landing. |
| 5 | FAQ | Support invitation beside the heading (“Can’t find the answer you need? Drop us a line.” plus the support address) and five expandable answers: how to get access (invitation-only; the only place the landing states the access policy), which AI chats can connect, what happens to AimHarder details, disconnecting access, and whether this is an official AimHarder product. |
| 6 | Closing and footer | Repeated **Sign in**; footer with the independent-project disclosure, GitHub, Support and Privacy. |

Content constraints:

- All conversations, questions and results are fictional and labeled as a demonstration; no real availability, bookings or records are fetched.
- Credential handling copy says the service stores AimHarder credentials encrypted and can decrypt them to authenticate; never claim zero storage or end-to-end encryption, and credentials never enter the AI conversation.
- App marks show ecosystem relevance, not verified partnership or full compatibility.
- Confirmation preferences are explained in settings, not in the landing pitch; the landing promises neither universal confirmation nor universal one-step execution.
- Privacy is a separate page with a readable document column and anchored contents, open to anyone at `/privacy` in both languages. The Spanish text is the maintainer's and the English one says the same; both are in [`hosted/src/messages/privacy.ts`](../hosted/src/messages/privacy.ts). A change to what the service stores, for how long or who receives it updates that text and its date in the same delivery. The controller's name and the date are two constants at the top of that file. The maintainer approved the text on 2026-12-29. It sends people to the support address, so it reaches production only once that address receives mail.

### 3D Kettle

The Kettle is a kettlebell-shaped character: blue body, dark circular face, orange recessed eyes, no mouth or limbs. It is the product's memorable asset and is used on the landing, in the landing footer and in the portal's celebration, not as a general mascot system.

- **Asset:** [kettle-body-32k.sog](../design/assets/kettle/README.md), a 32,768-Gaussian SOG body (414,243 bytes) with its provenance and licenses. Not the AI-generated videos and not the 17.8 MB source PLY.
- **Eyes:** drawn by a separate procedural rig, two deformable recesses on a fitted curved face surface, so blinks and gaze move the whole recess. The recess floor is the brand accent (`#FFAB62`) by default, shaded in lightness only so it stays vivid instead of turning brown; the colour and the floor's minimum light are module options the lab can tune.
- **Module:** one framework-free module in [`kettle/`](../kettle/README.md) (renderer, body, eye rig, clips as data, interaction), a private package never published to npm. Its consumers are the portal's celebration (D15), its local [lab](../kettle/README.md#the-lab) and the lab's tooling. The lab uses only the module's public API, so tuned values are the production values. The renderer is the module's own ([ADR](adr/2026-11-24-kettle-own-splat-renderer.md)); its CSP needs are listed in the [module README](../kettle/README.md#content-security-policy), and a page that shows the Kettle allows only those.
- **Style direction** ([#146](https://github.com/rudeayelo/aimharder-mcp/issues/146)): strongly marked cartoon, in the manner of *The Amazing World of Gumball*, as expressive as a kettlebell with no mouth and no limbs allows. Character motion is stop-motion at 12 fps (on twos), and so is direct manipulation by default. The body carries strong anticipation, squash and stretch, overshoot and snappy holds; the eyes carry emotion through shape, size, lids, asymmetry and gaze. Every clip starts and ends on the same neutral pose; the [motion rules](#kettle-motion-spec) apply.
- **Interaction per surface:** landing hero and landing footer — the eyes, and a little of the head, follow the cursor, and clicking or tapping the Kettle plays an emote; the hero also turns when dragged (*provisional*, see the [surface defaults](#kettle-motion-spec)). Portal — no interaction: the Kettle appears only in the D15 celebration and plays `tilted-spin` once. Touch — no cursor following, a tap plays an emote. Reduced motion — gaze following stays at a small amplitude and hops, spins and large deformations become a still pose. No sound.
- **Animations:** decided in [#134](https://github.com/rudeayelo/aimharder-mcp/issues/134); their tuned values live in [`kettle/src/tuning.json`](../kettle/src/tuning.json). The portal uses only `tilted-spin`. `double-blink`, `curiosity`, `look-around` and `rock` stay in the module without a portal use; the landing ([#139](https://github.com/rudeayelo/aimharder-mcp/issues/139)) decides whether it uses them. No code is removed.
- **Behavior rules:** honor reduced motion as above; show the static poster when WebGL is unavailable; render only while animating and pause while off-screen or hidden; hide decorative placements on small screens where they compete with content.

#### Kettle motion spec

Durations are in exposures at 12 fps (on twos), counting the neutral first and last exposures; every clip starts and ends on the same neutral pose. Triggers marked *provisional* come from the provisional surface defaults below.

| Clip | Trigger per surface | Duration | Motion | Reduced motion |
| --- | --- | --- | --- | --- |
| `double-blink` | Landing footer: once when it first comes into view (*provisional*). No portal use. | 12 (1.0 s) | Two quick blinks, shut for two exposures each, and a small pop-open; the body barely squashes. | Eyes only |
| `curiosity` | No portal use; the landing (#139) decides. | 33 (2.75 s) | Dip, pop into a head tilt with one eye squinting, hold; ease into a lean toward the camera, hold; ease back through a small counter-lean. | Eyes only, gaze within ±0.35 |
| `look-around` | No portal use; the landing (#139) decides. | 50 (4.2 s) | The eyes dart right, left, up and down, holding on each look; the body follows two exposures behind with turn, lean and stretch; a blink through the big turn; a slow settle back to centre. | Eyes only, gaze within ±0.35 |
| `rock` | No portal use; the landing (#139) decides. | 17 (1.4 s) | Rocks 20° to one side and back in decaying swings, the handle lagging slightly. | Still pose |
| `little-hop` | Landing hero and footer: every other click or tap, alternating with poke (*provisional*). | 16 (1.3 s) | Squash, launch in a tall stretch, hang at the apex with happy-arc eyes, land squashed, recover. | Still pose |
| `tilted-spin` | Portal: the D15 celebration, once, at 200 px. | 24 (2.0 s) | Wind-up counter-turn, a 360° spin in five exposures tilted up to 11° with a twist smear and stretch, overshoot, land, a brief happy-arc look, a slow settle. | Still pose (the poster) |
| `poke` | Landing hero and footer: every other click or tap, alternating with little hop (*provisional*). | 16 (1.3 s) | Knocked away from the poke with > < eyes, hops up surprised with big eyes, shakes it off. | Eyes only |
| `drag-release` | Landing hero only: releasing a fast drag (*provisional*). Scaled by the release speed. | 24 (2.0 s) | Dizzy wobble circles with spinning eyes and droopy lids, then a shake-off, while the turn springs back to the front. | Still pose; the turn returns without passing the front |
| Gaze following | Landing hero and footer: follows a mouse or pen, never touch, stepped at 12 fps (*provisional*). No portal use. | Continuous | The eyes, and a little of the head, turn toward the pointer and return to rest when it leaves. | Eyes only, gaze within ±0.35 |

Motion rules (from the maintainer's notes in #134):

1. **No echo or multiple-image frames**, in any clip. The cartoon effect comes from anticipation, squash and stretch, overshoot and holds. Where echoes carried speed (the hop launch, the spin), a stronger stretch and the twist smear carry it.
2. **No body snap into a new pose right before the return to neutral.** The return eases out of the last held pose. The rule covers body poses, as in curiosity's lean toward the camera; a one-exposure eye accent before the settle (a blink, an eye pop) is not a body snap.
3. **Eye shapes stay readable**, in every clip. Happy arcs and squints never distort the recess beyond a readable shape; the happy arc lifts the recess into an arch without folding it.

Landing surface defaults, **provisional** until the landing design (#139) confirms them, kept as configuration in the Kettle module (`SURFACES`, [module README](../kettle/README.md#using-the-module)) so they are cheap to change:

- A click or tap on the landing hero and the landing footer alternates poke and little hop.
- The landing footer plays one emote (double blink) when it first comes into view, then stays still; there is no idle scheduler.
- Dragging to turn is on in the landing hero only, never in the portal.
- Gaze following is stepped at 12 fps (dragging is stepped too; that one is decided).
- Under reduced motion, eye-only clips keep their eye motion; every other clip is a still pose.

### Logo

The product wordmark in Krona One, in two tones, bound to the brand name variable. It has no Kettle mark. The approved lockup and its Light and Dark variants are in the Figma Foundations and Components pages.

## Landing recommendations from the iteration-1 critique

The [landing critique](research/2026-11-10-landing-page-critique.md) scored the iteration-1 desktop landing 14/20 (no P0 or P1). Its findings are rules for the landing design (#139):

1. **Say what the product is in the hero.** The supporting line states the relationship directly: AimDeeper connects your AimHarder account to the AI chat you already use. The headline can stay a benefit; the sentence under it must not leave the visitor to infer the connection from the app strip or the setup steps.
2. **Keep demonstrations short and evidence the promise.** One question, one concrete answer, nothing unrelated. Every capability the copy names (book classes, see workouts, review records) is shown by at least one visible request and result, including an action, not only a lookup.
3. **Decoration must not carry information.** The question wall keeps its motion and character, but the emphasized question is readable and matches the active topic, and no capability is explained only in faded text. Prefer fewer, more readable rows to a wall taller than the hero.
4. **Measure contrast in both themes, especially small active states.** White labels sit on the darker action blue, never on the light brand blue. Informative inactive labels need the same 4.5:1 as other text.
5. **Instructions outrank illustrations.** Step names and descriptions in How you get started are stronger than their illustrations; miniature UI detail is simplified and bright panels do not become the loudest area in Dark.
6. **Keep what works:** the Kettle, the logo, the blue gradients, the shared content grid and the section order, and invitation-only wording only in the FAQ.

## Screen inventory

Each area maps to its Figma page and the ticket that implements it. Frame links per state are in each ticket.

| Area | Figma page | Ticket |
| --- | --- | --- |
| Tokens, components, page shell and footer, Language and Theme, FAQ page, Something went wrong | Foundations, Components; Portal · Round 3 · Settings (FAQ page); Portal · Round 10 (Something went wrong) | [#170](https://github.com/rudeayelo/aimharder-mcp/issues/170) |
| Sign in with AimHarder and its results, invitation, saved password rejected, Account, first setup's gym step, Participants, and the invitation email | Portal · Round 11 | [#203](https://github.com/rudeayelo/aimharder-mcp/issues/203) |
| Session expired (E15) | Portal · Round 6 (mobile), Portal · Round 7 · Desktop | [#107](https://github.com/rudeayelo/aimharder-mcp/issues/107) |
| AI apps: choose (D5), Hermes guide (D6), consent and its failures (D10–D12), list (E13), revoke (F1) | Portal · Round 6 and 7 (D, E); Portal · Round 10 (AI apps) | [#109](https://github.com/rudeayelo/aimharder-mcp/issues/109) |
| ChatGPT guide (D6) | Portal · Round 6 and 7 (D) | [#110](https://github.com/rudeayelo/aimharder-mcp/issues/110) |
| Account deletion (F8–F10) | Portal · Round 10 (Lifecycle and errors) | [#172](https://github.com/rudeayelo/aimharder-mcp/issues/172) |
| Administration: way in, index, invitations, participants, permissions, no access | Administration · Round 8 | [#114](https://github.com/rudeayelo/aimharder-mcp/issues/114) |
| Settings index, desktop tabs, celebration (D15) | Portal · Round 6 and 7 (D); Portal · Round 3 · Settings | [#112](https://github.com/rudeayelo/aimharder-mcp/issues/112) |
| Privacy | [Privacy · Round 12](https://www.figma.com/design/YOZrPVcK7nyz7F6pgWJmal/AIHarder?node-id=400-5) | AIMH-26 |
| Landing | Not designed yet | [#139](https://github.com/rudeayelo/aimharder-mcp/issues/139), then [#106](https://github.com/rudeayelo/aimharder-mcp/issues/106) |

Work without screens of its own: the Madrid policy ([#108](https://github.com/rudeayelo/aimharder-mcp/issues/108)), service-authored MCP wording ([#115](https://github.com/rudeayelo/aimharder-mcp/issues/115)), support activation ([#116](https://github.com/rudeayelo/aimharder-mcp/issues/116)) and integrated acceptance ([#117](https://github.com/rudeayelo/aimharder-mcp/issues/117)). Other clients ([#111](https://github.com/rudeayelo/aimharder-mcp/issues/111)) connect with the generic guide if they can register themselves ([#151](https://github.com/rudeayelo/aimharder-mcp/issues/151)).

## Implementation baseline

The approved portal design is implemented and [deployed](hosted-test-environment.md):

- The portal ([portal.ts](../hosted/src/portal.ts)) renders single-column server HTML; signed in, `/` is the Settings index, or it leads to [first setup](../hosted/src/first-setup.ts) until the person has authorized an AI app. [connections.ts](../hosted/src/connections.ts) supplies the app setup page, consent and per-app revocation; [aimharder-sign-in.ts](../hosted/src/aimharder-sign-in.ts) signs people in and [account.ts](../hosted/src/account.ts) supplies Account and the gym settings; [mail.ts](../hosted/src/mail.ts) sends the invitation email that [email.ts](../hosted/src/email.ts) renders as HTML and plain text, in English or Spanish.
- Connecting an app needs no operator step: an app that supports Dynamic Client Registration with public PKCE registers itself on its first connection ([decision](adr/2026-12-28-ai-apps-register-themselves.md), [#151](https://github.com/rudeayelo/aimharder-mcp/issues/151)); ChatGPT and Hermes use the shared client each environment registers once ([decision](adr/2026-12-25-one-shared-client-per-ai-app.md), [#185](https://github.com/rudeayelo/aimharder-mcp/issues/185)), whose client ID their guides show.
- There is no first-successful-query indicator, and none is planned.
- The hosted service reads its name, domain, support address and portal colors from [brand.ts](../hosted/src/brand.ts) ([#141](https://github.com/rudeayelo/aimharder-mcp/issues/141)); `hosted/tests/brand.test.ts` fails if a page, email, consent screen or the MCP server description shows a retired name or if hosted source hard-codes a brand value. Live hostnames and the mail sender are deployment configuration; since the [host switch](hosted-test-environment.md#host-switch-to-aimdeepercom-2026-12-27) of 2026-12-27 they are `https://aimdeeper.com` and `noreply@aimdeeper.com`. The portal footer and the emails show the support address; it receives no mail until [#116](https://github.com/rudeayelo/aimharder-mcp/issues/116), which must be active before anybody is invited.
- The portal loads the Kettle module in one place: the celebration over Settings after the first authorized AI app, through [celebration.js](../hosted/browser/celebration.js).
- Hosted chat errors name the portal page that fixes them, from [chat-texts.ts](../hosted/src/chat-texts.ts) ([#115](https://github.com/rudeayelo/aimharder-mcp/issues/115)). A rejected password leads to `/sign-in` and the default gym to `/account`; if a page changes its address, that module changes with it.

## Vocabulary and existing decisions

Use the terms in [CONTEXT.md](../CONTEXT.md), especially portal account, AimHarder password and MCP client connection; visible labels may be simpler («AI apps»), but the lifecycles stay distinct. The design must not imply behavior these decisions do not establish:

- [Invited hosted pilot](adr/2026-10-15-invited-hosted-mcp-pilot.md): audience, feature scope and role availability.
- [Hosted identity and credential custody](adr/2026-10-15-hosted-identity-and-credential-custody.md): credential custody, administration limits.
- [Sign in with the AimHarder account](adr/2026-12-28-sign-in-with-the-aimharder-account.md): who gets in, what is saved and what each failure says.
- [Invitations](adr/2026-10-18-invited-password-admission.md) and [the way back to Sign in](adr/2026-12-25-access-failure-states-and-sign-in-return.md), in the parts that stay in force.
- [Hosted MCP client authorization](adr/2026-10-18-hosted-mcp-client-authorization.md), [self-service onboarding](adr/2026-10-28-self-service-invited-onboarding.md) and [one shared client per AI app](adr/2026-12-25-one-shared-client-per-ai-app.md) and [AI apps register themselves](adr/2026-12-28-ai-apps-register-themselves.md): OAuth/PKCE, consent, registration.
- [Participant suspension](adr/2026-10-19-hosted-participant-suspension.md) and [independent deletion and controlled restoration](adr/2026-10-19-independent-deletion-and-controlled-restoration.md): administration and account lifecycle.
- [Confirmation preferences](adr/2026-10-30-account-write-confirmation-preference.md) and [confirmed hosted action coordination](adr/2026-10-19-confirmed-hosted-action-coordination.md): what confirmations exist.
- [Scoped hosted-pilot acceptance](adr/2026-10-28-scoped-hosted-pilot-acceptance.md): do not present the pilot as launched or fully accepted.

## Open questions

- The landing's Kettle surface defaults, including the footer's `double-blink` and whether the landing uses `curiosity`, `look-around` or `rock` ([#139](https://github.com/rudeayelo/aimharder-mcp/issues/139)).
- Final landing copy, including the hero headline and supporting line, and which apps the **Works with** row shows while the pilot offers ChatGPT and Hermes only ([#139](https://github.com/rudeayelo/aimharder-mcp/issues/139)).
- Before a commercial version, regenerating the Kettle body with an Apache-2.0 autoencoder; the free pilot can publish it as it is (see the [asset notes](../design/assets/kettle/README.md#licenses)).
- Support inbox activation, coordinated with the maintainer ([#116](https://github.com/rudeayelo/aimharder-mcp/issues/116)).
