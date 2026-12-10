# MCP validation automation research

Research date: 2026-10-28. Status: proposal, not an accepted validation-policy change or an implementation. Sources below were consulted live; no AimHarder requests, client sessions, installations or credential access were performed.

## Finding

Automated MCP validation is practical, but different checks establish different things. Protocol compatibility, correct tool results, agent tool selection and actual consumer authorization are separate evidence. The [MVP](../mvp.md#acceptance-criteria) already permits an MCP-compatible harness; it does not require a particular agent. The later hosted pilot still records actual ChatGPT/Hermes acceptance separately.

## Open-source options

| Option | Useful evidence | Limits for this repository |
| --- | --- | --- |
| [MCP Inspector CLI](https://github.com/modelcontextprotocol/inspector/blob/main/clients/cli/README.md) | Script discovery and explicit tool calls over stdio or HTTP. JSON results and process status can feed CI assertions. | A caller supplying exact tool names/arguments does not test whether an agent understands a user's request. For multi-step actions with transient references, prefer the existing SDK harness and one maintained connection. |
| [Official MCP conformance framework](https://github.com/modelcontextprotocol/conformance/blob/main/README.md) | CLI server/client scenarios, wire-schema checks, JSON reports and a reusable GitHub Action. | The documented server mode connects to a running HTTP URL. The suite targets protocol implementations and SDKs; assess each scenario before applying it to a tools-only product server. It does not establish AimHarder semantics. |
| [Promptfoo MCP provider](https://www.promptfoo.dev/docs/providers/mcp/) | Execute explicit JSON tool calls and assert their results. With supported chat-provider MCP integration, inspect executed calls in `metadata.toolCalls`, including inputs, outputs and errors. | Direct MCP mode and model-driven mode are different tests. The former supplies the tool call itself. Neither automatically reproduces Hermes or ChatGPT's consumer runtime. |
| [Hermes CLI](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/reference/cli-commands.md) | Run the actual Hermes agent without a human conversation: query file, one-shot execution, quiet mode and structured JSONL output. | Pin and verify installed CLI support; upstream `main` is not evidence of local availability. Preserve the intended MCP configuration. `--safe-mode` disables MCP and is unsuitable for this check. CLI evidence does not by itself establish messaging-gateway delivery. |

Inspector and conformance publish [open-source licenses](https://github.com/modelcontextprotocol/inspector/blob/main/LICENSE), [including an MIT-to-Apache transition](https://github.com/modelcontextprotocol/conformance/blob/main/LICENSE); Promptfoo's core has an [MIT license](https://github.com/promptfoo/promptfoo/blob/main/LICENSE). Model/provider execution can still incur charges.

Conformance needs an applicability review: its [SDK integration guide](https://github.com/modelcontextprotocol/conformance/blob/main/SDK_INTEGRATION.md) explicitly describes SDK integration, while the [example server](https://github.com/modelcontextprotocol/conformance/blob/main/examples/servers/typescript/everything-server.ts) exposes scenario-specific test tools. Do not add artificial production tools merely to satisfy those scenarios, or label unsupported product capabilities as implementation regressions.

## ChatGPT and API evidence

OpenAI's [ChatGPT connection guide](https://developers.openai.com/plugins/deploy/connect-chatgpt) recommends a fixed evaluation set and checking the selected tool, arguments, results, errors and confirmation behavior. It describes ChatGPT testing separately from API Playground experimentation. The [Responses API MCP guide](https://developers.openai.com/api/docs/guides/tools-connectors-mcp) documents inspectable MCP calls and an API approval flow. This supports automated API regression checks; it does not establish the actual ChatGPT product's OAuth, refresh or confirmation UI. Existing dated client evidence must retain its original scope; this proposal does not reopen accepted checks or claim every renewal journey remains pending.

## Recommended procedure

1. Retain deterministic tests through the existing public MCP/SDK interface, anonymous upstream fixtures and real hosted HTTP runtime. Use Inspector for independent discovery/read-only smoke checks when it adds transport evidence.
2. Add a small versioned conversational dataset, run through Promptfoo and the actual Hermes CLI. Start with read-only questions and synthetic data, with an explicit allowlist of exposed tools. Hermes supports [per-server tool inclusion and exclusion](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp/).
3. Assert tool calls and domain facts before grading prose. Useful cases include tomorrow's workout plus bookings, partial booking lookup failure, activity entries versus attendance, ambiguous exercise candidates, incomplete history, and rejection of writes without separate confirmation. Test write journeys only against synthetic upstreams unless separately authorized.
4. Use semantic rubrics for wording and uncertainty, plus deterministic assertions for dates, selected tools, arguments, coverage, number of executions and forbidden writes. Freeze the clock, gym zone and fixtures for regression runs. Repeat model tests enough to expose variability, with an explicit token/time budget.
5. Produce a sanitized report containing the commit/artifact, model and client versions, scenario IDs, pass/fail assertions and evidence classification. Keep routine deterministic checks on pull requests and bounded agent checks on relevant changes or release candidates.
6. Keep a short actual-consumer acceptance suite for initial OAuth consent, refresh/revocation, reconnect and product-specific confirmation UI. A cached credential or manually supplied bearer token cannot prove the consumer's OAuth journey. Successful automated model runs should reduce repeated manual work, without being relabeled as unobserved consumer acceptance.

This recommendation prioritizes a reusable dataset and real Hermes runner over a new testing framework for every layer. Promptfoo supplies model orchestration and comparisons; existing TypeScript harnesses remain suitable for precise stateful MCP contracts. Conformance is an additional targeted protocol check, not the first investment for conversational regressions.

## Documentation and evidence boundary

No behavior, API contract, accepted architecture, deployment or validation status changes here. Existing ADRs remain unchanged. Adopting this procedure would require updating the validation documentation and reviewing the affected validation decisions in the same delivery. This research is not a passing test report and does not close hosted-pilot acceptance.
