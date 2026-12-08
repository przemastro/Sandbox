# QA Assistant architecture

## Component boundaries

```mermaid
flowchart TB
  Human["Human reviewer"]
  Clients["Web / PWA and mobile UI"]
  API["Run-control API"]

  subgraph Host["QA Assistant host runtime"]
    Core["Orchestrator core"]
    ModelGateway["Model and host gateway"]
    SourceLoader["Skill, workflow, and knowledge loaders"]
    BridgeGateway["Bridge gateway"]
    RunStore["Run state and evidence store"]
  end

  Providers["OpenAI · Claude · Copilot · other runtimes"]
  Sources["External skills and workflow sources"]
  Knowledge["Application QA knowledge source"]
  Adapters["Independent Browser, Mac, Android, and iOS bridges"]
  Target["Application under test"]

  Human --> Clients --> API --> Core
  Core --> ModelGateway --> Providers
  Core --> SourceLoader --> Sources
  SourceLoader --> Knowledge
  Core --> BridgeGateway --> Adapters --> Target
  Core --> RunStore
  Core --> Human
```

Web/PWA and mobile layouts are independent user-facing clients outside the Orchestrator core. They call its run-control API and show plans, approvals, progress, and evidence. The mobile UI controls a mission; the Android Bridge installed on the phone is a separate device adapter. Model services and the target application are also outside the Orchestrator boundary. Provider/host adapters, bridge adapters, and source loaders are inside the host runtime boundary. Each connection is permission-scoped.

## Responsibilities

| Component | Owns | Must not own |
|---|---|---|
| Control UI | Mission setup, approvals, live status, review | Workflow decisions or provider secrets |
| Orchestrator core | Plan, gates, retries/loops, stop conditions, run state | Skill authoring or device-specific control code |
| Model/host gateway | Capability discovery, model routing, provider calls | Gate approval or test evidence policy |
| Skill/workflow loader | Fetch, validate, pin, and cache external definitions | Editing source repositories during a run |
| Bridge gateway | Typed, audited actions to connected adapters | Test intent or autonomous planning |
| Run/evidence store | Session state, events, screenshots, logs, reports | Reusable skill definitions |
| Knowledge source | Application-specific facts and prior findings | Provider credentials or executable permissions |

## Models and hosts

The provider boundary supports multiple models through adapters. OpenAI and Anthropic APIs are provider adapters. Claude Code and GitHub Copilot may be host/runtime adapters where a supported integration exists. The Orchestrator talks to a stable capability contract; it must not assume every brand exposes the same API or feature set.

The selected route records provider/host, exact model ID when available, capabilities considered, route reason, fallback attempts, and final status. A pinned route fails visibly if unavailable; it never silently changes to another model.

## Independent bridges

Each bridge has its own connection lifecycle, identity, permissions, heartbeat, action allowlist, and audit log. The Android app on the phone and the Mac/desktop adapter are independent mechanisms. The Orchestrator addresses them through a typed bridge contract and can run without any one adapter connected. Browser, Android, Mac, and iOS adapters may have different capabilities; the planner must check capabilities before scheduling an action.

## Repository boundaries

The intended repositories are:

1. Orchestrator — host application, runtime, contracts, diagrams, and run control.
2. Skills — reusable skills and declarative workflows, versioned independently.
3. Application — the product under test and its app-specific materials.

Application-specific QA knowledge can be loaded as a separate source. It is not embedded into reusable skills. A future dedicated knowledge repository can be connected without changing the skill contract.
