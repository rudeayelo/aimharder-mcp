# ADR: AI apps register themselves

Status: accepted on 2026-12-28 by the maintainer for [#151](https://github.com/rudeayelo/aimharder-mcp/issues/151), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103). Implemented in [#207](https://github.com/rudeayelo/aimharder-mcp/pull/207) and not deployed: until it is, the hosted service keeps the policy of the [shared client per AI app](2026-12-25-one-shared-client-per-ai-app.md). How it is built is under [Implementation](#implementation-2026-12-28).

It replaces the closed registration policy (no dynamic registration, operator-reviewed callbacks only) in the [hosted MCP client authorization decision](2026-10-18-hosted-mcp-client-authorization.md) and in the shared client decision. Exact callbacks, PKCE, explicit consent on every authorization, and grants per person stay.

## Context

Today only ChatGPT and Hermes can connect, each with a client ID that the operator registered and the person copies. The goal is that a person pastes `https://aimdeeper.com/mcp` in any AI app, signs in and is connected.

MCP offers two ways for an app to introduce itself. With Dynamic Client Registration (DCR) the app sends its name and callbacks to us. With Client ID Metadata Documents (CIMD) the client ID is an address, and our server fetches the document there. The [MCP specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration) prefers CIMD and keeps DCR, deprecated, for compatibility.

In both, the name is only what the app says. What can be trusted is the callback: a code sent to `https://claude.ai/...` reaches only whoever controls claude.ai. An app on the person's own device returns to a loopback address or a private scheme, which proves nothing about which app it is.

## Decision

- **Open DCR, without CIMD for now.** The documentation of the six target apps offers DCR or automatic registration, so one mechanism is enough. CIMD would make our server fetch addresses chosen by strangers, which on Workers needs a protected transport of our own. It is recorded as a later addition, for when an app needs it or DCR is withdrawn.
- **Self-registered apps are public clients.** PKCE is required, no client secret is ever issued, and they get only the scopes `mcp:access` and `offline_access`.
- **The callback decides what the consent page says.** There are three cases:

  | Callback | Title names | Notice |
  | --- | --- | --- |
  | Exact callback of a web app we know (ChatGPT, Claude, Muse) | Our name for the app | None |
  | Loopback or private scheme | The app's own name, in quotes | The app is on this device and we cannot check its name |
  | Any other HTTPS address | The domain | We do not know this app; it calls itself X, but the data goes to this domain |

  A name that claims to be a known app never changes the case. Names are plain text, at most 80 characters, without control or direction-changing characters.
- **Callbacks.** HTTPS, loopback HTTP or a private scheme; at most 10 for each registration. They are compared exactly, except the port of a loopback address ([RFC 8252, section 7.3](https://www.rfc-editor.org/rfc/rfc8252#section-7.3)).
- **Limits.** 30 registrations an hour for each IP address, counted in D1 like the sign-in attempts, because the library counts in the memory of one Worker instance. A request body is at most 16 KB. The scheduled maintenance deletes a self-registered client that nobody has authorized, 7 days or more after its registration. A client somebody authorized stays while any grant for it exists, revoked or not: an app keeps its client ID after a revocation and comes back with it, so deleting the client would leave the app at «This app can’t connect» while the revoke page says it can connect again. Deleting a portal account removes its grants, so its clients then fall under the same rule. (Corrected on 2026-12-28, before deployment: the first version also deleted a client whose last authorization was revoked.)
- **The two shared clients stay.** `aimdeeper-chatgpt` and `aimdeeper-hermes` keep their IDs and callbacks, and maintenance never deletes them. The guides stop asking for them only after each app is tested without one.
- **The previous MCP protocol version is served too.** The endpoint accepts 2025-11-25 in the SDK's stateless mode next to 2026-07-28. Authorization is the same for both.
- **Only tested apps are named in public.** The landing page lists the apps tested end to end against the hosted service.

## Alternatives rejected

- **CIMD only.** Raycast, OpenClaw and Muse document DCR, so they would still need a fixed ID.
- **A fixed ID for each new app.** It keeps the work with the operator and the copied ID with the person.
- **Only web apps from our list, plus apps on the device.** It removes the unknown-domain case and its phishing risk, but every new web app waits for us. The maintainer chose to let them connect with the warning.

## Consequences

- **Somebody can register an app to trick a participant.** They would send a link that opens our real consent page. The defence is the page: it names the real domain, warns, and nothing happens without Allow. A person who allows it anyway gives access to their data and actions until they revoke it in Settings.
- Each registration is an app of its own in Settings, so two installations are revoked separately. An app that registers again on every connection appears more than once.
- `/oauth2/authorize` reads every registered client today (`hosted/src/auth.ts`). It must read only the client that asks before registration opens.
- Names and callbacks written by strangers are stored in D1. They do not go to logs or telemetry.
- A client that anybody ever authorized stays in D1 for as long as one of its grants does, even if nobody uses it any more. That is one row per installation and person, and it is what lets a revoked app connect again with the ID it kept.
- An app can still arrive with an ID the maintenance deleted, when it registered and was not authorized within 7 days. It then reaches «This app can’t connect», which tells the person to remove the service from the app and add it again; the app then registers again.
- Many people behind one address, or a web app that registers from few servers, share the hourly limit. The answer is a 429 that says so.

## Evidence

A throwaway prototype on 2026-12-28 ran the real Worker locally with DCR open and a synthetic AimHarder. The production service was not touched.

- Hermes Agent and OpenClaw 2026.12.22 signed in without a client ID and listed the 18 tools. Claude Code 2.1.358 signed in and reported Connected. Codex 0.180.0 completed its sign-in; its tool calls were not checked.
- A synthetic 2025-11-25 client is refused with 400 by the endpoint as configured today. With the stateless mode it initializes, lists 18 tools and reads the account context. A [third-party report](https://mcptower.com/blog/how-muse-calls-mcp-servers) observed Muse using that version.
- Registration accepted a 3,000-character name and a burst of 12 requests, and issued a secret to a client that did not state its authentication method. It refused `javascript:` and non-loopback HTTP callbacks.
- **Known risk:** the library refuses `raycast://mcp-oauth-callback`, one of the callbacks in Raycast's published metadata. What Raycast sends when it registers was not observed.
- **Not tested:** ChatGPT without a client ID, Claude on the web, Muse and Raycast.

## Implementation (2026-12-28)

Decided while implementing, within this decision. The operator's rollout is in [hosted MCP authorization](../hosted-mcp-authorization.md#rollout-of-self-registered-apps).

- **How self-registered clients are told apart.** Every client an app registers gets an ID that starts with `app.` (`selfRegisteredPrefix` in `hosted/src/ai-app-clients.ts`). No other client can have one: the shared clients have fixed IDs, earlier operator registrations have their own IDs or the 32 letters Better Auth generated, and every endpoint that creates a client other than registration is closed. The prefix is written in the same row as the client, so it needs no table of its own. The maintenance deletes only clients with it; operator clients keep the consent page they always had.
- **Registration goes through one check.** `auth.register` reads at most 16 KB, counts the request, and hands Better Auth a new body: the callbacks (at most 10), the name (plain text, at most 80 characters), the grant and response types, the application type, `token_endpoint_auth_method: none`, and only the scopes `mcp:access` and `offline_access` among those asked for. Anything else (a secret method, a logout address, other scopes) is dropped, and the caller's cookies and headers never reach the provider, so a registration never belongs to a portal account. A request that reaches the provider's registration without that check is refused.
- **The hourly limit counts every registration request** that is not too large, valid or not, in one D1 statement keyed by a digest of the address (as the sign-in attempts are). Above 30 in the last hour the answer is a 429 with `Retry-After` and a text that says so.
- **Closed endpoints.** Better Auth's endpoints to create, read, change, rotate or delete clients and consents (`/oauth2/create-client`, `get-client`, `public-client`, `public-client-prelogin`, `get-clients`, `update-client`, `client/rotate-secret`, `client/rotate-keys`, `delete-client`, `get-consent`, `get-consents`, `update-consent`, `delete-consent` and `/admin/oauth2/*`) answer 404, with a session or without. Opening registration makes reachable `/oauth2/register` itself and, for a registered public client, the endpoints every client uses: authorize, token, revoke and end-session. Introspection still needs a client secret.
- **Consent reads the client and the callback of the request.** `/oauth2/authorize`, consent and continue read the revocation generation of that one client only; a code for any other client in the same request is refused. A client that the maintenance deleted while its page was open ends in D11 when Allow is pressed.
- **Settings names an app from the callback its grant returned to.** Migration `0011-self-registered-apps.sql` adds `portal_mcp_grant.callback`, written when the code is exchanged. Settings and the celebration name each app from its latest current grant, as its consent page did. Grants from before have no callback and are shown as before.
- **The maintenance** deletes, in one statement each run, every self-registered client registered 7 days ago or more that has no grant at all, revoked or not, and no consent from the last hour. The consent keeps a client whose code is not exchanged yet (codes last 10 minutes and are issued on Allow), and one whose code the exchange has consumed before writing its grant, so the maintenance never races a code exchange. Deleting it removes its consents and tokens with it. A revoked client stays, because the app keeps its client ID: it authorizes again with it, as `hosted/tests/self-registration.test.ts` checks through HTTP (authorize, revoke in Settings, the maintenance 8 days later, authorize again with the same ID, call a tool). «This app can’t connect» (D11) says to remove the service from the AI app and add it again, which makes the app register again. A consent page left open before Allow has no stored state, so the maintenance cannot see it: that request ends in D11, never in a grant.
- **The form-action of the consent page** names the callback of the request as narrowly as Chromium matches it, checked by pressing Allow in Chromium: the origin and path, without the query, for HTTPS and loopback HTTP; `http://*:port/path` for an IPv6 loopback, because CSP has no IPv6 host and Chromium drops such a source; and only `scheme:` for a private scheme, with or without a host, because Chromium reads no host in one (`raycast://oauth/callback` as a source blocked Allow). For a private scheme the form may therefore lead to any address of that scheme; the server still redirects only to the registered callback.
- **Raycast** publishes eight callbacks in its [client metadata](https://www.raycast.com/.well-known/oauth-client-metadata/raycast.json). A registration with all eight is refused (`invalid_redirect_uri`), because the library refuses `raycast://mcp-oauth-callback`, which has no path. Each of the other seven (six reverse-domain schemes such as `com.raycast:/oauth`, and `http://127.0.0.1/callback`) registers alone and reaches the device consent and a code. Whether Raycast sends the whole list when it registers was not observed; the library is not patched and the callback not rewritten.
- **Known web apps** are matched by their exact callback (`knownWebApps` in `hosted/src/ai-app-clients.ts`). Muse's callback comes from a third-party report and was not observed by us. Claude is shown with its press-kit mark; Muse has no mark until the right to show it is settled.
