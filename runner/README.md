# QA Orchestrator remote browser runner

This service runs the browser used by **Run remotely** in Projects. QA Orchestrator proxies the live image and exploration events. The test target opens in the runner's Chromium, outside the user's browser windows.

## Host configuration

Deploy this directory on a Linux host or container platform that supports the Chromium sandbox and can reach your approved HTTPS test applications. The runner serves plain HTTP on port 4177 by default. Terminate HTTPS at your hosting ingress and configure it to pass through streaming responses.

| Setting | Where | Value |
| --- | --- | --- |
| `BROWSER_RUNNER_TOKEN` | Runner and QA Orchestrator environment secrets | Same randomly generated secret, at least 24 characters |
| `BROWSER_TEST_ORIGINS` | Runner | Comma-separated exact HTTPS origins of approved test applications |
| `BROWSER_RUNNER_URL` | QA Orchestrator environment | HTTPS origin of the runner's ingress |

Build the image from the `runner` directory with `docker build -t qa-orchestrator-runner .`. The Playwright image includes Chromium. Run with a sandbox-enabled container profile on your host, using the Playwright seccomp guidance for Chromium user namespaces. Configure the ingress to forward `GET /health` and `POST /v1/run` to the container.

With Node.js and matching Playwright Chromium already installed, you can also run `npm start` with these environment settings.

## First run

1. Confirm `GET /health` returns the ready status.
2. Reload Projects. Enter the canonical HTTPS URL for a configured origin and select **Run remotely**.
3. Check that the player receives live frames. Wait for a captured view and open it in **Application Map**.

Remote sessions start fresh. The runner explores links and ordinary interface controls, with browser request routing limited to GET and HEAD on the configured test origin. Configure a test target that serves its JavaScript and other required assets on that origin. The local **Run with Browser Bridge** option supports applications that require a browser session on your computer.

The implementation publishes live frames through Chromium's screencast protocol and archives only significant captured views and recorded transitions.
