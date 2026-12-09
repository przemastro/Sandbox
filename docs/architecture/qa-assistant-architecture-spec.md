---
document_type: architecture_context
system: QA Assistant
document_version: 1.0
language: en
intended_audience: human_engineers_and_ai_models
status: target_architecture_with_explicit_current_state
last_updated: 2026-12-09
repository: przemastro/Sandbox
---

# QA Assistant — Architecture Specification and Model Context

## 1. Purpose and interpretation

This document is a structured, prose-first description of the QA Assistant architecture. It is intended to give another AI model enough context to reason about the system, propose changes, review implementation, and preserve architectural boundaries.

This is an architecture description, not executable policy and not proof that every described capability is implemented. Use normative words as follows:

- **MUST**: required by the target architecture.
- **SHOULD**: preferred; deviations need a stated reason.
- **MAY**: optional or future capability.
- **CURRENT**: verified in the repository's current implementation status.
- **TARGET**: planned architecture or behavior not necessarily implemented.

When describing what works today, `docs/architecture/implementation-status.md` and the code are authoritative. For the target component boundaries, use `docs/architecture/overview.md`. For run and gate behavior, use `docs/architecture/run-lifecycle.md`. For provider selection, use `docs/model-routing.md`. If this summary conflicts with a more specific contract or an accepted ADR, the specific contract or ADR takes precedence.

## 2. Product intent

QA Assistant is a hostable QA sandbox and central testing agent. A user gives it an application, build, environment, platform, constraints, and testing goal. The Assistant loads externally maintained skills, workflows, and application-specific QA knowledge, then proposes a test plan. It coordinates execution, tracks evidence and outcomes, applies policy, and asks the human to approve or resolve important decisions.

The intended division of work is:

- The **QA Assistant** performs most of the test-lead work: discover context, propose scope, plan, coordinate, observe, summarize, and recommend next actions.
- The **human reviewer** owns consequential approvals, ambiguity resolution, scope changes, and acceptance of the final conclusion.
- **Models** provide reasoning and action proposals. They do not own system policy, gate state, run loops, or permissions.
- **Skills and workflows** contribute reusable testing knowledge and declarative procedure. They do not grant execution permissions.
- **Adapters and bridges** provide bounded access to models, hosts, browsers, and devices. They do not decide what should be tested.

The system is application-agnostic. A skill, workflow, or knowledge record may target one application, platform, build family, or environment, but the Orchestrator core is not hardcoded to one product.

## 3. System boundary

The Orchestrator is the control plane. User interfaces, model services, source repositories, host runtimes, target applications, and device bridges connect to it through explicit interfaces.

```mermaid
flowchart TD
  Human["Human reviewer"] --> UI["Web / PWA control UI"]
  UI --> API["Mission and run-control API"]
  API --> Core["QA Assistant Orchestrator"]
  Core --> Runtime["Workflow and policy runtime"]
  Core --> Sources["Skills, workflows, QA knowledge"]
  Core --> Models["Model and host adapters"]
  Core --> Bridges["Browser, Mac, Android, iOS bridges"]
  Bridges --> App["Application under test"]
  Core --> Store["Run ledger and evidence store"]
  Core --> Human
```

### Inside the host runtime boundary

- Orchestrator core and state machine.
- Mission/run-control API and policy enforcement.
- Workflow runner and retry/cleanup control.
- Model/host gateway and provider adapters.
- Skill, workflow, and QA knowledge loaders.
- Bridge gateway and typed bridge clients.
- Run ledger, event history, evidence indexing, and report assembly.

### Outside the Orchestrator core

- **Web/PWA and mobile UI:** user-facing clients. They create missions and display plans, approvals, progress, evidence, and reports. A mobile UI is not a device bridge.
- **Model providers and AI hosts:** OpenAI, Anthropic/Claude, GitHub Copilot, and other supported providers or runtimes. Their capabilities differ; the system MUST use adapters rather than assume brand-level equivalence.
- **External source repositories:** skills/workflows and reusable QA knowledge are versioned independently from the Orchestrator.
- **Target applications and environments:** web apps, Android apps, iOS apps, test systems, and test data.
- **Bridge processes:** independent Browser, Mac/desktop, Android, and future iOS adapters. A Bridge installed on a phone and a Bridge on a Mac are separate mechanisms with separate lifecycles and permissions.

## 4. Component responsibilities

| Component | Owns | Must not own |
|---|---|---|
| Control UI | Mission setup, plan review, approval input, progress and report display | Provider secrets, execution policy, workflow loops |
| Orchestrator core | Mission state, plan coordination, gates, loops, retry/stop decisions, human escalation | Skill authoring, raw device-specific behavior, provider credentials |
| Policy/runtime layer | Capability and permission checks, budgets, timeouts, action allowlists, cleanup guarantees | Test intent or QA conclusions without evidence |
| Model/host gateway | Provider catalog, capability discovery, routing, provider calls, route trace | Gate approvals, permission grants, final QA verdict |
| Source loader | Fetch, validate, pin, and cache external skill/workflow/knowledge resources | Editing external repositories during a run or executing loaded text as code |
| Workflow runner | Execute bounded declarative steps and conditions; apply retries and teardown | Changing the approved plan without a gate |
| Bridge gateway | Typed, audited calls to connected adapters; connection state and capabilities | Autonomous planning or test strategy |
| Bridge adapter | Device/browser/host-specific operations within its declared capability and permission set | Global run decisions or access beyond its allowlist |
| Run ledger | Durable mission/run state, append-only events, approval history, references to evidence | Reusable skill definitions or mutable learned instructions |
| Evidence/artifact store | Screenshots, logs, traces, recordings, and report attachments with retention/redaction | Provider secrets or unredacted data outside policy |
| QA knowledge source | Reviewed application/platform/version-specific findings and lessons | Executable permissions or full raw run history |
| Skill-maintenance agent | Propose reviewed changes to skills/workflows in their own repository | Mutating the active run or silently changing a skill in production |

## 5. Core concepts and logical data model

Names below describe the **target logical model**. They are not a claim that matching server-side schemas already exist.

- **Project:** stable identity and configuration for one application under test, including allowed targets, environments, source references, and retention policy.
- **Mission:** a user request plus target/build/environment, constraints, selected sources, proposed scope, and plan. A mission can exist before any device or model is connected.
- **Plan:** ordered, reviewable workflow steps with source versions, required model/adapter capabilities, action risk classes, exit criteria, estimated time/cost, and approval scope.
- **Run:** one execution attempt bound to an approved plan version, target build/environment, immutable source snapshots, model route, connected adapters, and run budgets.
- **Run event:** append-only record of a state transition, approval, action proposal, policy decision, adapter result, retry, evidence link, cleanup result, or finalization.
- **Gate decision:** reviewer identity, timestamp, decision, reason, and exact mission/plan version approved or rejected.
- **Source snapshot:** repository URL, ref, resolved commit SHA, relative resource path, file SHA, declared version, and content hash for every loaded resource.
- **Evidence reference:** artifact ID, evidence type, timestamp, source action/run step, redaction status, retention class, and storage reference.
- **Finding:** observation supported by one or more evidence references, with severity/confidence and a test outcome association.
- **Knowledge proposal:** de-identified, scoped lesson suggested from run evidence. It is not authoritative until reviewed and merged into the separate QA knowledge source.

Run history and reusable QA knowledge are different data sets. The run ledger stores what happened in a particular execution. A QA knowledge repository stores reviewed facts and lessons that may help future runs. The skills repository stores reusable procedures. Raw run history SHOULD NOT be copied into every skill.

## 6. Mission and run lifecycle

The Orchestrator owns the state machine. A model, skill, workflow, UI, or Bridge MUST NOT advance a mission/run state on its own.

Target lifecycle:

1. **Request:** create or select a Project; capture target app, build, environment, platform, user intent, constraints, and available adapters.
2. **Preflight:** verify the target and build, environment health, data readiness, source availability, adapter capabilities, credentials/access state, and budgets. A failed mandatory check blocks execution before actions begin.
3. **Context loading:** retrieve applicable skills, workflows, and QA knowledge. Validate manifests/schemas and scope; resolve mutable references to immutable commit and file hashes.
4. **Planning:** produce a plan with ordered steps, conditions, permissions needed, risk, evidence requirements, exit criteria, retries allowed, estimates, and required human gates.
5. **Plan gate:** pause for human approval of the exact target, scope, environment, permissions, and plan version. Rejection or edits return to planning. Approval means “permission to proceed with this scope”; it does not by itself mean execution has started.
6. **Execution:** for each bounded step, check capability and policy, record the proposal/decision, perform the action via an adapter, observe the result, attach evidence, and evaluate its exit condition.
7. **Loop decision:** the Orchestrator decides to continue, retry, replan, pause for a gate, or stop. Retry is allowed only within the configured limits and only where an action is idempotent or has a safe deduplication mechanism.
8. **Cleanup:** release device/host locks, close sessions, restore test configuration, and stop temporary services even after failure or cancellation.
9. **Reporting:** produce a report containing separate execution status and QA outcome, supporting evidence, findings, source/model/adapter versions, gate decisions, and cleanup status.
10. **Conclusion gate:** ask the reviewer to accept the conclusion, request follow-up, or reject it as unsupported. Follow-up creates a new plan/run or a linked continuation.
11. **Learning proposal:** optionally create a scoped knowledge/skill improvement proposal linked to the source run and evidence. It never rewrites sources used by an active run.

A run's technical status and its QA outcome are separate dimensions. Target QA outcomes are `PASS`, `FAIL`, `BLOCKED`, and `INCONCLUSIVE`. A technically completed run can still have a `FAIL`, `BLOCKED`, or `INCONCLUSIVE` test outcome.

## 7. Gates, loops, and human control

The Orchestrator MUST decide when a gate is required and whether the run continues. A model may recommend a decision, but the Orchestrator validates it against workflow rules, global policies, capabilities, budgets, and evidence.

At minimum, human review is required:

- before execution of a consequential plan;
- when requested scope or environment changes after approval;
- when an action exceeds its allowlist or risk threshold;
- when evidence is ambiguous or a workflow has no applicable branch;
- when a configured time, cost, retry, or action budget is reached;
- before any irreversible or externally visible write not already explicitly approved;
- when the final conclusion is ready for acceptance.

Every approval is an immutable event tied to the exact plan version and scope. Editing the plan invalidates approval for the changed scope. A UI approval control MUST NOT directly start device actions unless a separate run-start policy transition is recorded.

## 8. Skills, workflows, and QA knowledge

Skills and workflows are external, independently versioned inputs. A skill contains guidance/capability requirements; a workflow defines ordered steps, conditions, allowed retries, and exit criteria. Both are data to the host runtime. Loading them MUST NOT grant them filesystem, network, model, or device permissions.

The source loader SHOULD:

- load only configured repositories, paths, and formats;
- validate catalog identity, version, safe relative paths, schema, size, and resource relationships;
- resolve branch/tag references to immutable commits before planning;
- record commit SHA, file SHA, version, and content hash in the mission/run;
- treat loaded text as inert input and pass it only to explicitly authorized model/runtime components;
- enforce size, time, network, cache, and rate limits;
- fail visibly if the pinned source becomes unavailable or changes.

**CURRENT:** The browser prototype loads public GitHub skill catalogs/resources and scoped QA Markdown, records source SHAs in mission state, and keeps this source material inert. It does not execute skills/workflows. Private-repository auth, full workflow schema validation, and server-side cache are not connected.

Reusable Lessons Learned belong in a separate QA knowledge source, scoped by application, platform, build/version, environment, and freshness. A run can draft a proposal with evidence and context. A separate maintenance agent reviews/proposes skill/workflow edits in the skills repository; the change is merged only through the defined review policy. No active run is allowed to modify its own loaded source snapshot.

## 9. Models, providers, and host runtimes

The Orchestrator MUST use a provider-neutral model/host gateway. A model catalog is supplied by the active runtime and reports provider/host, exact model ID when available, capabilities, availability, and cost/latency information when available.

Target route modes:

- `auto`: choose a compatible connected model according to user policy, workflow requirements, complexity, cost tier, and availability.
- `provider`: prefer a selected provider, then choose a compatible model from it.
- `pinned`: require the exact provider/model ID; if unavailable or incompatible, stop with an actionable error. Never silently substitute.

Provider routing MUST check combined capability requirements for all skills/workflows in a step. Fallback is policy-controlled, budget-limited, and recorded. Initial policy may allow at most one compatible step up when configured; it MUST NOT exceed a user-set budget. Record requested route, actual route, reason, capabilities considered, fallback attempts, and outcome.

The architecture distinguishes:

- **Provider adapters:** calls to model APIs such as OpenAI or Anthropic APIs.
- **Host/runtime adapters:** supported coding-agent or application runtimes such as GitHub Copilot or Claude Code, where their actual capabilities and authorization are available.

These are not interchangeable. The UI MUST NOT claim that a model was selected/invoked until an adapter returns that result. The browser UI and skill repository MUST NOT store provider API keys. Local runtime secrets belong in a host secret store; remote runtime secrets belong in its own server-side secret store.

**CURRENT:** The UI can retain a model/provider preference and routing policy, but no provider catalog or model invocation is connected. Claude/Copilot/OpenAI support remains an adapter target, not a completed runtime feature.

## 10. Bridge and host contracts

A Bridge is a separate process/service that exposes a declared set of bounded capabilities. Bridges MUST have independent identity, connection lifecycle, heartbeat/health, permissions, action allowlist, timeouts, audit events, and safe-disconnect behavior.

- **Browser Bridge:** browser navigation, page state/DOM snapshots, permitted UI actions, and observations.
- **Android Bridge:** phone/emulator identity and state, UI actions, logs, and screenshots.
- **Mac host bridge:** local host processes/tools and environment access scoped to an approved project and run.
- **iOS Bridge:** future, independent adapter with its own capabilities and lifecycle.

The phone's Android Bridge and the Mac's Bridge are two independent mechanisms. The mobile UI can control a mission but is not itself the Android Bridge. A missing or disconnected Bridge yields `BLOCKED` or a safe pause; the Orchestrator MUST NOT pretend the action succeeded or silently route it through another device.

Before planning/execution, each Bridge advertises capabilities. The Orchestrator checks that required capabilities are present and that the action is allowed. All actions and observations are linked to a run ID and evidence record.

## 11. Persistence, evidence, and privacy

The target Run Ledger is durable and append-only. It MUST support mission/run history across sessions/devices, event-based reconstruction, gate audit, source/model/adapter provenance, pause/resume, and report references. Corrections are appended as new events; earlier decisions are not overwritten.

Binary artifacts SHOULD be stored in an artifact store and referenced by the run record rather than embedded in a large database row. Evidence classes, retention, access control, and export behavior MUST be explicit. Screenshots, logs, headers, and network traces may contain secrets or user data, so redact before persistence when policy requires it.

**CURRENT:** Mission plans, source snapshots, and decision events are stored in browser-local storage. This is not a durable server-side run/evidence store and does not provide reliable cross-device history.

## 12. Security and operational invariants

1. Skills, workflows, QA knowledge, model output, and app content are untrusted data unless separately validated. None of them grants permissions.
2. Every consequential action passes a runtime policy check immediately before execution.
3. The host/runtime, not a prompt, owns credentials and tool permissions.
4. External writes require a preview and an explicit approval event unless an approved policy already covers that exact action and scope.
5. Retries are bounded and do not duplicate non-idempotent side effects.
6. Budgets cover time, calls/tokens where available, retries, actions, network/data size, and evidence storage.
7. Cleanup is guaranteed in a finally/teardown path and is recorded even after failure.
8. A route, adapter, or source unavailable at runtime fails visibly; no hidden substitution or fabricated evidence.
9. Production access is denied by default unless a separately reviewed policy explicitly enables it.
10. The full run trace is sufficient to explain what the system read, proposed, approved, executed, observed, and reported.

## 13. Repository boundaries

The intended source repositories are independent:

1. **Orchestrator repository:** host app, runtime, API, contracts, diagrams, policies, and run-control code.
2. **Skills repository:** reusable skills/workflows and their schemas/tests; maintained separately from active test runs.
3. **Application repository:** application under test and application-specific code.
4. **QA knowledge repository/source:** reviewed, scoped facts and Lessons Learned used to improve future plans.

The Run Ledger is the record of executions. The QA knowledge source is the reusable, reviewed knowledge derived from selected evidence. These records MUST remain distinct so that updating a lesson does not alter historical runs.

## 14. Current implementation versus target

| Capability | Current state | Target state |
|---|---|---|
| Mission planning | Reviewable plan and explicit approve/reject transition | Plan version, approvals, and scope transitions persisted durably |
| Source loading | Public GitHub catalogs/resources; commits and file SHAs recorded in browser mission state | Private/offline-capable source adapters, schemas, cache, policy, run snapshots |
| Skill/workflow execution | Not implemented | Bounded workflow runner with gates, retry rules, timeouts, and cleanup |
| Models | Preference/routing documentation only; no model invocation | Provider/host adapters with catalog, auth, routing, budget, trace |
| Browser Bridge | Browser extension/client prototype | Typed, audited, policy-controlled runtime adapter |
| Android Bridge | Separate Android app/connection source | Independent, orchestrated adapter with capability and action contract |
| Mac host bridge | Not a complete standalone adapter | Independent scoped local host runtime |
| iOS Bridge | Not implemented | Independent optional adapter |
| Run history | Browser-local mission and decision state | Durable append-only run/event ledger plus artifact storage |
| Evidence/report | No complete evidence pipeline | Redacted, retained, linked evidence and reproducible reports |
| Learning | Architecture documented; no governed automatic feedback pipeline | Run-generated suggestions; separately reviewed updates to knowledge/skills |

The presence of a UI, contract, Bridge client, document, or source loader does not mean the corresponding runtime capability is complete. Always distinguish “designed”, “present as a prototype”, “integrated”, and “verified end-to-end”.

## 15. First complete vertical slice

The first complete run SHOULD use one application, one platform, one workflow, one model/host route, and one connected Bridge. It SHOULD prove the complete control and evidence path before adding more providers or devices:

1. Create a Project/Mission and identify the target build and environment.
2. Run preflight and list the capabilities/sources checked.
3. Load one pinned skill/workflow and applicable QA knowledge; show commit/file hashes.
4. Generate a reviewable plan and record the human's approval for that exact version.
5. Execute one bounded, reversible action through one selected Bridge.
6. Capture evidence and link it to the action and run event.
7. Evaluate the exit rule and report a QA outcome separate from technical run status.
8. Run teardown/cleanup and record its result.
9. Reopen the run from durable history and reconstruct the decisions and evidence.
10. Optionally propose a scoped Lesson Learned; do not mutate a skill during the run.

## 16. Guidance for AI models consuming this document

When asked to analyze or modify this system:

- First state whether a statement concerns **CURRENT** implementation or **TARGET** architecture.
- Do not claim that a described component exists just because it appears in the target design.
- Preserve the control-plane/data-plane boundary and the independent Bridge lifecycles.
- Keep model recommendation separate from Orchestrator policy decisions and human approvals.
- Keep run history, reusable QA knowledge, and skill/workflow definitions in their separate stores/repositories.
- Pin source/model/adapter versions and preserve provenance in every proposed execution path.
- Prefer the smallest vertical slice that produces an auditable end-to-end result.
- If a requested change weakens a gate, permission boundary, provenance record, budget, or cleanup guarantee, explain the impact and offer a safer alternative.
