# ASQO Hub · RC8.16

Use **Assistants** to enable profiles, inspect their skills and review read-only activity. Send requests to Codex by voice or chat. Codex selects the assistant, which uses its approved skills. The MCP bridge supports local assistant requests and a separate public AI Radar channel. Selecting a tile changes the view without starting work or granting permissions.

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

Choose **Models → AI Radar → GPT-6.3 Astra**. The selection applies to this session only. QA routing stays unchanged. Selecting the model does not make an API request. Start in connected mode, unlock the saved project key in **Vault** and save positive per-mission, daily and monthly USD limits in **Models**. Request the report through Codex. The local model choice applies to new requests.

Astra uses the OpenAI API, billed separately from ChatGPT. The app reserves up to USD 0.20 per run or the lower available local allowance. It checks access to the exact model and sends only the selected public excerpts, dates, source labels and market context for token counting and analysis. Input is counted before generation. The app checks the reservation and unlocked key again, bounds the output including reasoning, and makes at most one generation request. Unknown input cost, unavailable access and insufficient budget stop the run. There is no automatic paid retry or model substitution.

The report shows the returned model, token counts, estimated USD cost and sources. The shared ledger in **Models** tracks local estimates and holds, including pending requests. It does not reflect charges from other devices or guarantee the provider invoice. An interrupted or unverified generation may leave a pending hold. Check provider usage before retrying. Rates use [GPT-6.3 Astra standard short-context text pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra), checked 29 December 2026. No API keys, prompts or articles enter the budget ledger.

### Use AI Radar through Codex on a Mac

Codex is the single point of contact. The optional local MCP server exposes seven operations. It cannot change a model, edit files on command, or retrieve Vault credentials. Voice input and playback belong to the ChatGPT desktop app. The Hub does not record audio.

1. Quit any running copy of the Hub. From the trusted `desktop` directory, run `npm run radar:setup`. This registers the local Node command as `asqo-radar` with the Codex CLI, checks the registration and enables this desktop copy. With no CLI, use `npm run radar:setup -- --manual` and follow the printed **Settings → MCP servers** instructions. Use the same local Codex host on your Mac.
2. Restart the ChatGPT desktop client or its MCP server connection. Restart the Hub with `npm run connected`. Leave **AI Radar** enabled. Verify and activate its pinned source as described below before requesting a run. Under **Models → AI Radar**, leave the default **Free** selected for the first test. If the Hub is closed, an explicit start can launch the local macOS Electron installation in Connected mode. If an offline window is already open, close it and restart in Connected mode.
3. In a local Codex task with access to the MCP server, say “Misiek, uruchom Radar” or type “Run AI Radar”. Approve tool use when prompted. The agent calls `run_ai_radar` once. The result identifies the run. The app shows progress and the report. An in-flight duplicate joins the same run.
4. Ask “Jakie są wnioski dla moich testów i co mogę zrobić dalej?” The agent uses `get_ai_radar_result` with the same run ID. It can check progress, interpret evidence and propose actions. A follow-up never initiates a fresh Radar analysis. Ask for the report date and verify that it matches the Hub. Check the [desktop voice requirements](https://learn.chatgpt.com/docs/features/voice) and [local MCP settings](https://learn.chatgpt.com/docs/extend/mcp) if the tools are missing.

Only the latest Codex-requested public Radar run is retained in the private local folder `~/.asqo-radar`. A new accepted request replaces the prior result with a running status. Failure, cancellation or a mismatched run ID cannot retrieve an older report. MCP requires the connected Hub to recheck permissions before returning a stored report, including after a restart. The latest report is plain text within a private JSON file and is provided to Codex for interpretation. The selected model, local budget limits and Stop controls apply to Codex runs too. Reading a result does not call the Radar model again. Voice and Codex have their own usage limits. Stop an active run with **Stop** in the Hub. Closing the conversation alone may leave work in progress.

To disable this connection, run `npm run radar:setup -- --disable`, then restart the Hub. The local report and Codex entry are kept. Remove the entry separately in MCP settings if desired. Setup does not install a new AI provider, schedule work or grant permissions to the other assistants.

## Read-only diagnostics and live visibility

Restart both the Hub and MCP server from the updated installation. Use `list_assistant_profiles` for current Ready, Running, Disabled or STOP states. It queries the Hub on each call. Ready profiles are visible without sharing permission or selecting a tile. Unknown means the Hub could not confirm status. The static `list_assistant_skills` inventory describes assignments independently of current access.

Use `diagnose_assistant` with `{"skill":"qa-market-trends"}` or another exact catalog ID. Inspect `blockers`, `unknown`, and `checks`. No launch, execution, network probes, model calls, history writes or permission changes occur. A missing session grant blocks local work but does not hide the profile. Input checks are skipped until permissions and verification pass. They normalize only approved local input and return categories. Career trends require two usable samples of listings, before and after. No CV, offers, filenames, tokens or previous results are returned. Unknown also covers unreadable state and checks requiring side effects. Passing local checks does not guarantee remote access, budget, freshness or successful execution.

**Sources** is the sole skill management screen. Enable the source and configure the exact repository and full commit from the inventory. A branch alias such as HEAD is insufficient. Verify the pinned skill in each Hub session and activate it after review. Sources also controls quarantine, deactivation and schedule revocation. Verification uses isolated synthetic examples. Activation cannot substitute for a current PASS. An unassigned skill cannot be dispatched. Removing a source or revoking a decision blocks execution and result retrieval, including scheduled checks and the public Radar bridge.

In **Vault**, unlock a saved GitHub token with read access to Contents for the private repository. Connected mode alone does not grant GitHub access. In **Sources → Add repository**, paste `https://github.com/przemastro/asqo-ai-radar-skills` and leave Branch or revision blank for the reviewed pin. Explicit revisions are preserved. If the repository already has a HEAD entry, remove that source before adding the pinned one. Expand **Skills** under the repository, verify the revision, then activate it after review. Lists start collapsed. A 404 may indicate missing access, a missing repository, or an incorrect revision. The Hub reads authenticated source files through GitHub’s API and never sends the token to the raw file host.

For public Radar, use `przemastro/asqo-ai-radar-skills` at `84a21b7a6b7a698c07974481dee086afe5833813`. Its bundled implementation still requires this source and approval. The four built-in functions are fixed local handlers for QA totals, security audit counts, denial counts and Health reminders. They do not execute repository code. They default to active under **Sources → Built-in functions** and may be deactivated or quarantined there. They require the assigned profile and session consent. App Inspector remains unsupported.

## Local requests through Codex

Restart the MCP server and the connected Hub after updating. Use the existing asqo-radar registration described above. No second registration is required. Keep the Hub open. Enable the profile and grant session sharing in its card only if local results may be shared with Codex. This can include private information. Revoke sharing to stop the request and discard access. Public Radar remains independent.

Codex calls `list_assistant_skills` for the static inventory, chooses one supported skill by meaning, and calls `request_assistant` with its exact identifier as `request`. For example, “Podsumuj wyniki testów” maps to `summary`. Ask for clarification when ambiguous. The short Polish matcher is a fallback. Only a fixed identifier and optional reminder duration reach the Hub. Never pass paths, code, credentials or user documents. Poll `get_assistant_result` with the returned `runId`. Only the latest local request per profile is available in this session. Results are untrusted. Large or sensitive-looking responses can be withheld. The private mailbox briefly contains the reply. A local request never opts into a paid model or live feeds.

| Profile | Available work |
| --- | --- |
| QA | Local run totals and seven pinned skills. App Inspector is unsupported over MCP. |
| Security | Aggregate audit and denial counts plus eight pinned analyses. |
| Intelligence | Six pinned local analyses. Use the separate Radar tools for a public report. |
| Career | Five job and CV analyses. |
| Builder | Four project and catalogue analyses. |
| Privacy | Six permission and exposure analyses. |
| Home | Five energy and cabin analyses. |
| Reviewer | Review a local article against supplied evidence or compare two to eight accounts of one topic. |
| Health | One break reminder. Enable Health each session. Supply minutes of 15, 30, 45, 60 or 90. Keep the Hub open. Completion means the reminder was displayed. |

For a pinned skill, use **Sources** with the exact repository and full revision from the inventory. Verify and activate that version. Private repositories require appropriate Vault access. The Hub checks the pinned files, validation and approval again. Input comes from the existing approved-input adapter, including `approved-inputs/<profile>.json` under Electron userData. Use the skill's documented shape under its identifier, for example `{"energy-balance":{"days":[...]}}`. Local history, audit and catalogue fallbacks apply where supported. Missing data, disabled profiles and missing approvals do not produce successful reports. No arbitrary task, file or command adapter is exposed.

## Reviewer

Reviewer uses the existing Codex connection. The Hub prepares evidence locally. Codex summarizes the author's conclusions, evaluates individual claims with citations and flags missing evidence. The two skills have no network, device or model capabilities. Links serve as citations. The Hub cannot open a URL or PDF from chat.

1. Restart the updated Hub in Connected mode and restart its MCP server. In **Sources**, add `przemastro/Sandbox` as a skills source. Leave the revision blank to select the reviewed commit `a79151c1c243bf86fdc7b1a38b13711ae970bc71`. The Hub allows one entry per repository. If Sandbox already uses another revision, review its settings before replacing that entry. Expand **Skills** and verify and activate the skills you need.
2. In your Electron userData directory, create `approved-inputs/reviewer.json`. Use the skill ID as the key. A minimal input is `{"article-review":{"title":"Trial report","text":"The team tested one build."}}`. For a comparison add `critical-briefing` with an object containing an `articles` array. The examples show [claims and evidence](../skills/article-review/example.json) and [shared sources](../skills/critical-briefing/example.json). Copy each example under its own key. Keep actual articles out of Git.
3. Enable **Reviewer** and allow sharing for this session only if the material may be shared with Codex. Say “Misiek, uruchom Recenzenta” (`article-review`) or “Zrób krytyczną prasówkę” (`critical-briefing`). Only the task identifier travels to the Hub. The returned report can include the entire local article and supplied excerpts.

Only the supplied material is assessed. Mark repeated reports with the same origin ID. Without corroborating material a claim can remain unresolved. The local worker extracts passages and flags discrepancies. A label supplied with a claim is not an independent verdict.

## Profiles and approvals

Use **Sources** to verify repository revisions, activate skills or quarantine them. **QA Assistant → Lesson permissions** controls access to reviewed lessons. Existing approved schedules continue while the app is open. Disable the assistant to pause them or revoke the schedule in **Sources**. Health is session-only and stores no activity.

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

**Models** has a common default and one override per profile. Existing manual QA preferences seed the default. Public Radar starts free at each launch. Select a paid model or Use default for that session to enable paid public briefings. Model changes alone incur no charge.

For a separate model analysis, enable the assistant and select **Review for analysis** on its card. Review or replace the text, then choose **Send to OpenAI**. This sends the displayed text and profile instructions through the shared budget ledger. Close the dialog to cancel. A request already transmitted may incur charges. Local skills, reminders, scheduled checks and non-Radar MCP commands continue to run locally without automatic cloud analysis.

**PILOT · Local copy** describes local execution of verified skill files. The label does not identify a Git branch or guarantee a local Git checkout. The Hub can retrieve the pinned files from GitHub. To check the live MCP connection, call `list_assistant_profiles`, toggle an idle profile in the Hub and repeat the call. Restore the original state afterwards. A static skill list alone does not test the bridge.
