# Source format research

Checked 2026-12-10. Public documentation for an Agent product does not guarantee its private local storage format remains stable. Windows, WSL, and macOS installations may use different paths or formats.

| Agent | Sources and compatibility notes |
|---|---|
| Claude Code | [How Claude Code works](https://code.claude.com/docs/en/how-claude-code-works) and [Agent SDK sessions](https://code.claude.com/docs/en/agent-sdk/sessions) document project JSONL/session APIs. This bundle reads known project JSONL and groups by recorded working directory. |
| Codex | [App Server](https://learn.chatgpt.com/docs/app-server) offers thread list/read/resume; [environment variables](https://learn.chatgpt.com/docs/config-file/environment-variables) documents `CODEX_HOME`. This bundle reads rollout JSONL/Zstandard from sessions and archived sessions. |
| Antigravity | The [official CLI](https://antigravity.google/docs/cli/commands/resume/) supports listing/search/resume. IDE and CLI storage differ; this bundle only reads known plaintext brain transcript logs and does not decode private PB/SQLite blobs or start source services. |
| WorkBuddy | The [official system settings guide](https://www.workbuddy.ai/docs/zh/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/System-Settings) describes local conversation caching. Desktop transcript/database layouts are version-specific. The scanner uses read-only metadata and a bounded tail for large files. |
| CodeBuddy | The [CLI reference](https://www.workbuddy.ai/docs/zh/cli/reference) documents `~/.codebuddy/projects` and resume. CLI and desktop IDE sessions are not assumed to share storage formats or IDs. |
| OpenCode | [Troubleshooting](https://opencode.ai/docs/troubleshooting) documents local data paths; [CLI](https://opencode.ai/docs/cli) includes session list/export/import. Older JSON and SQLite layouts differ; recognized schemas are queried read-only. |
| Pi | The [session format](https://raw.githubusercontent.com/badlogic/pi-mono/main/packages/coding-agent/docs/session-format.md) documents JSONL at `~/.pi/agent/sessions`; v2–v3 use a parent-linked tree, so this bundle follows the last-written branch rather than concatenating branches. |

## Product patterns

- [Agent Sessions](https://github.com/jazzyalex/agent-sessions) separates search/preview from native restore; this bundle follows the “find, review, then act” sequence.
- [Agent Session Bridge](https://github.com/connectwithprakash/agent-session-bridge) makes source and target explicit; [dsh-TUI migration](https://github.com/ccch1mneyyy/dsh-TUI/blob/main/docs/migrate.en.md) considers duplicate detection and destination readback.
- DSH's built-in importer demonstrates that a resumable Session should be validated, durably flushed, and attached to its Workspace; this bundle uses that lifecycle without directly rewriting DSH session logs or calling a model.

Treat every third-party local format as best-effort and version-dependent. Only readable detected records are listed.
