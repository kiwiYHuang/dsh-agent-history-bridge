# DSH Agent History Bridge

**Bring your local coding-agent conversation history into DeepSeek Harness (DSH).** Browse and preview conversations from supported agents, choose what to keep, then import them as DSH sessions you can continue—or export selected text as JSON.

- [Install into DSH](#install-into-dsh)
- [What it does](#what-it-does)
- [Supported sources](#supported-sources)
- [Privacy and limitations](#privacy-and-limitations)
- [繁體中文](#繁體中文)

## Install into DSH

In DSH, open **Plugins → Add plugin** and install directly from the public Git repository:

```text
git+https://github.com/kiwiYHuang/dsh-agent-history-bridge.git
```

If your DSH version’s installer asks for a package name or repository URL, use:

```text
@local/dsh-agent-history-bridge
https://github.com/kiwiYHuang/dsh-agent-history-bridge.git
```

After installation, enable the **Agent history bridge** bundle if prompted. Restart DSH if requested, then open **Agent 歷史接續** from the sidebar and scan your local history. This plugin targets DSH Desktop `0.3.0-rc.2` and has been tested on `0.3.0-rc.3` (`^0.3.0-rc.2` in `engines.dsh`); compatibility with other versions may vary. It is installed from Git, not published to npm.

## What it does

1. Finds readable conversation histories from supported local coding agents and groups them by source and workspace.
2. Lets you search, select and preview text before importing.
3. Imports selected conversations into an existing DSH workspace, or into a new DSH-managed workspace.
4. Supports rename-on-conflict and merging into a **new copy**. To combine selected external histories with several DSH sessions, select **Merge into a selected session**, choose a base session and the additional DSH sessions, and enter a new title. To merge only existing DSH sessions, select **Deduplicate existing DSH sessions** instead. The plugin does not overwrite or archive originals; open the new copy to check it before archiving originals in DSH.
5. Exports selected readable history as JSON.

Imported sessions are native DSH sessions, so you can open them and continue with a new message. History transfer is text-only: tool calls, attachments, source permissions and environment are not migrated.

## Supported sources

| Source | Local format and notes |
|---|---|
| Claude Code | Project JSONL; supports absolute `CLAUDE_CONFIG_DIR`. |
| Codex | Session and archived rollout JSONL/Zstandard; supports `CODEX_HOME`. |
| WorkBuddy | Desktop project transcripts and read-only `workbuddy.db` metadata for native task titles/deleted state. Files over 40 MiB are read from a bounded 32 MiB tail and shown as partial. |
| CodeBuddy | CLI project JSONL; supports absolute `CODEBUDDY_CONFIG_DIR`. IDE formats may differ. |
| Antigravity | Known plaintext brain transcripts, matched to native titles and workspaces via the read-only conversation summary index. Private PB/SQLite transcript blobs are not decoded. |
| OpenCode | Recognized legacy/modern SQLite layouts, opened read-only; supports `XDG_DATA_HOME` and absolute `OPENCODE_DB`. |
| Pi | `~/.pi/agent/sessions` JSONL versions 1–3; tree formats use the last-written branch. |

Only locally detected, readable sources appear. Source formats can change without notice. A local fixture for each format is not available on every development machine.

## Privacy and limitations

- Scans run on first panel open and are cached for the DSH process lifetime; rescan to refresh.
- Only known local paths are read. The plugin does not execute source agents, change source files, or call a model.
- The API is restricted to the local owner and refuses requests when remote authorities are enabled.
- Import transfers text only. Tool calls/state, attachments, source permissions, and source environment are not migrated.
- Long transcripts are bounded; estimated token counts are not model usage counts.
- Merges remove identical exchanges across histories and limit the combined text to 192 KiB, sharing the budget across sources. Shortened results are marked; this is local trimming, not model-generated summarization.
- Before continuing an imported session, inspect it. On a later turn, imported text may be sent to the model provider selected in DSH.
- Never commit real Agent histories, database files, exported JSON, profile data, `.env` files, or credentials to a public repository.

## Development

```sh
npm test
```

This runs synthetic source, request-boundary, session migration, and UI interaction tests. Two tests require the DSH-packaged Electron runtime for native persistence behavior.

## License

MIT. See [LICENSE](LICENSE).

---

## 繁體中文

**將本機 coding agent 的對話歷史帶入 DeepSeek Harness（DSH）。**瀏覽和預覽支援的 Agent 對話，選擇需要的內容，匯入成可繼續使用的 DSH 會話，也可將選取的文字匯出為 JSON。

- [安裝到 DSH](#安裝到-dsh)
- [功能](#功能)
- [支援來源](#支援來源)
- [隱私與限制](#隱私與限制)

### 安裝到 DSH

在 DSH 開啟 **Plugins → Add plugin**，直接使用這個公開 Git 倉庫安裝：

```text
git+https://github.com/kiwiYHuang/dsh-agent-history-bridge.git
```

如果 DSH 安裝畫面要求套件名稱或 Repository URL，使用：

```text
@local/dsh-agent-history-bridge
https://github.com/kiwiYHuang/dsh-agent-history-bridge.git
```

安裝後如有提示，啟用 **Agent history bridge** bundle；若要求重啟，請重啟 DSH，再從側欄開啟「Agent 歷史接續」並掃描本機歷史。本插件以 DSH Desktop `0.3.0-rc.2` 為目標，並已在 `0.3.0-rc.3` 測試（`engines.dsh` 宣告為 `^0.3.0-rc.2`），其他版本的相容性可能不同。本插件從 Git 倉庫安裝，**不是發布在 npm 上的套件**。

### 功能

1. 尋找支援的本機 coding agent 對話，並依來源和工作區整理。
2. 搜尋、選取及預覽內容後再匯入。
3. 匯入到既有 DSH 工作區，或建立新的 DSH 管理工作區。
4. 遇到同名會話時可改名；也可合併到指定會話的**新副本**。要整理已有的 DSH 會話，請在目的地選「去重合併既有 DSH 會話」，此模式不包含匯入清單，也不會覆寫或歸檔原會話。合併會移除跨來源的相同對話段落，超出 192 KiB 時保留各來源的近期文字並標示截短，不會呼叫模型摘要。
5. 將選取的可讀歷史匯出為 JSON。

匯入後會建立原生 DSH 會話，可以開啟並繼續傳送新訊息。遷移只包含文字，不會搬移工具呼叫、附件、來源權限或環境。

### 支援來源

支援 Claude Code、Codex、WorkBuddy Desktop、CodeBuddy CLI、Antigravity 可讀 transcript、OpenCode 及 Pi。偵測本機可讀的歷史後，依 Agent 和工作區列出任務；可搜尋、預覽、選取，匯入既有或新建 DSH 工作區，也可匯出 JSON。WorkBuddy 超過 40 MiB 的逐字稿會讀取尾端 32 MiB，並標示為部分內容。各 Agent 私有儲存格式會隨版本改變，只列出實際可讀取的來源。

### 隱私與限制

插件只讀取已知本機路徑，不執行來源 Agent、不呼叫模型、不修改來源檔案。匯入只含文字，不搬移工具、附件、權限或環境。過長對話可能截短；Token 數量為估算。之後在 DSH 送出訊息時，匯入文字可能隨上下文傳送給目前選用的模型供應商，請先檢查機密內容。請勿在公開 Repository 提交真實對話、資料庫、匯出 JSON、DSH profile、`.env` 或憑證。

### 開發與授權

執行 `npm test` 可跑合成資料測試；一般 Node 會略過兩項需要 DSH Electron 的原生儲存測試。使用 MIT License，詳見 [LICENSE](LICENSE)。
