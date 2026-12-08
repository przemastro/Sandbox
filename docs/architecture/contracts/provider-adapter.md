# Model and host adapter contract

An adapter advertises capabilities before a mission uses it and reports the exact runtime identity after each call.

Required metadata:

- provider or host ID and version;
- model ID, if exposed by that runtime;
- capabilities such as text, vision, structured output, or tool use;
- availability and known rate/cost metadata;
- credential reference name, never the secret value.

Required operations:

1. discover() returns available runtimes and capabilities.
2. invoke(request) accepts a bounded task and returns a result, usage metadata, and errors.
3. cancel(runId) stops a supported in-flight operation.

OpenAI and Anthropic are API-provider examples. Claude Code and GitHub Copilot are host/runtime examples and may require a supported IDE/CLI integration; they must not be presented as interchangeable direct API endpoints. Adapters cannot approve gates, change scope, access an unapproved target, or write to skill repositories.
