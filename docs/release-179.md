# QA Local 1.79 release boundary

This release freezes the device-first Android workflow. During acceptance fix only data loss, incorrect verdicts, unauthorized actions or reproducible blockers. Keep new features outside the acceptance run.

## Automated checks

- All Node tests pass and shipped modules parse.
- The APK contains the new modules and uses the prior certificate.
- The site reports a successful deployment.

## Device acceptance still required

1. Map a known Android app and confirm a saved partial map after interruption. Check the loop and observation limits. Reset must retain the saved map.
2. Run an approved story through Gherkin, Android execution and report. Check one known pass, one known failure and one missing result. History must match the evidence.
3. Restart a paused Custom workflow with the same revision. Verify no duplicate device action or paid request. Changing a pinned input must block resume.
4. With Browser Bridge, check a known visible heading and a missing heading. Confirm a stale capture is inconclusive.

Stop when these checks pass once on the target build and no release blocker remains. Retest affected cases after a fix. A new platform, provider or capability is a separate release decision.

## Boundaries

Checkpoints preserve data. They cannot keep a killed process running. Coverage describes sampled views and observed controls only. Browser smoke checks the first 20 visible headings. The local maintenance scan only proposes revisions for human inspection. Only OpenAI is active. No native iOS runtime is bundled.
