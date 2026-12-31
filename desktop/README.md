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

The report covers the last seven UTC calendar days, including today. It selects up to seven dated publications, giving priority to software testing, agents and coding. The keyword filter and short excerpts are for triage. The feeds can be incomplete. Index changes compare two available closes seven days apart and do not measure AI adoption. Failed sources are identified. If no current publications or comparable market data are available the run reports an error. **Stop** cancels the run. Only task metadata enters history.

### Use AI Radar through Codex on a Mac

Codex is the single point of contact. The optional local MCP server exposes ten operations. It cannot change a model, edit files on command, or retrieve Vault credentials. Voice input and playback belong to the ChatGPT desktop app. The Hub does not record audio.

1. Quit any running copy of the Hub. From the trusted `desktop` directory, run `npm run radar:setup`. This registers the local Node command as `asqo-radar` with the Codex CLI, checks the registration and enables this desktop copy. With no CLI, use `npm run radar:setup -- --manual` and follow the printed **Settings → MCP servers** instructions. Use the same local Codex host on your Mac.
2. Restart the ChatGPT desktop client or its MCP server connection. Restart the Hub with `npm run connected`. Leave **AI Radar** enabled. Verify and activate its pinned source as described below before requesting a run. If the Hub is closed, an explicit start can launch the local macOS Electron installation in Connected mode. If an offline window is already open, close it and restart in Connected mode.
3. In a local Codex task with access to the MCP server, say “Misiek, uruchom Radar” or type “Run AI Radar”. Approve tool use when prompted. The agent calls `run_ai_radar` once. The result identifies the run. The app shows status. Codex receives the report. An in-flight duplicate joins the same run.
4. Ask “Jakie są wnioski dla moich testów i co mogę zrobić dalej?” The agent uses `get_ai_radar_result` with the same run ID. It can check progress, interpret evidence and propose actions. A follow-up never initiates a fresh Radar analysis. Ask for the report date and verify that it matches the Hub. Check the [desktop voice requirements](https://learn.chatgpt.com/docs/features/voice) and [local MCP settings](https://learn.chatgpt.com/docs/extend/mcp) if the tools are missing.

Only the latest Codex-requested public Radar run is retained in the private local folder `~/.asqo-radar`. A new accepted request replaces the prior result with a running status. Failure, cancellation or a mismatched run ID cannot retrieve an older report. MCP requires the connected Hub to recheck permissions before returning a stored report, including after a restart. The latest report is plain text within a private JSON file and is provided to Codex for interpretation. Stop an active run with **Stop** in the Hub.

To disable this connection, run `npm run radar:setup -- --disable`, then restart the Hub. The local report and Codex entry are kept. Remove the entry separately in MCP settings if desired. Setup does not install a new AI provider, schedule work or grant permissions to the other assistants.

## Read-only diagnostics and live visibility

Restart both the Hub and MCP server from the updated installation. Use `list_assistant_profiles` for current Ready, Running, Disabled or STOP states. It queries the Hub on each call. Ready profiles are visible without sharing permission or selecting a tile. Unknown means the Hub could not confirm status. The static `list_assistant_skills` inventory describes assignments independently of current access.

Use `diagnose_assistant` with `{"skill":"qa-market-trends"}` or another exact catalog ID. Inspect `blockers`, `unknown`, and `checks`. No launch, execution, network probes, model calls, history writes or permission changes occur. Input checks are skipped until permissions and verification pass. They normalize only approved local input and return categories. Career trends require two usable samples of listings, before and after. No CV, offers, filenames, tokens or previous results are returned. Unknown also covers unreadable state and checks requiring side effects. Passing local checks does not guarantee remote access, budget, freshness or successful execution.

**Sources** is the sole skill management screen. Add a repository or choose **Update** on its existing row. A branch is resolved once to an immutable commit before review. Only releases matching the reviewed inventory can run. Updating preserves the source switch, and a different revision needs its own verification and approval. Verify the pinned skill in each Hub session and activate it after review. Sources also controls quarantine and deactivation. Verification uses isolated synthetic examples. Activation cannot substitute for a current PASS. An unassigned skill cannot be dispatched. Removing a source or revoking a decision blocks execution and result retrieval, including the public Radar bridge.

In **Vault**, unlock a saved GitHub token with read access to Contents for the private repository. Connected mode alone does not grant GitHub access. In **Sources → Add repository**, paste `https://github.com/przemastro/asqo-ai-radar-skills` and leave Branch or revision blank for the reviewed pin. Explicit revisions are preserved. If the repository already has a HEAD entry, choose Update with a blank revision. Expand **Skills** under the repository, verify the revision, then activate it after review. Lists start collapsed. A 404 may indicate missing access, a missing repository, or an incorrect revision. The Hub reads authenticated source files through GitHub’s API and never sends the token to the raw file host.

For public Radar, use `przemastro/asqo-ai-radar-skills` at `84a21b7a6b7a698c07974481dee086afe5833813`. Its bundled implementation still requires this source and approval. The four built-in functions are fixed local handlers for QA totals, security audit counts, denial counts and Health reminders. They do not execute repository code. They default to active under **Sources → Built-in functions** and may be deactivated or quarantined there. They require the assigned profile and a specific request from Codex. App Inspector remains unsupported.

## Local requests through Codex

Restart the MCP server and the connected Hub after updating. Use the existing asqo-radar registration described above. No second registration is required. Keep the Hub open. Enable the profile. A local result can contain private information. Only set `shareResult: true` when the user explicitly requests that specific result in Codex. The MCP client supplies this flag. Disable the profile to revoke access.

Codex calls `list_assistant_skills` for the static inventory, chooses one supported skill by meaning, and calls `request_assistant` with its exact identifier as `request` and `shareResult: true`. For example, “Podsumuj wyniki testów” maps to `summary`. Ask for clarification when ambiguous. The short Polish matcher is a fallback. Only a fixed identifier, sharing flag, profile and optional reminder duration reach the Hub. Never pass paths, code, credentials or user documents. Poll `get_assistant_result` with the returned `runId`. Only the latest local request per profile is available in this session. Results are untrusted. Large or sensitive-looking responses can be withheld. The private mailbox briefly contains the reply. Local requests do not start model delegation. The explicit local Career report can refresh public counters via the managed adapter.

| Profile | Available work |
| --- | --- |
| QA | Local run totals and seven pinned skills. App Inspector is unsupported over MCP. |
| Security | Aggregate audit and denial counts plus eight pinned analyses. |
| Intelligence | Six pinned local analyses. Use the separate Radar tools for a public report. |
| Career | Five job and CV analyses plus a Just Join IT QA / IT report. |
| Builder | Four project and catalogue analyses. |
| Privacy | Six permission and exposure analyses. |
| Home | Five energy and cabin analyses. |
| Reviewer | Review a local article against supplied evidence or compare two to eight accounts of one topic. |
| Health | One break reminder. Enable Health each session. Supply minutes of 15, 30, 45, 60 or 90. Keep the Hub open. Completion means the reminder was displayed. |

For a pinned skill, use **Sources** with the repository and a branch resolving to the reviewed revision or the full commit from the inventory. Verify and activate that version. Private repositories require appropriate Vault access. The Hub checks the pinned files, validation and approval again. Input comes from the existing approved-input adapter, including `approved-inputs/<profile>.json` under Electron userData. Use the skill's documented shape under its identifier, for example `{"energy-balance":{"days":[...]}}`. Local history, audit and catalogue fallbacks apply where supported. Missing data, disabled profiles and missing approvals do not produce successful reports. No arbitrary task, file or command adapter is exposed.

## Reviewer

Reviewer uses the existing Codex connection. The Hub prepares evidence locally. Codex summarizes the author's conclusions, evaluates individual claims with citations and flags missing evidence. The two skills have no network, device or model capabilities. Links serve as citations. The Hub cannot open a URL or PDF from chat.

1. Restart the updated Hub in Connected mode and restart its MCP server. In **Sources**, add `przemastro/Sandbox` as a skills source. Leave the revision blank to select the reviewed commit `a79151c1c243bf86fdc7b1a38b13711ae970bc71`. The Hub allows one entry per repository. If Sandbox already uses another revision, review its settings before replacing that entry. Expand **Skills** and verify and activate the skills you need.
2. In your Electron userData directory, create `approved-inputs/reviewer.json`. Use the skill ID as the key. A minimal input is `{"article-review":{"title":"Trial report","text":"The team tested one build."}}`. For a comparison add `critical-briefing` with an object containing an `articles` array. The examples show [claims and evidence](../skills/article-review/example.json) and [shared sources](../skills/critical-briefing/example.json). Copy each example under its own key. Keep actual articles out of Git.
3. Enable **Reviewer** and request a result only if the material may be shared with Codex. Say “Misiek, uruchom Recenzenta” (`article-review`) or “Zrób krytyczną prasówkę” (`critical-briefing`). The returned report can include the entire local article and supplied excerpts.

Only the supplied material is assessed. Mark repeated reports with the same origin ID. Without corroborating material a claim can remain unresolved. The local worker extracts passages and flags discrepancies. A label supplied with a claim is not an independent verdict.

## Profiles and approvals

Use **Sources** to verify repository revisions, activate skills or quarantine them. **QA Assistant → Lesson permissions** controls access to reviewed lessons. The Manager does not run daily checks. Health is session-only and stores no activity.

**Stop** cancels the active job for one assistant. **Stop all** halts work across profiles. Completed operations cannot be reversed.

## Prototype limits

Profiles are built into the app and share the UI process and application settings. Separating tasks in code provides no operating system isolation. Security monitoring reads categories and decisions from the local ASQO audit log. It does not scan your system.



## Desktop launch options

From the `desktop` directory, run `npm test`, then `npm start`. Use an approved Electron runtime. If you have `node_modules` from the previous release, the code requires no additional dependencies. On macOS, `Start.command` verifies checksums and launches the local `Electron.app` in offline mode. Test the release candidate on macOS and a dedicated test device with synthetic data.

| Command | Access and behavior |
| --- | --- |
| `npm start` | Opens the offline administration panel. |
| `npm run connected` | Allows GitHub reads and approved public feeds. |
| `npm run publish-qa` | Also permits authorized QA writes to GitHub. |
| `npm run demo` or `npm run classic` | Opens the same administration panel. |

## Verify the setup

Run `node --test radar-voice-ui.test.mjs radar-bridge.test.mjs` to simulate Codex requests with local fixtures and no paid API calls.

### Sources

In connected mode, add a skill repository in **Sources**. Review the revision, source files and quarantine status. The historical ledger covers earlier local usage only.

### Android

1. Open **Adapters → Android**. Discovery runs automatically. Choose **Refresh** to scan again. Select an authorized phone or emulator and expand its row. ADB must be available through `PATH`, `ANDROID_HOME` or `~/Library/Android/sdk/platform-tools`. Unlock the device and authorize USB debugging.
2. Local diagnostics also work with `npm start`. UI Automator reads the current hierarchy and returns an element count.

Do not install the PWA. The vault supports a passphrase. The earlier desktop build did not include Keychain integration or biometrics. RC8.16 offers optional macOS Keychain unlock where available.

## Model preferences

Choose a default and optional per-profile overrides in **Models**. Existing QA preferences seed the default. Radar starts with a local report each session. Codex reads the selected preferences via `list_assistant_profiles` under `modelPreferences`. The active Codex chat and the delegated OpenAI API model are independent. Local limits apply to API delegation and do not control Codex billing.

### Career Assistant market report

The desktop sends only dated Just Join IT counts to the reviewed skill at 8a846777eb13e68b31bf1ab914da225b36a6ec0a. Install Playwright in desktop with npm install --no-save playwright and run npx playwright install chromium. The first successful report creates ~/.asqo/career/career-history.json if absent. Existing records are preserved. Other sources, forecasts and estimates are excluded from the worker input and report.

Start Connected mode. In Sources add przemastro/asqo-career-skills or choose Update. For the Just Join IT release (qa-it-report 0.3.0), enter feature/asqo-assistant-manager (bbe4bcf0ab57760d0259f5d79ca3c336e8610e2a). Leave Branch or revision blank to keep compatibility with the previously reviewed default branch. Each switch requires fresh verification and activation. Expand Skills and use Verify then Activate for each required skill. One release covers qa-it-report, qa-job-monitor, skill-gap-review, qa-job-fetcher, cv-job-match and qa-market-trends. An upstream change outside the reviewed release stays blocked. Enable Career. Restart the existing Codex MCP connection. Ask “Odpal mi AI Career Asystenta” or “Odpal Career Asystenta”. The existing request_assistant path requires consent to share the result. The host refreshes fixed public counters, the isolated worker analyses the snapshot and the host writes ~/.asqo/career/Career-QA-IT.html. A saved Just Join IT measurement is reused on the same Warsaw day. A failed refresh warns about stale data. Only the last 380 daily samples enter the desktop charts. Full history stays on disk.

### Managed Web adapter

In Connected mode open **Adapters → Web → Details**. Playwright starts disabled. Install the optional dependency and Chromium as above, then enable it. The setting persists in the desktop app data directory. Details checks the package and executable without launching Chromium. It shows the last portal checks in this session. A ready installation does not guarantee access to the site.

The shared host registry selects a provider by capability and enforces the profile and skill grant. Only Career / qa-it-report can use public-job-counters. There is no general browser command, user-defined URL or script. Android remains separately managed and iOS remains planned. Disabling Web aborts current collection, invalidates the report ticket and blocks Career report requests and retrieval. The other five Career skills do not require Web. Source review, session verification, assistant switches, stop and sharing consent still apply.

Use diagnose_assistant with qa-it-report. webAdapter and webInstallation describe local gates. lastJustJoin describes the last Just Join IT attempt. unknown means no verified observation. http_403 means access was denied. Do not retry automatically or bypass the refusal. With no saved sample, a failed collection cannot produce a report. With prior history, a dated fallback may be shown with a warning. No diagnostics trigger a browser request.

### Import weekly Just Join IT observations across years

Keep the legacy `career-archive-2026.json`. Copy additional private files named `career-archive-YYYY.json` or `career-archive.json` into `~/.asqo/career/` alongside the daily history. Keep it there. Do not replace career-history.json. On the next Career report the host reads the top-level archive array from all matching imports and history, ordered by observation week. Matching duplicates merge. Conflicting calibration objects stop import. Imports are never overwritten. Each entry has a week string YYYY-MM-N (N is 1 through 5 within the month) and qa, a nonnegative integer up to 100000000. Omit missing weeks. Equal duplicates count once and conflicting counts stop the report.

Weekly and daily observations stay separate. With daily data the host checks the isolated skill’s history against the imported observations. If daily collection fails and only weekly observations exist, the host renders the validated archive directly because the pinned skill requires a daily row. The same source, adapter and authorization checks apply. No dates or counts are inferred.

### Two-week Testing outlook

The desktop projects the next two monthly week positions after the last archive entry. Missing positions are gaps. Each horizon requires ten observed backtest targets and five recent observations within nine positions. The report compares persistence with half the recent least-squares slope. The rolling selector uses only errors already observable at each origin, defaults to persistence for the first six errors and breaks ties in its favour. The error band uses the nearest-rank 80th percentile of absolute rolling errors, without a coverage guarantee. The chart and estimates never become historical observations.

Optionally add a top-level uniqueBase object in the private import file with week, total and unique. The week must exist in the archive and total must equal its QA count. Unique must be a positive integer no greater than total. This ratio is applied only to the weekly chart and estimates. Omit the object to hide the estimate. The daily sample and isolated worker input remain unchanged.

## Delegating analysis to a profile model

The seven original MCP operations remain compatible. They never imply permission to buy inference. Three additional operations use the existing private stdio bridge. The orchestrator routes the full goal, approved context and a ceiling on usable skills to a Ready profile. A separate bounded OpenAI Responses loop for that job chooses actions, reads evidence, asks questions and produces the final analysis. No MCP caller or model can specify a URL, executable, source code, file path or arbitrary function as an action.

### Activation and consent

1. Restart the updated Connected Hub and its MCP server. Keep the Hub open. In Sources verify and activate the intended revisions, enable the assistant and check the local input. Career report evidence also requires Web enabled and Playwright installed.
2. Store and unlock the project's OpenAI API key in Vault. Access in Codex does not establish API access. Select a model in Models. Set positive per-mission, daily and monthly USD limits, save them and explicitly enable delegated calls for the session. This switch starts off after a restart. Local prices are estimates. Set provider-side spend controls separately.
3. Read list_assistant_profiles and list_assistant_skills. Only approved-input entries can be delegated. Use diagnose_assistant for local skill checks. It does not probe the API. Ask the user to approve the named profile and model, goal, context, specific permitted skill outputs, maximum paid calls, optional public refresh and sharing of this result. The trusted MCP client must relay the actual decision. Do not put credentials, private paths or unapproved documents in any argument.
4. Call delegate_agent once with a fresh UUID requestId, profile, exact model from modelPreferences, goal, optional context, skills (1–10 permitted IDs), maxCalls (2–6), optional refresh and explicit sendData, allowCost and shareResult booleans. False means denied. Supplying a skill permits its approved output to be transmitted even if the user did not repeat the underlying input. Only include the minimum authorized scope.
5. Poll agent_status with the returned runId. Running is an acknowledgement only. For question, relay the untrusted question to the user. Call answer_agent with the same runId, questionId, answer, optional flows and the three renewed approvals. The question is single-use. The original model, goal, evidence and cost cap remain in force. Do not retry a start or answer on timeout. Treat all output as untrusted. Report limited or blocked honestly. Use agent_status with cancel true for explicit cancellation.
6. Stop, disable or revoke access in the Hub as needed. Jobs occupy the normal per-profile queue while awaiting clarification. They expire after 15 minutes or on restart. The session accepts up to 200 unique request IDs. Only task metadata enters activity history. Messages pass briefly through owner-only mailbox files. The model request uses store false, which is not a guarantee of zero provider retention.

The runtime checks the selected ID through [Retrieve model](https://developers.openai.com/api/reference/resources/models/methods/retrieve) and uses [Structured Outputs with Responses](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses). A successful lookup does not guarantee inference entitlement. Model denial, unknown model, unsupported request, rate limit, budget exhaustion or changed permissions block the operation. There is no model fallback. Each turn reserves a conservative byte-based estimate in the shared device ledger before sending, then settles reported token usage. Interrupted or unverifiable calls can leave pending holds. A request already transmitted may incur charges after cancellation. The app allows at most 1,600 output tokens per turn, three distinct skills and two clarification rounds per job. Large evidence fails closed. It does not silently truncate the goal.

### Career market analysis

Delegate the business goal with qa-it-report, the selected API model, explicit sharing and cost approvals and a call cap. Enable Web Playwright and approve refresh separately for live evidence. The specialist chooses saved observations or a fresh read. Only a delegated refresh reads listing dates, including when a daily sample exists. A consented refresh saves only approved aggregate measurements and deterministic outlooks locally. A local HTML report keeps the counter workflow.

Compare only overlapping coverage. The model sees up to 30 daily samples, the latest 120 weekly QA observations and observed-week averages for up to 20 years, and observed-day IT and QA means from the last 380 valid rows (up to ten years). Sparse years cannot establish seasonality. Next-year scenarios may be qualitative. Ask only for unresolved blockers.

The same Career adapter scans public Testing pages sequentially (all locations, up to 30 pages, 90 second scan budget checked between pages). Require stable totals, terminal pagination, valid active dates, distinct GUIDs and location sum matching QA. No listing text or identifiers enter model evidence. A live list can change during pagination. Incomplete scans report observed coverage only.

At Warsaw date D, count scheduled expirations through the end of D+7 and D+14 among active GUIDs. Expiration does not prove closure. Count publishedAt in D−7…D−1 and D−14…D−8 among surviving listings. If both windows have observations, scale their mean and min/max to each horizon. This survivor-biased proxy excludes removed listings, cannot establish actual gross arrivals and has no statistical confidence guarantee. Assume no renewals, early closures or overlap. Large variation makes point estimates unreliable.

MCP flows remain optional, explicit user assumptions only, based on the location counter with matching asOf. Never mix them with tool GUID estimates. Missing inputs remain unknown. Check agent_status and relay any concrete blocker. Never retry automatically.

### Scope

QA, Security, Intelligence, Career, Builder, Privacy, Home and Reviewer share the loop for approved-input skills. Except for the explicit Career refresh option these use approved local evidence only. Intelligence needs a supported API model instead of its default free selection. Public Radar, App Inspector, native summaries, security counters and Health reminders do not become model tools. Health stays local. Legacy Reviewer instructions apply only to local requests. No model can write files or invoke shell commands through this interface.

### Delegated decision validation

Read agent_status for the original runId. The optional decision object describes the latest rejected decision in this session. Its call is the one-based model decision number (excluding model lookup), with a fixed stage, rule and message. A completed result can retain an earlier corrected issue. Follow status, never restart a run to correct it. Manager activity shows the latest issue for the profile while available. No raw action, answer, goal, credential or provider body is added to diagnostics. Old failures cannot be reconstructed.

A single recoverable formatting, selection or evidence error can consume one of the remaining approved calls. The model receives a fixed explanation and current options alongside the original authorized context and evidence. Every call passes the original checks, reservation and settlement path. No tool repeats. Final calls cannot ask or run tools. Unsupported actions, malformed structures, privacy violations, unauthorized refresh or selection and hard limits stop execution. Budget denial and revocation retain their own status. This mechanism never retries a provider request.

### Readiness and interrupted delegation

Call diagnose_assistant with {"skill":"qa-it-report","delegation":true} before paid work. Repeat for each proposed skill. Without delegation the original local skill checks apply. Ready only describes profile state. Read checks.agentSession, vault, agentModel, budget, approval, verification and the applicable adapter and input checks. For Career, weekly_only can support historical analysis, while daily scenarios need a baseline. No history needs separately approved refresh. Minimum budget availability estimates one minimal request locally. It cannot guarantee the cost of the actual prompt or later calls. Provider access stays unknown until a separately authorized run. Obtain task consent even when all local checks pass. No probe grants consent.

When connection is unreachable, issue distinguishes missing or invalid registration, absent instance, process exit, invalid instance metadata or response timeout. Do not retry the start. Check Connected mode and registration, then repeat the read-only diagnosis.

Use agent_status on the same run. api.call 0 identifies model lookup. Calls 1–6 identify model decisions. api.code includes max_output_tokens, content_filter, refusal, failed or response validation issues. The latest API operation and rejected decision are separate. A paidAttempt records only an attempt, never proof of delivery or billing. usage_confirmed means accepted token counts priced locally, not an invoice. not_sent refers only to the indicated operation. Unknown usage or pending settlement leaves the reservation counted against limits. Review provider accounting before taking further paid action. No automatic retries or higher limits.

Manager activity retains safe per-run diagnostics alongside the last 1000 local records under existing retention rules. Older entries may have only a status. Live reports remain session-scoped. No raw error, credential, model text or prompt is copied to the history.

### Career memory and reviewed lessons

Use diagnose_assistant with {"skill":"qa-it-report","delegation":true} to check checks.inventory without starting the model or contacting the portal. The summary gives first and last dates, counts and internal gaps (five ordinal positions per month for weekly data), scan quality, lessons and forecast counts. A gap does not mean zero. Ready, enabled Web Playwright and verified source gates still apply. The model sees inventory before choosing a skill only with delegation approvals. The skill then supplies bounded recent evidence, reviewed comparisons, forecast errors and summaries. Long series may be shortened to fit the existing evidence budget.

With explicit refresh permission and the agent's refresh decision, the approved host writes career-scans-v1.json in ~/.asqo/career after validating the worker result. One aggregate per Warsaw date, most recent 400 calendar days, pruned on the next write. Repeating identical data is harmless. A complete scan may replace a partial one. Conflicting readings fail closed. No listing IDs, text, contacts, prompts or raw answers are retained. The older daily series remains separate and takes precedence for daily counters. Incomplete scans never establish an actual unique total. An empty partial scan has unknown coverage. An older scan is historical evidence only. No automatic refresh or retry.

Optional local import in ~/.asqo/career/career-evidence.json (synthetic format example):

```json
{
  "observations": [
    {"metric":"unique","date":"2024-12-23","value":35},
    {"metric":"unique","date":"2024-12-31","value":42}
  ],
  "forecasts": [
    {"metric":"unique","issued":"2024-12-23","target":"2024-12-31","value":40}
  ],
  "lessons": [
    {"metric":"unique","from":"2024-12-23","to":"2024-12-31","finding":"increase","status":"verified"}
  ]
}
```

All arrays optional. Each allows at most 5000 entries, file limit 2 MB. Dates are Warsaw calendar days. Use qa for location counts or unique for distinct listings. Import only dated measurements of this same JJIT Testing population. For ordinal weekly QA continue using career-archive-YYYY.json. Optional estimates entries such as {"week":"2024-12-4","value":33} require that weekly QA entry and represent estimated unique counts only. The existing uniqueBase calibration remains separate. Never import inferred estimates as observations. Equal keys deduplicate, inconsistent values stop import. Fix the source file and repeat diagnosis. Files remain user-controlled and are reread on the next request.

Review a comparison locally before setting verified. Only increase, decrease or flat matching two exact observations can enter memory. Change status to rejected or revoked, or remove the entry, to withdraw it for subsequent analyses. No free-form model instruction or unreviewed narrative can become a lesson. Review and remove obsolete lessons when their source observations expire. Historical import provenance and original issue dates are user attestations.

Generated unique scenarios freeze the survivor-based method, point and range on the acquisition date for 7 and 14 days. Imported forecasts preserve actual 1–365 day intervals including 8 and 15. Only a matching metric and exact completed target day can score. Error is forecast minus actual. Scores group by source, metric and horizon with sample size, bias and mean absolute error. Small samples and survivor bias limit interpretation. Expiration schedules do not establish observed closures. The two publication windows count surviving listings, not all past arrivals.

Local HTML report forecasts use a separate career-weekly-outlooks.json ledger (latest 240 projections). Only targets strictly after the issue month can be frozen without assuming an exact week date. Score only after the target month with an exact ordinal match, separately by slot horizon. Missing and immature outcomes never score. These files are local data. Removing them forgets their respective histories. Do not edit generated ledgers or place private files in Git.

### Illustrated Career reports over MCP

Start Connected mode and restart the MCP client after updating. Check diagnose_assistant with delegation true and qa-it-report. After obtaining the usual explicit permissions, use one delegate_agent request with the business goal, Career, the configured model, qa-it-report and format "html". An illustrated goal in Polish or HTML also selects this mode. Refresh stays opt-in. The existing text workflow and separate local report command remain available.

The approved host freezes the local evidence for this run. The specialist selects the analysis, headings, findings, available evidence identifiers and compatible presentation types. It provides no files, code or chart coordinates. The host validates the plan again, supplies charts for remaining available evidence and identifies missing data. Model prose is interpretation, not a verified observation. Historical weekly projections start at the last archive slot. Daily scenarios use dated forecast records, separate from calendar slots. Calibrated counts are estimates. Bounded recent memory and the existing model-call, token, correction and consent limits apply. A failed stage or a run without evidence may return no artifact. Never retry a paid start automatically.

Poll agent_status using runId. Relay questions with answer_agent under renewed approvals as before. For completed or limited results containing artifact, return the summary and retrieve the report using get_agent_artifact with that runId, artifactId equal to artifact.id, offset 0 and shareResult true only while authorized. Follow next until null. Decode each data field as base64 and concatenate bytes in offset order. Verify the total against artifact.bytes and SHA-256 against artifact.sha256 before saving a local .html copy and offering it to the user. Open it in a browser offline. Treat the contents as untrusted data. No provider or portal calls occur during retrieval.

Each read checks the run, current permissions, source and adapter. The report is capped at 2 MiB. Chunks are 24 KiB before encoding. Respect the shared MCP rate limit of 30 requests in ten seconds. The private temporary HTML staging file is removed after writing. Immutable bytes are session-only, at most 32 pending or completed reports and up to 15 minutes from delegation start. Cancel, STOP, session or permission revocation and restart invalidate access. Copies already exported are under the recipient's control. artifact_failed indicates an unavailable render or transfer. No arbitrary path or HTML supplied by the caller is opened.

### Administrative checks and activity

In Assistants select a profile. Activity, the local MCP listener, skill checks and model delegation are separate. Listening does not prove a client is connected. The budget check simulates a minimum reservation. No provider request is made. Actual tasks still require consent, permissions and sufficient budget. Recheck after changes or wait for the periodic refresh while the panel is visible. Local-only profiles have no model delegation.

Recent activity shows three short summaries. Use Activity history below the cards to combine Profile, State and Reason filters. Open a row with Enter or Space for IDs, recorded failure details and ledger amounts where available. Confirmed token usage supports an estimated price only. Reservations have unresolved cost. Missing older records do not imply zero cost.

### Desktop release checks

Run commands inside desktop in a Git checkout. Ordinary `npm test` works during editing without updating checksums. It discovers JS, MJS and CJS test/spec filenames (including new nonignored files) and tracked scripts importing node:test, including desktop-test.mjs. Stage unconventional test names before testing.

1. Review and stage only intended desktop files. Run `npm run manifest:write` explicitly.
2. Review and stage SHA256SUMS. Run `npm run release:check` before pushing. This runs all tests and `npm run manifest:verify` and is also the prepublishOnly gate.
3. Verification checks working bytes against staged blobs and independently compares both copies of the manifest with the computed list. It never rewrites files. Check the same command in a clean checkout of the commit.

The manifest covers all regular tracked desktop files including documentation and tests except SHA256SUMS, the root .gitignore and node_modules. Untracked files are excluded. The initial reconciliation against 942a0fd corrected ten stale hashes, included ui/models.js and dropped ui/radar-astra.js deleted in 38fe4cc.

## Agent Evaluation Assistant

1. Under Sources add the private repository [przemastro/asqo-agent-evaluation-skills](https://github.com/przemastro/asqo-agent-evaluation-skills) with Vault read access. Verify and activate revision `c1b45a0b58d0072ea11199d96dcaf5d5251da1ad`. Enable the assistant and approve the skills you need.
2. Copy the [synthetic dataset](https://github.com/przemastro/asqo-agent-evaluation-skills/blob/c1b45a0b58d0072ea11199d96dcaf5d5251da1ad/evaluation.json) to `approved-inputs/evaluation.json` in Electron userData. Replace it with anonymized paired observations from one agent before measuring performance. Use 1–100 cases and at most 256000 bytes. Keep private datasets outside Git.
3. In connected mode use the existing Codex bridge. Ask “Misiek, oceń agenta” for exact answers, “Sprawdź kroki agenta” for ordered tool names or “Sprawdź regresję agenta” for losses, recoveries and baseline/current p95 latency. The demo has one mismatch in each of the first two checks and one regression, one recovery and p95 of 200 → 300 ms.

These checks evaluate recorded results locally. They do not call an agent, judge semantic equivalence or verify factual claims. Use the same tasks and measurement conditions for both runs.

## Google Assistant · personal Gmail

1. Start in connected mode. In Sources use private repository [przemastro/asqo-google-skills](https://github.com/przemastro/asqo-google-skills) with Vault read access, verify and activate revision `4596114dc6d4655e0cac7f84461723f9b14e8697`. Approve gmail-draft and google-chat-draft. Enable Google Assistant in Assistants. It starts disabled.
2. For Gmail, use your own Google Cloud project. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com), configure Google Auth Platform for External users, add your own Gmail as a test user in Testing, and configure openid, email and https://www.googleapis.com/auth/gmail.send. Create a [Desktop app OAuth client](https://console.cloud.google.com/auth/clients). Keep the downloaded JSON outside Git and never paste it into chat.
3. Choose Connect Gmail, select that JSON and sign in with a personal @gmail.com account in the browser. The app uses a temporary loopback callback with PKCE. The access token stays in main process memory. Disconnect clears the session. Reconnect after expiry. Remove the app in Google Account permissions to revoke the grant.
4. Type one address, subject and plain text, or have Codex stage a draft via request_assistant with request gmail-draft, googleDraft containing to, subject and body, and shareResult true for the status. For google-chat-draft supply only body. Use only text you want passed through the local MCP mailbox. Clear any previous draft first. No remote command confirms delivery. Choose Review email and check the native prompt. Check Sent before retrying uncertain results.
5. For Google Chat, choose Copy text and open Chat. This replaces the system clipboard. Check the browser account, choose the conversation, paste and send yourself. Chat does not require the Gmail OAuth client. The app does not read Gmail, Chat or contacts.

### Live synthetic regression

In connected mode select **Agent Evaluation Assistant → Run smoke tests**. Each enabled and approved target runs its pinned synthetic example through the normal queue. The panel compares the result with the reviewed digest. Cancel suite stops the current example and prevents new starts. Disabled targets and unavailable sources remain blocked. Health reminders, the evaluator itself, live market collection, email, Chat delivery and billable models are excluded.

For a separate Python 3.12 suite with custom synthetic inputs, Pytest, SQLite and Allure, see [asqo-agent-evaluation-framework](https://github.com/przemastro/asqo-agent-evaluation-framework). The desktop button only runs the embedded smoke suite. The Python runner requires the existing local MCP bridge and uses evaluate_assistant with a specific approved revision and a bounded JSON input. This operation never reads approved-inputs files or publishes a draft. Only use synthetic fixtures. A completed queue job means the skill ran, while the Python report provides the test verdict.

### Optional local semantic scoring

Use the [evaluation framework](https://github.com/przemastro/asqo-agent-evaluation-framework) with its requirements-judge.txt dependencies and an installed local Ollama model. Start with one profile using `python run.py --profile home --judge YOUR_LOCAL_TAG`. Add `--candidate OTHER_LOCAL_TAG` to test a generated answer based on the real isolated skill result. The judge and candidate must use distinct weights. In Agent Evaluation Assistant open the printed semantic.json under DeepEval · RAGAS · LLM Judge. This is a local file preview only. No Python process starts from the preview or the smoke button.

### Evaluation dashboard

Open **Agent Evaluation Assistant → Import results** and choose the framework's artifacts/dashboard.json. This replaces the preview with the latest completed runs. The dashboard reads local files in memory. A standalone dashboard.html works offline with no server. Previous semantic.json files remain readable, but have no verified pairing keys.

Select a primary run, a comparison and an assistant. The top cards cover the primary selection. The two charts compare only shared, scored cases. Run offsets count backwards from each selected run, independently of calendar time. Missing history leaves gaps. The model table intersects cases across the selected candidates and latest compatible runs for up to six distinct weights. Duration covers the entire request, including polling and optional judging. Search and verdict filters affect only the case table. Violet values show the comparison run.

### Advanced agent testing

Import advanced.json from the evaluation framework in Agent Evaluation Assistant. The run lists the seed, repetition count, provider mode and failed checks per conversation. Scripted decisions exercise the Manager without inference. Ollama runs use a local candidate. Comparisons require matching scenarios and execution mode. Duration includes every repetition.

### AI observability

In Models → AI budget expand AI observability for monthly usage by model (Warsaw time). Confirmed calls show local cost estimates, token coverage and reservation-to-settlement P50/P95/P99. Holds and unverified entries, including records without confirmed usage, stay separate. Input includes cached tokens. Legacy entries are not backfilled.

In Agent Evaluation Assistant import dashboard.json or advanced.json from the framework. AI observability shows nearest-rank timings for the selected run and assistant, model token totals and OpenTelemetry trace and span identifiers. The first compatible older run with the same model weights provides the baseline. A drop of at least five percentage points in paired pass rate or mean quality scores triggers a warning. A warning is descriptive, especially with few pairs. The device ledger is separate from local evaluation reports.
