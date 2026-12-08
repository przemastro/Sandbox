# Run lifecycle, gates, and learning

\`\`\`mermaid
flowchart TD
  Request["Create mission"]
  Load["Load app context, skills, workflows"]
  Plan["Build plan and check capabilities"]
  Gate1{"Human approves scope?"}
  Execute["Execute bounded step"]
  Evaluate{"Evidence meets exit rule?"}
  Gate2{"Risk, ambiguity, or budget gate?"}
  Continue["Continue, retry, or replan"]
  Report["Report evidence and recommendation"]
  Gate3{"Human accepts conclusion?"}
  Persist["Persist run bundle and knowledge suggestions"]

  Request --> Load --> Plan --> Gate1
  Gate1 -->|yes| Execute
  Gate1 -->|revise| Plan
  Execute --> Evaluate
  Evaluate -->|no, retry allowed| Continue --> Execute
  Evaluate -->|yes| Gate2
  Gate2 -->|approval needed| Plan
  Gate2 -->|within policy| Execute
  Evaluate -->|stop condition| Report
  Gate2 -->|stop| Report
  Report --> Gate3
  Gate3 -->|accept| Persist
  Gate3 -->|request follow-up| Plan
\`\`\`

The Orchestrator, not a skill or a model, owns gate and loop decisions. Workflow definitions supply step order, conditions, and exit criteria. The runtime applies global policy, permission limits, budgets, and stop conditions. A model may recommend a decision, but the Orchestrator validates it against those rules.

## Human checkpoints

- Before a run with consequential scope: approve the plan, target environment, and permissions.
- When a requested action exceeds its allowlist, a risk threshold, or a run budget: pause and ask.
- When evidence is ambiguous or a workflow has no applicable branch: ask or stop safely.
- At completion: review evidence, findings, and recommended next step.

An approval is an explicit event with reviewer, decision, timestamp, and the plan/version approved. Changing the approved scope returns the mission to the planning gate.

## Data written by a run

Each run bundle is keyed by application, environment, workflow version, and run ID. It contains the request, plan, exact source versions, provider route, adapter actions, timestamps, evidence links, findings, approvals, retries, and final report. Keep binary artifacts in artifact storage and index them from the run record.

The run history is append-only. A later correction is a new event linked to the earlier one; it does not erase the audit trail.

## Lessons learned and self-improvement

The Orchestrator can draft a structured knowledge suggestion from a run. It stores that suggestion with the application/run context and links its evidence. It does not silently rewrite skills or workflow files.

The skill-maintenance agent operates in the skills repository as a separate process. It may turn accepted, de-identified evidence into a proposed change and open a reviewable commit or pull request. A human or repository policy approves the change. Every run pins skill/workflow versions, so a later edit cannot change a run already in progress.
