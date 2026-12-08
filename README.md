# QA Assistant / Orchestrator


The QA Assistant is a host sandbox for application testing. It plans and coordinates runs while keeping models, reusable skills, application knowledge, and device/browser bridges behind explicit boundaries.


## Repository map


- dist/ — current web/PWA interface and deployable assets.
- worker/ and scripts/ — host worker and build helper.
- runner/ — isolated remote-browser runner.
- browser-bridge/ — desktop Chrome extension adapter.
- android-bridge/ — independent Android phone adapter.
- docs/architecture/ — target boundaries, data ownership, and rollout status.
- docs/design/ — architecture and flow diagrams.
- docs/model-routing.md — model routing policy.


The Mac/desktop bridge, Android phone bridge, and future iOS bridge are independent adapters. A connected device does not become part of the Orchestrator core.


## Architecture


The Orchestrator owns planning, gate decisions, run state, routing, and audit history. It reads versioned skills and workflows from external sources; it does not edit them during a test. Test evidence and application-specific history belong to a run/knowledge store, not inside skill instructions. Improvement suggestions are handed to a separate skill-maintenance process for review.


Start with the architecture overview, run lifecycle, and implementation status in docs/architecture/.


## Design diagrams


- [Preferred architecture](./qa-assistant-architecture-with-ios-bridge.png)
- [Architecture completeness](./qa-assistant-architecture-completeness.png)
- [Missing foundations](./qa-assistant-missing-foundations.png)
- [First full-run plan](./qa-assistant-first-full-run-plan.png)


## Current implementation


This repository contains the project files as normal folders and files. The web/PWA prepares reviewable mission plans, records human approval/rejection decisions, and loads public GitHub skill catalogs and referenced skill, workflow, and knowledge files pinned to commit SHAs. Mission history and source snapshots are currently browser-local. The remote browser runner and bridge adapters are prototypes. Model-provider execution, skill execution, durable run storage, and full connector discovery remain target components, not production-ready.


## Running locally


The web assets are in dist/. The remote browser runner has its own instructions in runner/README.md. Android setup is documented in android-bridge/README.md.


Do not put provider credentials, application secrets, or production data in this repository. Store credentials in a host secret store and restrict test runs to explicitly approved applications and environments.

