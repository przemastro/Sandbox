# QA Assistant runtime MVP

## Runtime boundary

```mermaid
flowchart TD
  UI["Web / PWA host"] --> CORE["Provider-neutral mission core"]
  CORE --> PLAN["Reviewable plan and approval gate"]
  SOURCES["External skills and QA knowledge repos"] --> REFS["Commit-pinned source snapshots"]
  REFS --> CORE
  GATE["Human decision"] --> CORE
  CORE -. "future adapter contract" .-> MODELS["OpenAI · Copilot · Claude · other models"]
  CORE -. "future adapter contract" .-> DEVICE["Browser · Android Bridge · iOS Bridge"]
  CORE -. "future persistence contract" .-> STORE["Run history and evidence store"]
```

The host remains the control surface. `orchestration-core.js` owns the provider-neutral mission shape, plan and scope approval transition. It records source repository URLs, refs and kinds on the mission so later resource loading can be reproducible. It does not execute skills or workflow files.

## Implemented in this MVP

- Creating a reviewable mission plan from the request and target.
- Loading `catalog.yaml`, its referenced skill/workflow files and selected QA knowledge Markdown from a public GitHub repository.
- Resolving the configured branch/tag to an immutable commit SHA; recording commit SHA, file SHAs, resource paths, and content with the mission.
- Explicit approve/reject gate with an append-only decision event.
- A machine-readable lifecycle state separate from the display label.
- Honest plan states for missing target, unchecked sources, model runtime, execution and evidence persistence.
- Local browser storage of mission plans and decisions.

## Not connected yet

- Provider catalog, model selection, credentials and model invocation.
- Workflow execution coordinated across adapters.
- Durable server-side run/event/evidence storage and cross-device history.
- iOS Bridge integration.

Approval records permission to proceed with the reviewed scope. It does not start a run. Keep that distinction until a runtime, source loader, policy checks and durable run store are connected.

## Next vertical slices

1. Introduce a server-side run store and append-only event API. Migrate local browser history without discarding it.
2. Add model-provider and host-runtime adapter contracts; expose capabilities and route only after checking workflow requirements.
3. Execute one read-only Level 1 workflow through a selected bridge, with time, origin and action limits.
4. Add evidence capture, resumable run state and approval gates for scope/risk changes.

## Source loading constraints

- The loader currently supports public GitHub repositories and expects `catalog.yaml` or `catalog.yml` for skill repositories. Private repository authentication is intentionally not present in the browser.
- A catalog entry must have a unique ID, version, safe relative path and an existing text file. Skill/workflow content is capped at 160 KB per file and 200 KB per mission snapshot.
- Knowledge files are read only from `knowledge/`, `lessons/`, or `applications/` Markdown folders.
- Source text is stored in the browser mission record as inert reference material. It is not executed, and the loader does not grant it adapter or filesystem permissions.
- GitHub API rate limits may block repeated uncached loads. A later host-side source service should provide credentials, caching, policy enforcement and audit logs.
