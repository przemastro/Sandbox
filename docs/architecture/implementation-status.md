# Architecture implementation status

This status distinguishes the current prototype from the target architecture. The mission-planning and source-loading slices are implemented in the repository; the host does not yet execute loaded skills.

| Capability | Current repository | Target |
|---|---|---|
| Web/PWA control surface | Reviewable mission plans, browser-local history, and plan approval/rejection | Mission control, live run state, durable approval inbox |
| Android Bridge | Separate Android app source and UI connection | Versioned typed adapter protocol with permissions and audit |
| Desktop Browser Bridge | Chrome extension and bridge client | Independent adapter lifecycle and capability negotiation |
| Remote browser runner | Prototype with origin allowlist | Sandboxed, observable, policy-enforced execution |
| Mac host bridge | Not a complete standalone adapter | Independent local host adapter with scoped access |
| iOS Bridge | Not implemented | Independent iOS adapter with declared capabilities |
| Model routing | UI preference and routing policy document; no model is invoked | Runtime provider/host adapters, capability discovery, audited fallback |
| Skill/workflow source | Loads public GitHub catalog files and referenced resources; records commit and file SHAs in each mission | Private-source auth, schema validation, caching, policy checks, and run-level resource selection |
| Gate and loop engine | Provider-neutral mission state with approve/reject gate; approval does not start execution | Deterministic policy-driven state machine; model provides recommendations only |
| Run history/evidence | Browser-local mission, source content, and decision events | Durable append-only run store plus artifact storage |
| Learning | Architecture documented | Run suggestions separated from skills; reviewed skill updates by a separate agent |

The source loader currently supports public GitHub repositories with `catalog.yaml` and knowledge Markdown under `knowledge/`, `lessons/`, or `applications/`. It checks catalog IDs, versions, safe paths and referenced file existence, resolves the configured ref to a commit SHA, and enforces a 200 KB total source-snapshot limit per mission. It does not execute the loaded instructions or validate workflow YAML against the repository JSON schemas.

The presence of an interface, bridge client, or document does not mean the corresponding hosted runtime is complete. Future work should connect the full vertical slice: provider/runtime adapters, approved bounded actions, evidence capture, and durable reports.
