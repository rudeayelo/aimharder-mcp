# aimharder-mcp

Ask an AI app about your AimHarder classes, workouts, bookings, activity and personal RMs, and let it book or cancel a class and publish or delete your own activity. It works through the [Model Context Protocol](https://modelcontextprotocol.io/) (MCP). This is an independent project, neither affiliated with nor endorsed by AimHarder.

## Choose how to use it

There are two ways. Both use your own AimHarder account and offer the same [tools](#tools).

- **The local npm package, `aimharder-mcp`.** Your AI app starts it on your computer. Choose it if you are comfortable installing Node.js and editing your app's configuration, or if you do not want a service to store your password. [Set it up](#use-the-local-package).
- **AimDeeper, the hosted service.** It runs at `https://aimdeeper.com` and your AI app connects to it over the internet, with nothing to install. It is an invitation-only pilot, not a launched service, and has no open registration. Choose it if you have an invitation. [Set it up](#use-aimdeeper).

| | Local package | AimDeeper |
| --- | --- | --- |
| Connection | stdio, on your computer | Remote MCP over HTTPS, `https://aimdeeper.com/mcp` |
| What you need | Node.js 24 or newer and an app that starts local MCP servers | An invitation, and ChatGPT, Hermes or another app that [can register itself](#use-aimdeeper) |
| Who gets in | Whoever has the account details in its environment | Invited people, who sign in with their AimHarder account and authorize each AI app |
| Your AimHarder password | You keep it, in your environment or secrets manager; the server only uses it to sign in to AimHarder and keeps the session in memory | Stored encrypted by the service, which can decrypt it to use AimHarder for you; AI apps never receive it |
| Accounts | One for each running server | Each participant has their own, separate from the others |
| Gym time zone | Assumes `Europe/Madrid` for queries; bookings and activity changes need the zone [you configure](docs/configuration.md#discover-your-gym-and-check-its-time-zone) | `Europe/Madrid`, for queries and actions |
| [Confirmation preferences](docs/write-confirmations.md) | Environment variables | **Settings › Account** |
| Publishing and deleting activity | Available | The administrator allows each one by role; both start disabled for ordinary participants |
| Ending access | Remove the server from your app | Revoke an app in **Settings › AI apps**, or delete your AimDeeper account in **Settings › Account**; the administrator can suspend access |
| Updates | You choose the version | The operator updates the service |

The two are released separately: a new npm version does not change AimDeeper, and an AimDeeper update does not change the package you have installed.

## Use the local package

1. Install Node.js **24 or newer**.
2. Supply `AIMHARDER_USERNAME` and `AIMHARDER_PASSWORD` to the server process through your app or a secrets manager. Keep them out of shared configuration.
3. Add a local stdio server to your app. This generic JSON example assumes the app passes the required environment variables:

   ```json
   {
     "mcpServers": {
       "aimharder": {
         "command": "npx",
         "args": ["--yes", "aimharder-mcp@0.6.1"]
       }
     }
   }
   ```

4. Ask an AimHarder question, such as “What is tomorrow's WOD?” The first valid tool call signs in.

The [configuration guide](docs/configuration.md) covers the time zone, several gyms, a private credentials file and common errors.

### Desktop and CLI clients

Each guide has the app's configuration format and credential options:

- [ChatGPT desktop](docs/clients/chatgpt-desktop.md)
- [Codex](docs/clients/codex.md)
- [Claude Desktop](docs/clients/claude-desktop.md)
- [Hermes](docs/clients/hermes.md)
- [OpenClaw](docs/clients/openclaw.md)

Hermes and Codex CLI have called the account tool through the published package. The ChatGPT desktop STDIO form has been observed; package connections in ChatGPT desktop, Claude Desktop and OpenClaw have not been verified. Mobile apps are outside these guides.

### Update the package

If your app starts the package with `npx`, the number after `aimharder-mcp@` in its configuration is the version you use. If you [installed the package in a directory](docs/configuration.md#private-file-and-local-installation), read the version with `npm ls aimharder-mcp --prefix /absolute/path/to/installation`. Either way it stays the same until you change it. To update:

1. See the latest version with `npm view aimharder-mcp version`, and what changed in the [releases](https://github.com/rudeayelo/aimharder-mcp/releases).
2. Change the number in the configuration or, for a directory, install the new version in it.
3. Restart the app, or reload its MCP servers.

## Use AimDeeper

1. Open the link in your invitation email and sign in with the email and password of your AimHarder account. If you forgot the password, recover it at AimHarder.
2. If your account reaches several gyms, choose the default one.
3. Follow **Connect an app**, then sign in and allow the app. ChatGPT and Hermes each have a step-by-step guide there; use it. Another app needs only the address `https://aimdeeper.com/mcp`, added as an MCP server or custom connector, but it has to support OAuth with Dynamic Client Registration as a public client with PKCE. Never put your AimHarder password in the AI app or in a conversation.
4. Ask an AimHarder question.

The [participant guide](https://github.com/rudeayelo/aimharder-mcp/blob/main/docs/hosted-pilot-acceptance.md#participant-setup) has more detail, and [access and lifecycle controls](https://github.com/rudeayelo/aimharder-mcp/blob/main/docs/hosted-pilot-acceptance.md#access-and-lifecycle-controls) explains Settings, revoking an app and deleting your AimDeeper account.

ChatGPT on the web and Hermes have been used with AimDeeper. Claude Code, OpenClaw and Codex CLI, connected directly, have registered themselves with only the address, but against a local copy of the service with test data. Claude on the web, Muse, Raycast and mobile apps have not been verified. Connecting ChatGPT on the web to AimDeeper is not the same as adding the local package to ChatGPT desktop.

**Updates.** There is no version to choose or install. If your app still shows old tools after an update, refresh or reconnect the server in the app.

## Tools

Both ways offer these eighteen tools. Actions always start with a preview that changes nothing:

- Cancelling a booking and deleting an activity entry always need your separate confirmation of the exact preview. A cancellation that may lose a credit needs one more.
- Booking a class and publishing activity ask for that confirmation too, unless you [turn it off](docs/write-confirmations.md). Even then, only an explicit request for that exact action allows it.
- The server checks the account after each attempted action and never automatically retries one with an uncertain result.

| Tool | Example question |
| --- | --- |
| `get_account_context` | Which gyms can I query? |
| `get_class_sessions` | What classes are available this week? |
| `prepare_booking_creation` | Preview booking this exact class without reserving it. |
| `execute_booking_creation` | Book the exact class in the preview. |
| `prepare_booking_cancellation` | Preview cancelling one existing booking without changing it. |
| `execute_booking_cancellation` | Cancel the exact preview after explicit account-holder confirmation. |
| `execute_late_booking_cancellation` | After a warning, attempt late cancellation only with separate confirmation of possible credit loss. |
| `get_published_workouts` | What is tomorrow's WOD? |
| `get_exercise_1rm` | What is my latest 1RM for this source exercise ID? |
| `find_exercise_1rm` | Which exercise by this name has my latest 1RM? |
| `get_exercise_rm_progression` | How have my RMs for this source exercise progressed? |
| `get_upcoming_bookings` | When am I booked? |
| `get_booking_history` | Which past bookings are available? |
| `get_personal_activity` | What activity did I record this month? |
| `prepare_activity_publication` | Preview publishing results from this verified gym workout. |
| `execute_activity_publication` | Publish that exact preview and check the own read-back. |
| `prepare_activity_deletion` | Preview deleting this exact own activity entry. |
| `execute_activity_deletion` | Delete that exact entry after separate confirmation and report fresh account observations. |

An app can combine tools, for example to answer a question about workouts and bookings. The [tool reference](docs/tools.md) has every input, result and limit, including [how to publish results and loads](docs/tools.md#prepare_activity_publication), and the [glossary](CONTEXT.md) defines the terms.

## Data limits

- Live checks used one account at one location (9NBC). Other gyms may differ.
- An empty result from an incomplete view does not prove absence.
- An activity entry does not establish attendance or one distinct training session.
- RM queries show the latest dated record, which need not be the highest. Exercise search and history coverage are limited.
- Loads calculated from a `%RM` prescription are suggestions beside the original workout, not results.
- Activity audience, deletion permanence and RM effects remain unverified.

See [coverage and interpretation](docs/tools.md#coverage-and-interpretation) and the [validation evidence](https://github.com/rudeayelo/aimharder-mcp/blob/main/docs/validation.md).

## Roadmap

Planned capabilities, without committed dates or versions:

- Expand compatibility to more AimHarder gyms.
- Explore compatibility with mobile apps.

## Contributing

Report bugs or propose changes in [GitHub Issues](https://github.com/rudeayelo/aimharder-mcp/issues). Keep credentials and private activity out of reports.

The repository holds both ways of use. `src/` has the AimHarder API client, shared by both, and the local stdio server; `hosted/` has AimDeeper. Each registers its own tools, so a change to a shared feature has to be [considered in both](https://github.com/rudeayelo/aimharder-mcp/blob/main/docs/development.md#two-entry-points). Start with the [development guide](https://github.com/rudeayelo/aimharder-mcp/blob/main/docs/development.md) and, for the service, the [hosted guide](https://github.com/rudeayelo/aimharder-mcp/blob/main/hosted/README.md).

## License

[MIT](LICENSE).
