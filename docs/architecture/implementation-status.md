# Architecture implementation status

This status distinguishes the current prototype from the target architecture.

| Capability | Current repository | Target |
|---|---|---|
| Web/PWA control surface | Present; mission drafts and history UI | Mission control, live run state, approval inbox |
| Android Bridge | Separate Android app source and UI connection | Versioned typed adapter protocol with permissions and audit |
| Desktop Browser Bridge | Chrome extension and bridge client | Independent adapter lifecycle and capability negotiation |
| Remote browser runner | Prototype with origin allowlist | Sandboxed, observable, policy-enforced execution |
| Mac host bridge | Not a complete standalone adapter | Independent local host adapter with scoped access |
| iOS Bridge | Not implemented | Independent iOS adapter with declared capabilities |
| Model routing | UI preference and routing policy document | Runtime provider/host adapters, capability discovery, audited fallback |
| Skill/workflow source | UI can select external sources | Versioned loader, schema validation, caching, run pinning |
| Gate and loop engine | UI communicates target operating model | Deterministic policy-driven state machine; model provides recommendations only |
| Run history/evidence | Prototype/browser-local state | Durable append-only run store plus artifact storage |
| Learning | Architecture documented | Run suggestions separated from skills; reviewed skill updates by a separate agent |

The presence of an interface, bridge client, or document does not mean the corresponding hosted runtime is complete. Future work should implement one end-to-end vertical slice at a time: source loading, version-pinned plan, approval, bounded action, evidence, and durable report.
