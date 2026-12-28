# ADR: AI apps register themselves

Status: proposed on 2026-12-28 for [#151](https://github.com/rudeayelo/aimharder-mcp/issues/151), under [#103](https://github.com/rudeayelo/aimharder-mcp/issues/103). The maintainer has not accepted it, and nothing here is implemented. Until then the [shared client per AI app](2026-12-25-one-shared-client-per-ai-app.md) stays in force.

If accepted, it replaces the closed registration policy (no dynamic registration, operator-reviewed callbacks only) in the [hosted MCP client authorization decision](2026-10-18-hosted-mcp-client-authorization.md) and in the shared client decision. Exact callbacks, PKCE, explicit consent on every authorization, and grants per person stay.

## Context

Today only ChatGPT and Hermes can connect, each with a client ID that the operator registered and the person copies. The goal is that a person pastes `https://aimdeeper.com/mcp` in any AI app, signs in and is connected.

MCP offers two ways for an app to introduce itself. With Dynamic Client Registration (DCR) the app sends its name and callbacks to us. With Client ID Metadata Documents (CIMD) the client ID is an address, and our server fetches the document there. The [MCP specification 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration) prefers CIMD and keeps DCR, deprecated, for compatibility.

In both, the name is only what the app says. What can be trusted is the callback: a code sent to `https://claude.ai/...` reaches only whoever controls claude.ai. An app on the person's own device returns to a loopback address or a private scheme, which proves nothing about which app it is.

## Proposed decision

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
- **Limits.** 30 registrations an hour for each IP address, counted in D1 like the sign-in attempts, because the library counts in the memory of one Worker instance. A request body is at most 16 KB. The scheduled maintenance deletes a self-registered client that nobody has authorized 7 days after its registration, and one whose last authorization was removed.
- **The two shared clients stay.** `aimdeeper-chatgpt` and `aimdeeper-hermes` keep their IDs and callbacks, and maintenance never deletes them. The guides stop asking for them only after each app is tested without one.
- **The previous MCP protocol version is served too.** The endpoint accepts 2025-11-25 in the SDK's stateless mode next to 2026-07-28. Authorization is the same for both.
- **Only tested apps are named in public.** The landing page lists the apps tested end to end against the hosted service.

## Alternatives rejected

- **CIMD only.** Raycast, OpenClaw and Muse document DCR, so they would still need a fixed ID.
- **A fixed ID for each new app.** It keeps the work with the operator and the copied ID with the person.
- **Only web apps from our list, plus apps on the device.** It removes the unknown-domain case and its phishing risk, but every new web app waits for us. This is the main alternative put to the maintainer.

## Consequences

- **Somebody can register an app to trick a participant.** They would send a link that opens our real consent page. The defence is the page: it names the real domain, warns, and nothing happens without Allow. A person who allows it anyway gives access to their data and actions until they revoke it in Settings.
- Each registration is an app of its own in Settings, so two installations are revoked separately. An app that registers again on every connection appears more than once.
- `/oauth2/authorize` reads every registered client today (`hosted/src/auth.ts`). It must read only the client that asks before registration opens.
- Names and callbacks written by strangers are stored in D1. They do not go to logs or telemetry.
- Many people behind one address, or a web app that registers from few servers, share the hourly limit. The answer is a 429 that says so.

## Evidence

A throwaway prototype on 2026-12-28 ran the real Worker locally with DCR open and a synthetic AimHarder. The production service was not touched.

- Hermes Agent and OpenClaw 2026.12.22 signed in without a client ID and listed the 18 tools. Claude Code 2.1.358 signed in and reported Connected. Codex 0.180.0 completed its sign-in; its tool calls were not checked.
- A synthetic 2025-11-25 client is refused with 400 by the endpoint as configured today. With the stateless mode it initializes, lists 18 tools and reads the account context. A [third-party report](https://mcptower.com/blog/how-muse-calls-mcp-servers) observed Muse using that version.
- Registration accepted a 3,000-character name and a burst of 12 requests, and issued a secret to a client that did not state its authentication method. It refused `javascript:` and non-loopback HTTP callbacks.
- **Known risk:** the library refuses `raycast://mcp-oauth-callback`, one of the callbacks in Raycast's published metadata. What Raycast sends when it registers was not observed.
- **Not tested:** ChatGPT without a client ID, Claude on the web, Muse and Raycast.
