# QA Assistant Desktop 0.1 · macOS · Build 214

This offline prototype is for evaluation with synthetic data only. It is not approved for use with bank data. It requires no IntelliJ, npm, global Node.js installation or library downloads at launch. The package includes a ready-to-run Electron project directory and source code. It does not include Electron binaries, an application signature or a DMG.

## Check with IT

Confirm that your organization permits running a local project with `Electron.app`. You need an approved, maintained macOS runtime that supports `protocol.handle`. Use `darwin-arm64` for Apple Silicon, including M1, or `darwin-x64` for Intel.

An internal npm registry may contain the `electron` package without the corresponding binaries. IT can supply the runtime through an internal RAW repository. Verify the distribution version and SHA-256 checksum against your organization's catalog. Do not share tokens or the Nexus URL. If your organization requires a signed package, submit the source code through its build and signing process.

## Launch on an approved test workstation

Extract the ZIP archive. If `Electron.app` is in `/Applications`, open `Start.command`. For another approved location, run the following command from the project directory, replacing the example path with the actual location.

```bash
QA_ELECTRON_APP="/path/to/Electron.app" ./Start.command
```

The script verifies the file checksums and the runtime signature. The checksum included in the archive detects accidental corruption but cannot authenticate the author. Do not disable Gatekeeper. Contact IT if you lack permissions or macOS blocks the application.

## Acceptance test

1. Open **Connections → Sources → Review skills**. Expand the local `normalize-text` description. Review the manifest, code and synthetic test result. A new revision starts in quarantine.
2. In **Orchestrator → Workflow**, add **Load JSON** with the value `"  Test   QA  "` including the quotation marks, followed by **Human decision** and `normalize-text`. Verify that the app blocks execution before approval.
3. After **Review skills** reports **PASS**, select the skill and click **Approve selected**. After restarting the app, run **Review skills** again to refresh validation.
4. Run the workflow, step through it and approve the data at the gate. Expect `Test QA`. Check **History** and the audit log. Choose **Keep in quarantine** and confirm that execution is blocked again.
5. Use synthetic data only. History and approvals are stored in the local Electron profile, separate from the PWA.

## Technical scope

The `ui` directory contains PWA Build 214 modules adapted for desktop use. **Map** and **Chat** retain their interfaces. The offline profile in this build disables connections to devices, models, GitHub and GitLab. Do not enter secrets. Build 214 does not include Keychain, Nexus integration, a native process runner or the full layout from the mockups.

The sample runs in the existing iframe and Worker environment. The session policy restricts renderer traffic. It provides no system-wide isolation or protection against changes to local application files.

Developer tests require Node.js 24. Run `node --test test.mjs`. The synthetic test runs only the known, bundled example in Node.js. It does not verify Chromium behavior. Use `build.mjs` only to regenerate `ui` in the repository alongside `../dist` from Build 214. Repackage the app and update the checksums after every change.

## Electron documentation

- [Installation](https://www.electronjs.org/docs/latest/tutorial/installation)
- [Security](https://www.electronjs.org/docs/latest/tutorial/security)
