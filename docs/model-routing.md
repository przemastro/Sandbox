# Model routing contract

## Implemented in PWA v159

The active provider is OpenAI. The supported models are gpt-4.1-mini and gpt-4.1. The browser remembers mode and manual selection on this device. Preview runs locally on sample text. Actual requests can include additional skill instructions, map data and QA context.

- Auto balances record count, input length, branches, maintenance tasks and complexity. A low cost tier keeps Auto on mini.
- Economy selects mini. Quality selects the full model. Manual pins the chosen model.
- Auto + fallback allows one mini to full upgrade for HTTP 502, 503 or 504 inside the original timeout. A low cost tier or disabled fallback prevents upgrades.
- The current payload supports text, structured JSON and function calls. Model capabilities are distinct from device permissions. Unsupported declared capabilities block execution.
- Run history records attempted models, HTTP status, decision reason and reported model when available.

The sections below describe the target architecture. Multi-provider discovery and hard spending limits are pending.

## Request modes

- `auto`: choose from the connected model catalog using skill and workflow requirements.
- `provider`: prefer the selected provider, then choose a compatible model from that provider.
- `pinned`: request the exact provider and model ID. If it is unavailable or incompatible, stop with an actionable error; do not silently substitute another model.

A run may override the saved default. The runtime records both the requested route and the model actually used.

## Skill and workflow metadata

Skills describe requirements and optional hints. They do not bind themselves to a model name. Adapter requirements stay separate from model capabilities.

```yaml
requirements:
  complexity: medium # low | medium | high
  model_capabilities:
    - vision
    - tool_use
  adapters:
    - browser-bridge
routing:
  preferred_provider: null
  preferred_model: null
  cost_tier: balanced # low | balanced | flexible
  fallback: allow-one-step-up
```

All fields under `routing` are hints subject to user policy. A workflow may combine several skills; the orchestrator must satisfy the combined required capabilities before ranking available models.

## Initial automatic policy

1. Read the user mode, selected workflow/skill metadata, and the model catalog supplied by the active runtime.
2. Remove models that are unavailable or lack a required model capability.
3. Rank remaining models by the requested cost tier and complexity hint: simple work favors lower latency and cost; high-complexity work favors stronger reasoning; image work requires vision; code-edit work must use an allowed coding runtime.
4. If the selected model fails, retry at most one step up only when fallback is allowed by the user policy and workflow. Never exceed a configured cost or time budget.
5. Record the route decision and reason for each selection or fallback.

The model catalog is runtime-provided, not a hardcoded list in the web app. The runtime reports provider, model ID, supported capabilities, availability, and any cost/latency metadata it can supply.

## Session record

Each session records:

- requested mode, provider preference, and pinned model ID, if any;
- skill/workflow requirements considered by the router;
- selected provider and model ID;
- a short routing reason;
- fallback history and final status.

The web UI currently saves the request and its routing preference as a draft. It does not claim that a model was selected or invoked until a runtime is connected.

## Credentials

The browser UI and skill repository do not store provider keys. A local macOS runtime may retrieve a named secret from Keychain and use it for the provider call. A remote runtime needs its own secret store; it cannot read the Mac's Keychain directly.
