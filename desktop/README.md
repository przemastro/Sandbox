# ASQO Hub · RC8.16

Use **Assistants** to enable profiles, inspect their skills and review read-only activity. Send requests to Codex by voice or chat. Codex selects the assistant, which uses its approved skills. The desktop MCP bridge currently exposes only AI Radar and its result. Selecting a tile changes the view without starting work or granting permissions.

## Set up the desktop app

Extract RC8.16 into a separate directory. Close RC8.9 before starting RC8.16. Both versions use the same Electron application name and may share local data. Back up your RC8.9 data before testing. Do not overwrite a directory that contains local changes.

Use Node.js 22 or later and an approved Electron runtime. Run these commands from the directory containing `package.json`.

1. If Electron is already in `node_modules`, skip installation. In a fresh directory, run `npm install`. The existing Electron dependency uses `latest`, so installation downloads it over the network.
2. Run `npm test`.
3. Run `npm run connected` for connected mode or `npm start` for local use.

## AI Radar pilot

Start the app with `npm run connected` and request AI Radar through Codex as described below. Free mode requires no API key. The assistant reads the public OpenAI News and arXiv cs.AI feeds, plus the NASDAQ Composite series from FRED. The host may reuse public responses for up to 30 minutes. It does not read local profile snapshots.

The report covers the last seven UTC calendar days, including today. It selects up to seven dated publications, giving priority to software testing, agents and coding. The keyword filter and short excerpts are for triage. The feeds can be incomplete. Index changes compare two available closes seven days apart and do not measure AI adoption. Failed sources are identified. If no current publications or comparable market data are available the run reports an error. **Stop** cancels the run. Only task metadata enters history. The latest result for each assistant is visible during this session.

### Optional GPT-6.3 Astra analysis

Choose **Models → AI Radar model → GPT-6.3 Astra**. The selection applies to this session only. QA routing stays unchanged. Selecting the model does not make an API request. Start in connected mode, unlock the saved project key in **Vault** and save positive per-mission, daily and monthly USD limits in **Models**. Request the report through Codex. The local model choice applies to new requests.

Astra uses the OpenAI API, billed separately from ChatGPT. The app reserves up to USD 0.20 per run or the lower available local allowance. It checks access to the exact model and sends only the selected public excerpts, dates, source labels and market context for token counting and analysis. Input is counted before generation. The app checks the reservation and unlocked key again, bounds the output including reasoning, and makes at most one generation request. Unknown input cost, unavailable access and insufficient budget stop the run. There is no automatic paid retry or model substitution.

The report shows the returned model, token counts, estimated USD cost and sources. The shared ledger in **Models** tracks local estimates and holds, including pending requests. It does not reflect charges from other devices or guarantee the provider invoice. An interrupted or unverified generation may leave a pending hold. Check provider usage before retrying. Rates use [GPT-6.3 Astra standard short-context text pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra), checked 29 December 2026. No API keys, prompts or articles enter the budget ledger.

### Use AI Radar through Codex on a Mac

Codex is the single point of contact. The optional local MCP server exposes only two operations. It cannot change a model, edit files on command, or retrieve Vault credentials. Voice input and playback belong to the ChatGPT desktop app. The Hub does not record audio.

1. Quit any running copy of the Hub. From the trusted `desktop` directory, run `npm run radar:setup`. This registers the local Node command as `asqo-radar` with the Codex CLI, checks the registration and enables this desktop copy. With no CLI, use `npm run radar:setup -- --manual` and follow the printed **Settings → MCP servers** instructions. Use the same local Codex host on your Mac.
2. Restart the ChatGPT desktop client or its MCP server connection. Restart the Hub with `npm run connected`. Leave **AI Radar** enabled. Under **Models → AI Radar model**, leave the default **Free** selected for the first test. If the Hub is closed, an explicit start can launch the local macOS Electron installation in Connected mode. If an offline window is already open, close it and restart in Connected mode.
3. In a local Codex task with access to the MCP server, say “Misiek, uruchom Radar” or type “Run AI Radar”. Approve tool use when prompted. The agent calls `run_ai_radar` once. The result identifies the run. The app shows progress and the report. An in-flight duplicate joins the same run.
4. Ask “Jakie są wnioski dla moich testów i co mogę zrobić dalej?” The agent uses `get_ai_radar_result` with the same run ID. It can check progress, interpret evidence and propose actions. A follow-up never initiates a fresh Radar analysis. Ask for the report date and verify that it matches the Hub. Check the [desktop voice requirements](https://learn.chatgpt.com/docs/features/voice) and [local MCP settings](https://learn.chatgpt.com/docs/extend/mcp) if the tools are missing.

Only the latest Codex-requested run is retained in the private local folder `~/.asqo-radar`. A new accepted request replaces the prior result with a running status. Failure, cancellation or a mismatched run ID cannot retrieve an older report. The result is readable after the Hub closes. The latest report is plain text within a private JSON file and is provided to Codex for interpretation. The selected model, local budget limits and Stop controls apply to Codex runs too. Reading a result does not call the Radar model again. Voice and Codex have their own usage limits. Stop an active run with **Stop** in the Hub. Closing the conversation alone may leave work in progress.

To disable this connection, run `npm run radar:setup -- --disable`, then restart the Hub. The local report and Codex entry are kept. Remove the entry separately in MCP settings if desired. Setup does not install a new AI provider, schedule work or grant permissions to the other assistants.

## Profiles and approvals

Use **Sources** to verify repository revisions, activate skills or quarantine them. **QA Assistant → Lesson permissions** controls access to reviewed lessons. Existing approved schedules continue while the app is open. Disable the assistant to pause them or revoke approval under **Automations**. Health is session-only and stores no activity.

**Stop** cancels the active job for one assistant. **Stop all** halts work across profiles. Completed operations and charges cannot be reversed.

## Prototype limits

Profiles are built into the app and share the UI process and application settings. Separating tasks in code provides no operating system isolation. Security monitoring reads categories and decisions from the local ASQO audit log. It does not scan your system.



## Desktop launch options

From the `desktop` directory, run `npm test`, then `npm start`. Use an approved Electron runtime. If you have `node_modules` from the previous release, the code requires no additional dependencies. On macOS, `Start.command` verifies checksums and launches the local `Electron.app` in offline mode. Test the release candidate on macOS and a dedicated test device with synthetic data.

| Command | Access and behavior |
| --- | --- |
| `npm start` | Opens the offline administration panel. |
| `npm run connected` | Allows GitHub reads, approved public feeds and configured OpenAI access. |
| `npm run publish-qa` | Also permits authorized QA writes to GitHub. |
| `npm run demo` or `npm run classic` | Opens the same administration panel. |

## Verify the setup

Run `node --test radar-voice-ui.test.mjs radar-bridge.test.mjs` to simulate Codex requests with local fixtures and no paid API calls.

### Sources and model limits

In connected mode, add a skill repository in **Sources**. Review the revision, source files and quarantine status. In **Vault**, unlock the local vault with your passphrase. In **Models**, save your spending limits. Suggested limits are USD 0.25 per mission, USD 1 per day and USD 5 per month. AI calls remain paused until you first save the limits.

The token counter covers reported calls in the current session. The budget is a local estimate. **Denied** counts retained `DENY` events.

### Android

1. Open **Adapters → Android**. Discovery runs automatically. Choose **Refresh** to scan again. Select an authorized phone or emulator and expand its row. ADB must be available through `PATH`, `ANDROID_HOME` or `~/Library/Android/sdk/platform-tools`. Unlock the device and authorize USB debugging.
2. Local diagnostics also work with `npm start`. UI Automator reads the current hierarchy and returns an element count.

Do not install the PWA. The vault supports a passphrase. The earlier desktop build did not include Keychain integration or biometrics. RC8.16 offers optional macOS Keychain unlock where available.

## Model selection

In connected mode, select an OpenAI model in **Models**. The header displays your selection. Review the spending limits before starting a mission. Offline mode supports local tasks without GitHub or model requests.
