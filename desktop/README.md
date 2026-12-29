# ASQO Hub · RC8.16

In **Assistants**, select a tile to view one profile at a time. The switch on the tile enables or disables the profile independently of your selection. Switching views keeps running tasks and the AI Radar form intact for the current session. When you reopen the app, it restores the last selected profile. Listing a skill does not grant permission to run it.

## Set up the desktop app

Extract RC8.16 into a separate directory. Close RC8.9 before starting RC8.16. Both versions use the same Electron application name and may share local data. Back up your RC8.9 data before testing. Do not overwrite a directory that contains local changes.

Use Node.js 22 or later and an approved Electron runtime. Run these commands from the directory containing `package.json`.

1. If Electron is already in `node_modules`, skip installation. In a fresh directory, run `npm install`. The existing Electron dependency uses `latest`, so installation downloads it over the network.
2. Run `npm test`.
3. Run `npm run connected` for connected mode or `npm start` for local use. With QA enabled, `npm run classic` opens the Missions view.

## AI Radar pilot

Start the app with `npm run connected`, open **Assistants → AI Radar** and click **Run AI Radar**. The default free mode requires no publication fields, account key, model or scheduled task. This action reads the public OpenAI News and arXiv cs.AI feeds, plus the NASDAQ Composite series from FRED. The host may reuse public responses for up to 30 minutes. It does not read local profile snapshots or the manual form.

The report covers the last seven UTC calendar days, including today. It selects up to seven dated publications, giving priority to software testing, agents and coding. The keyword filter and short excerpts are for triage. The feeds can be incomplete. Index changes compare two available closes seven days apart and do not measure AI adoption. Failed sources are identified. If no current publications or comparable market data are available the run reports an error. **Stop** cancels the run. Only task metadata enters history. Use **Download report (.txt)** if you want to keep a copy.

### Optional GPT-6.3 Astra analysis

Choose **Models → AI Radar model → GPT-6.3 Astra**. The selection applies to this session only. QA routing stays unchanged. Selecting the model does not make an API request. Start in connected mode, unlock the saved project key in **Vault** and save positive per-mission, daily and monthly USD limits in **Models**. Run **Assistants → AI Radar → Run AI Radar · Astra**. The public report, manual drafts and scheduled routines remain independent of paid inference.

Astra uses the OpenAI API, billed separately from ChatGPT. The app reserves up to USD 0.20 per run or the lower available local allowance. It checks access to the exact model and sends only the selected public excerpts, dates, source labels and market context for token counting and analysis. Input is counted before generation. The app checks the reservation and unlocked key again, bounds the output including reasoning, and makes at most one generation request. Unknown input cost, unavailable access and insufficient budget stop the run. There is no automatic paid retry or model substitution.

The report shows the returned model, token counts, estimated USD cost and sources. The shared ledger in **Models** tracks local estimates and holds, including pending requests. It does not reflect charges from other devices or guarantee the provider invoice. An interrupted or unverified generation may leave a pending hold. Check provider usage before retrying. Rates use [GPT-6.3 Astra standard short-context text pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra), checked 29 December 2026. No API keys, prompts or articles enter the budget ledger.

### Use AI Radar through Codex on a Mac

Codex is the single point of contact. The optional local MCP server exposes only two operations. It cannot change a model, edit files on command, read manual drafts or retrieve Vault credentials. Voice input and playback belong to the ChatGPT desktop app. The Hub does not record audio.

1. Quit any running copy of the Hub. From the trusted `desktop` directory, run `npm run radar:setup`. This registers the local Node command as `asqo-radar` with the Codex CLI, checks the registration and enables this desktop copy. With no CLI, use `npm run radar:setup -- --manual` and follow the printed **Settings → MCP servers** instructions. Use the same local Codex host on your Mac.
2. Restart the ChatGPT desktop client or its MCP server connection. Restart the Hub with `npm run connected`. Leave **AI Radar** enabled. Under **Models → AI Radar model**, leave the default **Free** selected for the first test. If the Hub is closed, an explicit start can launch the local macOS Electron installation in Connected mode. If an offline window is already open, close it and restart in Connected mode.
3. In a local Codex task with access to the MCP server, say “Misiek, uruchom Radar” or type “Run AI Radar”. Approve tool use when prompted. The agent calls `run_ai_radar` once. The result identifies the run. The app shows progress and the report. An in-flight duplicate joins the same run.
4. Ask “Jakie są wnioski dla moich testów i co mogę zrobić dalej?” The agent uses `get_ai_radar_result` with the same run ID. It can check progress, interpret evidence and propose actions. A follow-up never initiates a fresh Radar analysis. Ask for the report date and verify that it matches the Hub. Check the [desktop voice requirements](https://learn.chatgpt.com/docs/features/voice) and [local MCP settings](https://learn.chatgpt.com/docs/extend/mcp) if the tools are missing.

Only the latest Codex-requested run is retained in the private local folder `~/.asqo-radar`. A new accepted request replaces the prior result with a running status. Failure, cancellation or a mismatched run ID cannot retrieve an older report. The result is readable after the Hub closes. The latest report is plain text within a private JSON file and is provided to Codex for interpretation. The selected model, local budget limits and Stop controls apply to Codex runs too. Reading a result does not call the Radar model again. Voice and Codex have their own usage limits. Stop an active run with **Stop** in the Hub. Closing the conversation alone may leave work in progress.

To disable this connection, run `npm run radar:setup -- --disable`, then restart the Hub. The local report and Codex entry are kept. Remove the entry separately in MCP settings if desired. Setup does not install a new AI provider, schedule work or grant permissions to the other assistants.

### Manual draft

For a separate offline draft, open **Advanced · Use manual sources**, choose **Insert example** and click **Create draft**. You can enter up to 20 sources with unique HTTPS URLs, dates, source types and notes. Manual entries and the resulting draft stay on the device. AI Radar opens on the public report task each time you select the idle profile.

The bundled skill comes from `przemastro/asqo-ai-radar-skills` at revision `84a21b7a6b7a698c07974481dee086afe5833813`. The validator checks the contract and runs a synthetic test before passing your entries to the isolated runtime. The skill does not fetch web pages, call a model, verify source credibility automatically or write to Horizon 365. Updating the bundled copy requires a new review and release. Market Brief is a separate skill.

Skill instructions, examples and reports are in English. Source material you provide stays in its original language. New revisions of downloaded skills require verification and fresh approval.

## Profiles and approvals

The eight profiles list 44 skills. App Inspector opens the QA mapping workflow. AI Radar includes a local copy of the report generator. Health starts off and only offers a one-time break reminder while the app stays open. It does not collect health records or run scheduled analyses.

For a repository skill, choose **Download from GitHub** in connected mode or select the three matching local files together. Review the description and code. Check the revision, choose **Approve revision**, then **Insert example** and **Run skill**. You can revoke approval. Changing the code invalidates approval for the previous revision.

## Optional automation

Open **Automate analysis** within an eligible profile. Check the selected task and the source location. The desktop app reads local snapshots from `approved-inputs/<profile>.json` in the app data directory. Use **Show source location** to locate the directory. Provide only authorized, sanitized input. Keep private reports and credentials out of the repository.

When offered, fetching public data requires separate opt-in. The available feeds are Remotive, OpenAI news, arXiv and FRED. In connected mode, use **Prepare for approval** to check the pinned code. Inspect the revision and the sources before choosing **Approve**. Daily checks run only while the app is open. Missing data or failed checks trigger a retry after an hour. Disable the profile to pause checks or revoke the automation under **Automations**.

The Playwright review uses local examples and simulated outcomes. It requires no live application or device.

## Two-minute check

1. In **Security Assistant**, select **Monitor every 15 seconds** and click **Run task**. An empty log is a valid result.
2. Switch off **QA Assistant**. Security monitoring should continue, and **Missions** should be unavailable.
3. Stop monitoring. Enable **QA Assistant**, select **Summarize QA runs** and click **Run task**.
4. Select **Mission Chat** and click **Open mission**. You decide whether to run the mission in the QA view. Return to **Assistants**.
5. Check that the two profiles retain their settings after a restart. Except for Health, the manager stores the last 30 log entries for each profile. AI Radar and Health skip saving the last task selection. Open **History** for full QA mission results. The Health Assistant resets to off when the app restarts. It keeps no task history. Start monitoring again manually.

## Prototype limits

Profiles are built into the app and share the UI process and application settings. Separating tasks in code provides no operating system isolation. Security monitoring reads categories and decisions from the local ASQO audit log. It does not scan your system.

Disabling QA blocks new missions from the assistant panel and **Missions**. Adapter configuration and shared RC8.9 services remain available. **Stop** targets the selected task. **Stop all** stops all missions. Stopping cannot undo completed operations. Check the device state after cancellation.

The English edition passed its Node.js tests. Check the layout in Electron on macOS and verify device workflows on a dedicated test phone before relying on them.

## Desktop launch options

From the `desktop` directory, run `npm test`, then `npm start`. Use an approved Electron runtime. If you have `node_modules` from the previous release, the code requires no additional dependencies. On macOS, `Start.command` verifies checksums and launches the local `Electron.app` in offline mode. Test the release candidate on macOS and a dedicated test device with synthetic data.

| Command | Access and behavior |
| --- | --- |
| `npm start` | Opens the full offline interface with local workflows, a sample skill registry, history, analysis, audit, settings and the vault. Actions that require external services are unavailable. |
| `npm run connected` | Allows GitHub source reads, approved public feeds and OpenAI calls. The model may receive mission data and selected context. Usage is charged to your provider account. GitHub writes are disabled. |
| `npm run publish-qa` | Also allows writing QA artifacts to GitHub. Use only authorized repositories and a token with limited permissions. If archiving is configured, the app may save runs automatically. |
| `npm run demo` | Opens the earlier prototype with its own history. The app does not automatically copy PWA or demo data to the main view. |

## Verify the setup

### Local workflow

Open **Sources → Verify**. Review `normalize-text` and approve it only after **PASS**. In **Missions → Workflow builder**, add **Load JSON** with the value `"  Test   QA  "`, followed by **Human decision** and `normalize-text`. Approve the input at the gate and check that **History** shows `Test QA`.

### Sources and model limits

In connected mode, add a skill repository in **Sources**. Review the revision, source files and quarantine status. In **Vault**, unlock the local vault with your passphrase. In **Models**, save your spending limits. Suggested limits are USD 0.25 per mission, USD 1 per day and USD 5 per month. AI calls remain paused until you first save the limits.

The token counter covers reported calls in the current session. The budget is a local estimate. **Denied** counts retained `DENY` events.

### Android

1. Open **Adapters → Android**. Discovery runs automatically. Choose **Refresh** to scan again. Select an authorized phone or emulator and expand its row. ADB must be available through `PATH`, `ANDROID_HOME` or `~/Library/Android/sdk/platform-tools`. Unlock the device and authorize USB debugging.
2. Local diagnostics also work with `npm start`. UI Automator reads the current hierarchy and returns an element count. Selecting a package sets the session context. Click **Select**, then open **Missions → Map application**. **Start** launches the app locally and reads the first screen. In offline mode the mission stops before the first decision.
3. For exploration, run `npm run connected`, set the OpenAI key and save your limits. After you consent, the model receives the labels of available controls and the action history. In **Sources**, add `przemastro/asqo-action-skills`. Review `app-inspector` and approve it only after **PASS**.
4. With App Inspector verified and approved, the model can choose to tap, scroll, go back or finish. The limit is 20 moves. Label filtering cannot guarantee that data will remain unchanged. Use a test app and synthetic data. **Pause** suspends further moves. **Resume** checks the screen again.
5. After exploration, **Save map** stores labels and actions locally without screenshots. In **Saved maps**, open or delete a saved map, or export it as PDF or JSON. The in-memory map compares control structures, so similar screens may merge. Changing the target or closing the window clears the in-memory map.

### QA missions

**Mission Chat** and **Workflow builder** share the web implementation. Test approval gates, **Stop all**, **Resume** and history. Use **Maintain** and **History** to review results, snapshots, audit events, skill evaluations and **Lessons Learned**.

Do not install the PWA. The vault supports a passphrase. The earlier desktop build did not include Keychain integration or biometrics. RC8.16 offers optional macOS Keychain unlock where available.

## Model selection

In connected mode, select an OpenAI model in **Models**. The header displays your selection. Review the spending limits before starting a mission. Offline mode supports local tasks without GitHub or model requests.
