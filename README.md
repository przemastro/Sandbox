# QA Assistant / Orchestrator

A host sandbox for application QA runs. The orchestrator loads external skills and workflows, plans diagnostic levels, routes work to available model providers and bridges, records evidence, and pauses for human approval at configured gates.

## Current snapshot

This repository contains the current application source as a portable archive: [qa-assistant-orchestrator-source.zip](./qa-assistant-orchestrator-source.zip). Extract it to work with the project files.

## Design diagrams

- [Architecture with Android and iOS bridges](./qa-assistant-architecture-with-ios-bridge.png)
- [Architecture completeness](./qa-assistant-architecture-completeness.png)
- [Missing foundations](./qa-assistant-missing-foundations.png)
- [Plan for the first full run](./qa-assistant-first-full-run-plan.png)

The full set of earlier block and flow diagrams is also included in the source archive under `docs/design/`.

## Status

This is an evolving product prototype. The interface and bridge integrations are present in the source; orchestration and model execution are not yet a production-ready end-to-end runtime.
