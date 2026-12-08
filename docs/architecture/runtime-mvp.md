# QA Assistant runtime MVP

## Runtime boundary

```mermaid
flowchart TD
  UI["Web / PWA host"] --> CORE["Provider-neutral mission core"]
  CORE --> PLAN["Reviewable plan and approval gate"]
  SOURCES["External skills and QA knowledge repos"] --> REFS["Configured source refs"]
  REFS --> CORE
  GATE["Human decision"] --> CORE
  CORE -. "future adapter contract" .-> MODELS["OpenAI · Copilot · Claude · other models"]
  CORE -. "future adapter contract" .-> DEVICE["Browser · Android Bridge · iOS Bridge"]
  CORE -. "future persistence contract" .-> STORE["Run history and evidence store"]
```

The host remains the control surface. `orchestration-core.js` owns the provider-neutral mission shape, plan and scope approval transition. It records source repository URLs, refs and kinds on the mission so later resource loading can be reproducible. It does not execute skills or workflow files.

## Implemented in this MVP

- Creating a reviewable mission plan from the request and target.
- Recording configured source metadata and refs on the mission.
- Explicit approve/reject gate with an append-only decision event.
- A machine-readable lifecycle state separate from the display label.
- Honest plan states for missing target, unchecked sources, model runtime, execution and evidence persistence.
- Local browser storage of mission plans and decisions.

## Not connected yet

- Fetching and validating skill/workflow manifests and file contents from external repositories.
- Provider catalog, model selection, credentials and model invocation.
- Workflow execution coordinated across adapters.
- Durable server-side run/event/evidence storage and cross-device history.
- iOS Bridge integration.

Approval records permission to proceed with the reviewed scope. It does not start a run. Keep that distinction until a runtime, source loader, policy checks and durable run store are connected.

## Next vertical slices

1. Define and validate versioned skill/workflow manifests; fetch selected repositories and pin resolved commit SHAs (today only the configured ref is recorded).
2. Introduce a server-side run store and append-only event API. Migrate local draft history without discarding it.
3. Add model-provider and host-runtime adapter contracts; expose capabilities and route only after checking workflow requirements.
4. Execute one read-only Level 1 workflow through a selected bridge, with time, origin and action limits.
5. Add evidence capture, resumable run state and approval gates for scope/risk changes.
