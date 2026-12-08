# Bridge adapter contract

Every browser, Mac, Android, or iOS bridge connects independently and reports:

- adapter ID, platform, version, connection ID, and heartbeat;
- supported actions and data types;
- active permission scope and target identity;
- action request ID, result, timestamp, and evidence references.

The Orchestrator sends typed actions through the bridge gateway. Adapters reject unsupported actions and actions outside their granted scope. Screenshots, accessibility data, DOM snapshots, and device logs are classified as evidence and linked to a run. A bridge executes a bounded action; it does not decide which test to run or whether a gate is approved.
