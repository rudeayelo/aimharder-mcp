# ADR: lint the tool definitions in CI, as warnings

Status: accepted by the maintainer in [#160](https://github.com/rudeayelo/aimharder-mcp/issues/160); implemented in [#161](https://github.com/rudeayelo/aimharder-mcp/issues/161) on 2026-12-29.

## Context

Agents read the tool definitions in every session. A definition error can make an app refuse a tool, and an argument without a description can be misread. Describing all of them would make the list longer for everybody.

## Decision

- The `verify` job of CI runs `mcpspan-lint` against the built local server. The version is exact and comes from the lockfile.
- Errors fail the step. Warnings are listed and never fail it: there is no `--strict`. The output includes the token total.
- Only the arguments an agent can misread have a description: the action reference, the confirmation markers, the possible-duplicate marker, and the results, loads and difficulty variant of a publication. The rest keep their warnings on purpose.
- Descriptions live in the shared input schemas, so the hosted service has the same ones.
- A description never says more than the server does. `confirmed` states the condition for sending it, not that the server always requires it, because booking creation and publication confirmations [can be turned off](2026-10-30-account-write-confirmation-preference.md). The server accepts `acknowledgePossibleDuplicate` and ignores it, because no preview reports a possible duplicate, and its description says so.
- The safety meaning of a description wins over its length.

## Evidence

Checked locally on 2026-12-29 with `mcpspan-lint` 0.17.0:

| | Before | After |
| --- | --- | --- |
| Errors | 0 | 0 |
| Warnings, all `argument-description-missing` | 66 | 50 |
| Tokens of definitions in a session, as the linter estimates them | 4,849 | 5,212 |

The `tools/list` answers before and after differ only in 16 added descriptions. A tool renamed with spaces makes the same command exit 1 with `name-invalid`.

## Consequences

- The linter lists the tools and calls none, so the step needs no real credentials. In a network namespace without interfaces it gives the same result, and a hook on Node's sockets, DNS, UDP and `fetch` recorded no use in the linter or the server.
- The hosted server is not linted. It registers its own descriptions, so an error only there would not be caught by this step.
- Updating the linter is a reviewed change to the lockfile.
