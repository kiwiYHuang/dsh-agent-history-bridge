window.__ModuleLoader__.load({
  id: '@local/dsh-agent-history-bridge',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useMemo, useRef, useEffect, useSyncExternalStore } = React;
    const key = 'agent-history-bridge';
    const words = {
      title: ['Agent history bridge', 'Agent 歷史接續'],
      intro: ['Find unfinished work in other Agents and continue it in DSH.', '找回其他 Agent 的工作，選擇要在 DSH 接續的對話。'],
      privacy: ['Reads known history locations on this device only. Import does not run the Agent or change source files.', '只讀取這台電腦上已知的歷史位置。匯入不會執行 Agent，也不會修改來源檔案。'],
      scan: ['Scan local history', '掃描本機歷史'], rescan: ['Rescan', '重新掃描'], scanning: ['Scanning local history…', '正在掃描本機歷史…'],
      inbox: ['Local history', '本機歷史'], queue: ['Ready to transfer', '待處理清單'], all: ['All Agents', '所有 Agent'],
      search: ['Search title, Agent or project', '搜尋標題、Agent 或工作區'], projects: ['Source Agents', '來源 Agent'],
      'not-found': ['No history directory found for this Agent.', '未找到此 Agent 的歷史目錄。'],
      unsupported: ['History found, but no readable conversation format was recognized.', '找到此 Agent 的歷史位置，但沒有可讀取的對話格式。'],
      partial: ['Some files were unreadable or excluded by scan limits.', '部分記錄無法讀取，或超出掃描上限。'],
      ready: ['Readable local conversations found.', '已找到可讀取的本機對話。'],
      discovered: ['Detected Agents appear here. Select a source with no readable tasks to see its status.', '這裡會列出偵測到的 Agent。沒有可讀任務時，可選取來源查看狀態。'],
      empty: ['No readable conversations found.', '未找到可讀取的對話。'], noMatch: ['No tasks match the current filters.', '目前的篩選條件沒有符合的任務。'],
      first: ['Scan to list conversations by Agent and project.', '開始掃描後，這裡會按 Agent 及工作區列出歷史。'],
      noGroup: ['No workspace recorded', '未記錄工作區'], groupCheck: ['Select all tasks in this project', '勾選此工作區的所有任務'], groupFiltered: ['Select all matching tasks in this project', '勾選此工作區符合搜尋的所有任務'],
      matching: ['matching', '項符合搜尋'], cap: ['Maximum tasks per transfer', '單次搬移的任務上限'], noDownload: ['No file was created.', '沒有建立下載檔案。'],
      taskCheck: ['Select this task', '勾選此任務'], more: ['Show more tasks', '顯示更多任務'], preview: ['Preview', '預覽'],
      previewing: ['Reading transcript…', '正在讀取對話…'], close: ['Close preview', '關閉預覽'],
      user: ['User', '使用者'], assistant: ['Agent', 'Agent'], transcript: ['Conversation preview', '對話預覽'],
      clipped: ['Showing a limited excerpt. The original source is unchanged.', '這裡只顯示節錄，來源記錄不變。'],
      msg: ['messages', '則訊息'], approximate: ['Estimated text tokens, not model usage', '依文字估算，不是模型的實際 Token 用量'],
      noSelection: ['Select a task or an entire project on the left. Your selection stays here when you switch sources.', '從左側勾選單一任務或整個工作區。切換來源時，這裡仍會保留勾選。'],
      picked: ['selected', '項已選'], clear: ['Clear', '清除'], remove: ['Remove from selection', '從清單移除'],
      destination: ['Destination workspace', '匯入目的地'],
      existingMode: ['Existing workspace', '匯入現有工作區'], independent: ['Independent workspaces', '按來源分組獨立匯入'],
      groupConflict: ['Same-name workspace', '工作區同名時'], taskConflict: ['Same-name task', '任務同名時'],
      mergeGroup: ['Use the existing workspace', '合併到同名工作區'], renameGroup: ['Rename the new workspace', '重新命名新工作區'],
      taskHandling: ['How to import tasks', '任務匯入方式'],
      mergeTask: ['Merge only matching titles', '僅合併同名會話'],
      mergeSpecific: ['Merge into a selected session', '合併到指定會話'],
      mergeExisting: ['Deduplicate existing DSH sessions', '去重合併既有 DSH 會話'],
      peerNote: ['Choose a base above and up to 10 others below. The import queue is not included. Originals are kept.', '先在上方選主會話，再從下方勾選最多 10 個其他會話。不會納入匯入清單；原會話會保留。'],
      removedDuplicates: ['duplicate exchanges removed', '個重複對話段落已移除'],
      chooseSession: ['Choose a session', '選擇要合併的 DSH 會話'],
      baseSession: ['Choose the base DSH session', '選擇主 DSH 會話'],
      copyTitle: ['Name the combined copy', '合併副本名稱'],
      mixedNote: ['To include more DSH sessions, enter a new title and select the other sessions below. The selected import tasks will also be included.', '要同時併入其他 DSH 會話，請輸入新名稱並在下方勾選。待處理清單的任務也會一併匯入。'],
      'copy-title-in-use': ['This title is already in use in the destination workspace.', '目的工作區已有同名會話。'],
      creatingCopy: ['Creating a deduplicated copy…', '正在建立去重副本…'],
      loadingTargets: ['Loading sessions…', '正在載入會話…'],
      emptyTargets: ['No sessions available to merge in this workspace.', '此工作區沒有可合併的會話。'],
      targetLoadFailed: ['Could not load sessions from this workspace.', '無法載入此工作區的會話。'],
      reloadTargets: ['Reload sessions', '重新載入會話'],
      'merge-target-not-found': ['The selected session is no longer available in this workspace.', '選取的會話已不在此工作區，請重新選擇。'],
      'merge-too-large': ['This merge exceeds the size limit. Select fewer source tasks.', '合併內容超出大小上限，請減少所選的來源任務。'],
      mergedSelection: ['source tasks', '項來源任務'],
      openFailed: ['DSH could not open this session. Try again after the session list updates.', 'DSH 無法開啟此會話。請等會話清單更新後再試。'],
      opening: ['Opening…', '正在開啟…'],
      renameTask: ['Rename the imported task', '重新命名匯入任務'],
      mergeNote: ['A merged copy leaves the existing session unchanged.', '合併會話會建立副本，不改動原有對話。'],
      sameTitleNote: ['Different titles are imported separately. A title match creates a copy and leaves the original unchanged.', '標題不同會分開匯入；只有找到同名會話時才建立合併副本。'],
      renameNote: ['Default rename: Agent name-Original name.', '預設新名稱：原 Agent 名稱-原名稱。'],
      independentNote: ['New groups use separate import directories managed by DSH.', '新分組使用由 DSH 管理的獨立匯入目錄。'],
      merged: ['Merged copy', '已建立合併副本'],
      scanned: ['Last scanned', '上次掃描'], grouped: ['Project selection', '整組選取'],
      choose: ['Choose a DSH workspace', '選擇 DSH 工作區'],
      noWorkspace: ['Add a workspace in DSH first, then refresh destinations.', '請先在 DSH 加入工作區，再更新目的地清單。'],
      refreshWorkspace: ['Refresh destinations', '更新目的地'], destNote: ['New sessions use the destination’s working directory.', '新會話會使用目的地的工作目錄，不會切換到來源路徑。'],
      import: ['Import to DSH', '匯入 DSH'], export: ['Export JSON', '匯出 JSON'], importing: ['Importing selected tasks…', '正在匯入所選任務…'], exporting: ['Preparing JSON…', '正在準備 JSON…'],
      limits: ['Text only. Tools, attachments and settings are not transferred. Long transcripts may be shortened on import.', '僅搬移文字，不含工具、附件或設定。匯入過長對話時會保留有上限的近期內容。'],
      results: ['Import results', '匯入結果'], imported: ['Imported', '已匯入'], existing: ['Already imported', '已存在'], failed: ['Not imported', '未匯入'], truncated: ['Shortened', '已截短'],
      open: ['Open in DSH', '在 DSH 開啟'], downloaded: ['JSON downloaded. Keep it private if it contains sensitive history.', '已開始下載 JSON。若包含敏感歷史，請妥善保管。'],
      exportSkipped: ['Unreadable tasks excluded', '略過無法讀取的任務'], batch: ['Select fewer tasks for one batch.', '單次勾選超過上限，請分批處理。'],
      genericError: ['Could not complete the request.', '未能完成操作。'],
      'session-runtime-unavailable': ['DSH could not load its session module. Restart the app before retrying the import.', 'DSH 無法載入會話模組。請完全退出並重開 DSH 後再匯入。'],
      'conflict-failed': ['Could not verify the destination task names. Try a different workspace.', '無法檢查目的地的任務名稱。請改選其他工作區。'],
      'lookup-failed': ['Could not check whether this task was already imported.', '無法確認此任務是否已匯入。'],
      'scan-expired': ['Scan again before previewing or transferring tasks.', '清單已過期，請重新掃描後再試。'],
      'local-browser-only': ['Open DSH locally to use Agent history.', '請從本機開啟 DSH 使用歷史接續。'],
      'workspace-not-found': ['The target workspace is unavailable. Refresh destinations.', '目的地工作區無法使用，請更新清單再選擇。'],
      'export-too-large': ['This export is too large. Download fewer tasks at a time.', '匯出內容過大，請減少單次勾選數量。'],
      'batch-limit': ['Select fewer tasks for one batch.', '單次勾選超過上限，請分批處理。'],
      'read-failed': ['Source cannot be read; scan again.', '無法讀取來源，請重新掃描。'],
      'store-failed': ['Could not write the DSH session.', '無法寫入 DSH 會話。'],
      'attach-failed': ['Could not add the session to this workspace. Retry to reattach.', '無法加入此工作區，重試可補掛會話。'],
      'empty-transcript': ['No readable text in this task.', '此任務沒有可用的文字內容。'],
      'stored-incomplete': ['An incomplete copy already exists.', '已有不完整的匯入副本。'],
      busy: ['Another transfer is running. Try again when it finishes.', '另一個搬移操作正在進行，請稍後再試。'],
      'ambiguous-group-title': ['Multiple workspaces share this name. Choose Rename or select the exact destination.', '有多個同名工作區。請選擇重新命名，或指定要匯入的既有工作區。'],
      'ambiguous-task-title': ['Multiple tasks share this name. Choose Rename to keep them separate.', '有多個同名任務。請選擇重新命名，讓對話各自保留。'],
      'merge-target-changed': ['The target session changed. Retry after it stops changing or choose Rename.', '目標對話已更新。請等對話停止變動後重試，或選擇重新命名。'],
      'merge-target-empty': ['The target has no mergeable messages. Choose Rename to import separately.', '目標沒有可合併的文字。請選擇重新命名以獨立匯入。'],
      'destination-history-limit': ['The destination is too large to check for conflicts. Select a smaller workspace or import into a new workspace.', '目的地的歷史超出查重上限。請選擇較小的工作區，或匯入新的工作區。'],
      'destination-history-unreadable': ['Could not verify the destination history. Choose another workspace or import into a new one.', '無法讀取目的地歷史以確認同名。請改選其他工作區或匯入新的工作區。'],
      'workspace-create-failed': ['Could not create the independent workspace. Choose an existing workspace or check the DSH data directory.', '無法建立獨立工作區。請改選現有工作區，或檢查 DSH 資料目錄。'],
    };
    const css = `
.ahb-open,.ahb button,.ahb input,.ahb select{font:inherit;color:inherit}
.ahb-open,.ahb button{cursor:pointer}
.ahb-open{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:30px;height:30px;padding:0 6px;background:transparent;border:0;border-radius:6px;color:var(--dsw-alias-label-primary);white-space:nowrap;line-height:1;font-size:12px;max-width:100%}
.ahb-open svg{display:block;width:14px;height:14px;min-width:14px;flex:none}
.ahb-open span{min-width:0;overflow:hidden;text-overflow:ellipsis;text-align:left;white-space:nowrap}
.ahb-open-wide{justify-content:flex-start;background:var(--dsw-alias-bg-layer-1)}
.ahb-open:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.ahb-open:focus-visible,.ahb :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.ahb{height:100%;min-height:0;min-width:0;overflow:auto;box-sizing:border-box;container-type:inline-size;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55}
.ahb *{box-sizing:border-box}
.ahb-inner{width:100%;max-width:1450px;min-width:0;margin:0 auto;padding:clamp(16px,3vw,34px);display:grid;grid-template-columns:minmax(0,1fr);gap:18px}
.ahb-head,.ahb-bar,.ahb-grouprow,.ahb-task,.ahb-item,.ahb-qhead{display:flex;align-items:center;gap:10px;min-width:0}
.ahb-head,.ahb-bar,.ahb-qhead{justify-content:space-between;flex-wrap:wrap}
.ahb h1,.ahb h2,.ahb h3,.ahb p{margin:0}
.ahb h1{font-size:clamp(21px,3vw,30px);font-weight:690;line-height:1.2;letter-spacing:-.02em}
.ahb h2{font-size:16px;font-weight:650}.ahb h3{font-size:14px;font-weight:650}
.ahb-head p{margin-top:5px}
.ahb-muted{font-size:13px;color:var(--dsw-alias-label-secondary)}
.ahb-privacy{display:flex;gap:9px;align-items:center;padding:9px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.ahb-grid{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(270px,1fr);align-items:start;gap:14px;min-width:0}
.ahb-col{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.ahb-pad{padding:14px}.ahb-stack{display:grid;gap:10px}
.ahb-list{max-height:min(65vh,680px);overflow:auto;scrollbar-color:var(--dsw-alias-border-l2) transparent}
.ahb input[type=search],.ahb select{min-width:0;width:100%;min-height:41px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);border-radius:8px;padding:7px 10px}
.ahb input[type=checkbox]{accent-color:var(--dsw-alias-brand-primary);margin:0;width:17px;height:17px;cursor:pointer}
.ahb-check{min-height:40px;width:32px;flex:none;display:grid;place-items:center;cursor:pointer}
.ahb-tabs{display:flex;flex-wrap:wrap;gap:6px}
.ahb button:not(.ahb-plain){border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);border-radius:8px;min-height:36px;padding:6px 11px}
.ahb button:not(:disabled):hover{background:var(--dsw-alias-bg-layer-2)}
.ahb button:disabled{opacity:.55;cursor:not-allowed}
.ahb button.ahb-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:650}
.ahb button[aria-pressed=true]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:650}
.ahb button.ahb-plain{padding:6px;min-height:36px;border:0;background:transparent;border-radius:5px}
.ahb button.ahb-disclose{display:flex;align-items:center;text-align:left;gap:8px;min-width:0;flex:1;padding:6px 3px}
.ahb-count{margin-inline-start:.5em;font-variant-numeric:tabular-nums;opacity:.8}
.ahb-group{border-top:1px solid var(--dsw-alias-border-l1)}
.ahb-grouprow{gap:4px;padding:3px 12px 3px 8px;background:var(--dsw-alias-bg-layer-2)}
.ahb-task,.ahb-item{padding:4px 12px;min-height:54px;border-top:1px solid var(--dsw-alias-border-l1)}
.ahb-task.ahb-picked{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.ahb-itemtext{flex:1;min-width:0}
.ahb-line{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.ahb-metric{white-space:nowrap;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.ahb-queue{display:flex;flex-direction:column}.ahb-queue-list{max-height:34vh;overflow:auto}
.ahb-foot{display:grid;gap:10px;border-top:1px solid var(--dsw-alias-border-l1);padding:14px}
.ahb-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.ahb-preview{padding:12px;background:var(--dsw-alias-bg-base);border-top:1px solid var(--dsw-alias-border-l1)}
.ahb-text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:280px;overflow:auto;display:grid;gap:10px;margin-top:8px}
.ahb-text article{border-inline-start:1px solid var(--dsw-alias-border-l2);padding-inline-start:10px}
.ahb-text article p{margin-top:4px}
.ahb-status{margin:0;overflow-wrap:anywhere}
.ahb-error{color:var(--dsw-alias-state-error-primary)}
.ahb-results{max-height:30vh;overflow:auto;padding:0 12px 12px}
.ahb-icon{width:16px;height:16px;flex:none}
.ahb-detail{overflow-wrap:anywhere;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1)}
@container (max-width:735px){.ahb-grid{grid-template-columns:1fr}.ahb-list{max-height:52vh}.ahb-queue-list{max-height:24vh}}
.ahb-mobilemetric{display:none}
.ahb .ahb-actions .ahb-primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.ahb .ahb-actions .ahb-primary:not(:disabled):hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 88%,var(--dsw-alias-label-primary))}
@container (max-width:530px){.ahb-task{padding-inline:6px;gap:5px}.ahb-task .ahb-desktopmetric{display:none}.ahb-mobilemetric{display:block}}
/* Three colors, three jobs: source, queue, and transfer warnings. */
.ahb{--ahb-source: light-dark(#4055bc,#a8b8ff);--ahb-queue:light-dark(#08776f,#69decf);--ahb-action:light-dark(#3447b1,#acbaff);--ahb-action-ink:light-dark(#fff,#151c49);--ahb-canvas:var(--dsw-alias-bg-base);--ahb-wash:color-mix(in srgb,var(--ahb-source) 7%,var(--ahb-canvas));background:var(--ahb-wash)}
.ahb-head{--ahb-gridline:color-mix(in srgb,var(--ahb-source) 10%,transparent);position:relative;padding:22px clamp(16px,3vw,26px);border:1px solid color-mix(in srgb,var(--ahb-source) 23%,var(--dsw-alias-border-l1));border-radius:14px;background:linear-gradient(90deg,var(--ahb-wash),transparent 80%),repeating-linear-gradient(90deg,transparent 0 23px,var(--ahb-gridline) 23px 24px),repeating-linear-gradient(0deg,transparent 0 23px,var(--ahb-gridline) 23px 24px),var(--ahb-canvas)}
.ahb-head h1{color:var(--ahb-source);font-size:clamp(23px,3vw,33px);font-weight:730}
.ahb-head p{max-width:62ch;background:var(--ahb-wash)}
.ahb-scan{display:grid;justify-items:end;gap:4px}
.ahb-privacy{background:var(--ahb-canvas)}
.ahb-privacy svg,.ahb-bar h2{color:var(--ahb-source)}
.ahb-qhead h2{color:var(--ahb-queue)}
.ahb-grid{grid-template-columns:minmax(0,1.52fr) minmax(330px,1fr)}
.ahb-col{overflow:hidden;border-color:color-mix(in srgb,var(--ahb-source) 18%,var(--dsw-alias-border-l1))}
.ahb-queue{border-color:color-mix(in srgb,var(--ahb-queue) 24%,var(--dsw-alias-border-l1))}
.ahb-queue>.ahb-pad{background:color-mix(in srgb,var(--ahb-queue) 10%,var(--ahb-canvas))}
.ahb-tabs button[aria-pressed=true]{color:var(--ahb-source);border-color:var(--ahb-source);background:var(--ahb-wash)}
.ahb-tabs .ahb-count{padding:1px 5px;border-radius:4px;background:var(--ahb-wash);color:var(--ahb-source);font-size:12px;opacity:1}
.ahb-grouprow,.ahb-task.ahb-picked{background:var(--ahb-wash)}
.ahb .ahb-primary,.ahb .ahb-actions .ahb-primary{background:var(--ahb-action);color:var(--ahb-action-ink);border-color:var(--ahb-action);font-weight:650}
.ahb .ahb-primary:not(:disabled):hover,.ahb .ahb-actions .ahb-primary:not(:disabled):hover{background:color-mix(in srgb,var(--ahb-action) 88%,var(--dsw-alias-label-primary))}
.ahb-queuegroup{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:5px;padding:4px 10px;border-top:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--ahb-queue) 5%,var(--ahb-canvas))}
.ahb-queuegroup details{min-width:0}.ahb-queuegroup summary{display:flex;align-items:center;gap:8px;cursor:pointer;min-height:44px}.ahb-queuegroup summary svg{color:var(--ahb-queue)}
.ahb-queuegroup summary::after{content:'';margin-inline-start:auto;border:solid var(--ahb-queue);border-width:0 1.5px 1.5px 0;width:6px;height:6px;transform:rotate(-45deg)}
.ahb-queuegroup details[open] summary::after{transform:rotate(45deg)}
.ahb-queuegroup .ahb-item{margin-inline-start:20px;padding-inline:5px}
.ahb-destination{display:grid;gap:8px;min-width:0;margin:0;padding:0;border:0}.ahb-destination legend{margin-bottom:8px;font-weight:650;color:var(--ahb-queue)}
.ahb-modes,.ahb-conflicts{display:flex;flex-wrap:wrap;gap:6px}.ahb-conflicts>label{flex:1 1 159px;min-width:0;gap:5px;font-size:13px}
.ahb-modes label{display:flex;align-items:center;gap:7px;min-height:36px;padding:4px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;cursor:pointer}
.ahb-modes label:has(input:checked){border-color:var(--ahb-queue);background:color-mix(in srgb,var(--ahb-queue) 9%,var(--ahb-canvas))}.ahb-modes input{accent-color:var(--ahb-queue);margin:0}
.ahb-refresh{justify-self:start;color:var(--ahb-source)!important}.ahb :focus-visible{outline-color:var(--ahb-source)}
.ahb ::selection{background:var(--ahb-source);color:var(--ahb-canvas)}
@container (max-width:760px){.ahb-grid{grid-template-columns:minmax(0,1fr)}.ahb-head{padding:15px}.ahb-scan{justify-items:start}}
@container (max-width:410px){.ahb-actions{grid-template-columns:1fr}}
`;
    const iconPaths = {
      bridge: 'M3 4h10v10H8l-3 3v-3H3z M16 7h5v13h-7 M12 11h6m-2-2 2 2-2 2',
      folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
      local: 'M4 5h16v11H4z M9 20h6m-3-4v4', chevron: 'm9 6 6 6-6 6', close: 'm6 6 12 12M18 6 6 18',
    };
    const icon = (name, style) => h('svg', { className: 'ahb-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style }, h('path', { d: iconPaths[name] }));
    const checkedGroup = (el, partial) => { if (el) el.indeterminate = partial; };
    async function request(input, signal) {
      const url = new URL('api/agent-history-bridge', document.baseURI);
      const init = { method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-agent-history': '1' }, body: JSON.stringify(input), signal };
      const carrier = globalThis.__DSH_TRANSPORT__?.fetch;
      const response = carrier ? await carrier(url.href, init) : await fetch(url.href, { ...init, credentials: 'same-origin' });
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(response.status === 401 || response.status === 403 ? 'local-browser-only' : `HTTP ${response.status}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'genericError');
      return data;
    }
    function saveExport(data) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `agent-history-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
    const number = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
    const metric = task => Number.isFinite(task.tokens) ? `≈${number.format(task.tokens)} tok` : '—';
    const when = date => Number.isFinite(new Date(date).getTime()) && date ? new Date(date).toLocaleDateString() : '';
    const fileSize = n => !Number.isFinite(n) ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : `${Math.max(1, Math.round(n / 1024))} KiB`;

    return {
      inject: ['slots', 'layout', 'locale', 'uiWorkspace', 'sessions'],
      apply(ctx) {
        for (const [locale, i] of [['en', 0], ['zh', 1], ['zh-TW', 1], ['zh-HK', 1]]) {
          ctx.effect(() => ctx.locale.register(key, locale, Object.fromEntries(Object.entries(words).map(([k, values]) => [k, values[i]]))));
        }
        const t = ctx.locale.bind(key);
        const subscribe = fn => ctx.locale.subscribe(fn);
        const snap = () => ctx.locale.getSnapshot();
        let cached;
        let pendingScan;
        function loadCatalog(force) {
          if (!pendingScan) pendingScan = request({ action: 'scan', force }).then(value => (cached = value)).finally(() => { pendingScan = undefined; });
          return pendingScan;
        }
        function Open({ wide }) {
          useSyncExternalStore(subscribe, snap, snap);
          return h(React.Fragment, null, h('style', null, css.split('.ahb{')[0]), h('button', { type: 'button', className: `ahb-open${wide ? ' ahb-open-wide' : ''}`, 'aria-label': t('title'), title: t('title'), onClick: () => ctx.layout.selectPanel(key) }, icon('bridge'), wide ? h('span', null, t('title')) : null));
        }
        function Panel() {
          useSyncExternalStore(subscribe, snap, snap);
          const [data, setData] = useState(() => cached);
          const [groupSelections, setGroupSelections] = useState(() => new Set());
          const [mode, setMode] = useState('existing');
          const [groupConflict, setGroupConflict] = useState('rename');
          const [taskConflict, setTaskConflict] = useState('rename');
          const [busy, setBusy] = useState('');
          const [error, setError] = useState('');
          const [notice, setNotice] = useState('');
          const [source, setSource] = useState('');
          const [query, setQuery] = useState('');
          const [selected, setSelected] = useState(() => new Set());
          const [openGroups, setOpen] = useState({});
          const [limits, setLimits] = useState({});
          const [preview, setPreview] = useState(null);
          const [target, setTarget] = useState('');
          const [mergeSessionId, setMergeSessionId] = useState('');
          const [peers, setPeers] = useState([]);
          const [copyTitle, setCopyTitle] = useState('');
          const [mergeTargets, setMergeTargets] = useState(null);
          const [targetReload, reloadTargets] = useState(0);
          const [openingId, setOpeningId] = useState('');
          const deduplicate = mode === 'existing' && taskConflict === 'deduplicate';
          const explicitMerge = mode === 'existing' && (taskConflict === 'selected' || deduplicate);
          useEffect(() => {
            setMergeSessionId('');
            setPeers([]);
            setCopyTitle('');
            setMergeTargets(null);
            if (!explicitMerge || !target) return;
            const ctrl = new AbortController();
            request({ action: 'merge-targets', workspaceId: target }, ctrl.signal).then(value => {
              if (!ctrl.signal.aborted) setMergeTargets({ workspaceId: target, sessions: value.sessions });
            }).catch(err => {
              if (!ctrl.signal.aborted) setMergeTargets({ workspaceId: target, error: err.message });
            });
            return () => ctrl.abort();
          }, [explicitMerge, target, targetReload]);
          const [results, setResults] = useState([]);
          const [exportFailures, setExportFailures] = useState([]);
          const queueHeading = useRef(null);
          const operation = useRef(null);
          const peek = useRef(null);
          useEffect(() => () => {
            operation.current?.abort(); operation.current = null;
            peek.current?.abort(); peek.current = null;
          }, []);
          const byId = useMemo(() => new Map(data?.tasks.map(task => [task.id, task]) || []), [data]);
          const sources = useMemo(() => data?.sources.filter(s => s.count > 0 || s.status === 'unsupported') || [], [data]);
          const names = useMemo(() => new Map(sources.map(s => [s.id, s.name])), [sources]);
          const groupKeyFor = task => task.groupKey || JSON.stringify([task.source, task.cwd || task.group || '']);
          const queue = [...selected].map(id => byId.get(id)).filter(Boolean);
          useEffect(() => {
            const active = new Set(queue.map(groupKeyFor));
            setGroupSelections(prev => [...prev].every(key => active.has(key)) ? prev : new Set([...prev].filter(key => active.has(key))));
          }, [selected, byId]);
          const sourceName = id => names.get(id) || id;
          const totals = useMemo(() => {
            const map = new Map();
            for (const task of data?.tasks || []) {
              const groupKey = groupKeyFor(task);
              map.set(groupKey, (map.get(groupKey) || 0) + 1);
            }
            return map;
          }, [data]);
          const groups = useMemo(() => {
            const map = new Map();
            const needle = query.trim().toLocaleLowerCase();
            for (const task of data?.tasks || []) {
              if (source && task.source !== source) continue;
              if (needle && ![task.title, task.group, task.cwd, names.get(task.source)].some(v => typeof v === 'string' && v.toLocaleLowerCase().includes(needle))) continue;
              const groupKey = groupKeyFor(task);
              if (!map.has(groupKey)) map.set(groupKey, { key: groupKey, source: task.source, cwd: task.cwd, title: task.group, tasks: [] });
              map.get(groupKey).tasks.push(task);
            }
            return [...map.values()];
          }, [data, query, source, names]);
          const errorLabel = code => Object.hasOwn(words, code) ? t(code) : /^HTTP \d{3}$/.test(code) ? `${t('genericError')} (${code})` : t('genericError');
          const btn = (label, props = {}, child = null) => h('button', { type: 'button', ...props }, child || t(label));
          const badge = n => h('span', { className: 'ahb-count' }, n);
          function toggle(ids, value) {
            setSelected(prev => {
              const next = new Set(prev);
              for (const taskId of ids) value ? next.add(taskId) : next.delete(taskId);
              return next;
            });
          }
          useEffect(() => { void run('scan'); }, []);
          async function run(action, force = false) {
            if (operation.current) return;
            const ctrl = new AbortController();
            operation.current = ctrl;
            setBusy(action); setError(''); setNotice('');
            let readableIds = [];
            if (action === 'scan') { peek.current?.abort(); setPreview(null); }
            try {
              const batch = action === 'import' || action === 'export';
                const destination = action !== 'import' ? {} : explicitMerge ? { workspaceId: target, mergeSessionId, ...(!deduplicate && peers.length ? { peerSessionIds: peers, copyTitle: copyTitle.trim() } : {}) } : { ...(mode === 'existing' ? { workspaceId: target } : { mode, groupConflict }), taskConflict: taskConflict === 'merge' ? 'merge' : 'rename' };
              const payload = action === 'import' && deduplicate
                ? { action: 'merge-existing', workspaceId: target, mergeSessionId, peerSessionIds: peers }
                : { action, generation: data?.generation, ...(batch ? { ids: queue.map(task => task.id), ...destination } : {}) };
              const value = action === 'scan' ? await loadCatalog(force) : await request(payload, ctrl.signal);
              if (ctrl.signal.aborted) return;
              if (action === 'scan') {
                setData(value);
                if (source && !value.sources.some(s => s.id === source && (s.count > 0 || s.status === 'unsupported'))) setSource('');
                const next = new Set(value.tasks.map(task => task.id));
                setSelected(prev => new Set([...prev].filter(id => next.has(id))));
                if (!value.workspaces.some(workspace => workspace.id === target)) setTarget('');
              } else if (action === 'workspaces') {
                cached = { ...(cached || data), workspaces: value.workspaces };
                setData(cached);
                if (!value.workspaces.some(workspace => workspace.id === target)) setTarget('');
              } else if (action === 'import') {
                const imported = new Set(value.items.filter(item => item.status !== 'failed').map(item => item.id));
                const rows = new Map();
                for (const item of value.items) {
                  const rowKey = item.sessionId && item.status !== 'failed' ? item.sessionId : item.id;
                  const prior = rows.get(rowKey);
                  if (prior) prior.sourceCount++;
                  else rows.set(rowKey, { ...item, title: item.title || byId.get(item.id)?.title || item.id, sourceCount: 1 });
                }
                setResults([...rows.values()]);
                readableIds = [...rows.values()].filter(item => item.sessionId && item.status !== 'failed').map(item => item.sessionId);
                setSelected(prev => new Set([...prev].filter(id => !imported.has(id))));
              } else if (action === 'export') {
                if (value.tasks.length) saveExport(value);
                setExportFailures(value.failed.map(id => byId.get(id)?.title || id));
                setNotice(value.tasks.length ? t('downloaded') : t('noDownload'));
              }
            } catch (err) { if (!ctrl.signal.aborted) setError(err.message); }
            finally {
              if (action === 'import') {
                try {
                  await ctx.sessions.refresh();
                  // A refresh already in flight may have started before the Host committed.
                  if (readableIds.some(id => !sessionListed(id))) await ctx.sessions.refresh();
                } catch { if (!ctrl.signal.aborted) setNotice(t('openFailed')); }
              }
              if (operation.current === ctrl) { operation.current = null; setBusy(''); }
            }
          }
          const sessionListed = id => Object.hasOwn(ctx.sessions.list.getSnapshot().byId, id);
          async function openImported(id) {
            if (openingId || busy) return;
            setOpeningId(id); setError('');
            try {
              if (!sessionListed(id)) await ctx.sessions.refresh();
              if (!sessionListed(id)) throw new Error('openFailed');
              ctx.uiWorkspace.openSession(id);
            } catch { setError('openFailed'); }
            finally { setOpeningId(''); }
          }
          async function inspectTask(task) {
            peek.current?.abort();
            if (preview?.id === task.id) { setPreview(null); return; }
            const ctrl = new AbortController();
            peek.current = ctrl;
            setPreview({ id: task.id, loading: true });
            try {
              const value = await request({ action: 'preview', generation: data.generation, id: task.id }, ctrl.signal);
              if (!ctrl.signal.aborted) setPreview({ id: task.id, ...value });
            } catch (err) { if (!ctrl.signal.aborted) setPreview({ id: task.id, error: err.message }); }
          }
          function renderTask(task) {
            const picked = selected.has(task.id);
            const title = task.title || task.id;
            const active = preview?.id === task.id;
            return h(React.Fragment, { key: task.id },
              h('div', { className: `ahb-task${picked ? ' ahb-picked' : ''}` },
                h('label', { className: 'ahb-check', title: t('taskCheck') }, h('input', { type: 'checkbox', 'aria-label': `${t('taskCheck')}: ${title}`, checked: picked, disabled: !!busy, onChange: ev => toggle([task.id], ev.target.checked) })),
                h('div', { className: 'ahb-itemtext' }, h('strong', { className: 'ahb-line', title }, title),
                  h('span', { className: 'ahb-muted ahb-line' }, [when(task.updatedAt), Number.isFinite(task.messageCount) ? `${task.messageCount} ${t('msg')}` : '', fileSize(task.bytes), task.truncated ? t('truncated') : ''].filter(Boolean).join(' · ')), h('span', { className: 'ahb-metric ahb-mobilemetric', title: t('approximate') }, metric(task))),
                h('span', { className: 'ahb-metric ahb-desktopmetric', title: t('approximate') }, metric(task)),
                btn(active ? 'close' : 'preview', { className: 'ahb-plain', disabled: !!busy, 'aria-expanded': active, onClick: () => inspectTask(task) })),
              active ? h('section', { className: 'ahb-preview', 'aria-label': t('transcript') },
                preview.loading ? h('p', { role: 'status' }, t('previewing')) : preview.error ? h('p', { role: 'alert', className: 'ahb-error' }, errorLabel(preview.error)) : h(React.Fragment, null,
                  preview.truncated ? h('p', { className: 'ahb-muted' }, t('clipped')) : null,
                  h('div', { className: 'ahb-text', tabIndex: 0 }, preview.messages.length ? preview.messages.map((m, j) => h('article', { key: j }, h('strong', null, t(m.role)), h('p', null, m.text))) : t('empty-transcript')))) : null);
          }
          function renderGroup(group, i) {
            const checked = group.tasks.filter(task => selected.has(task.id)).length;
            const expanded = openGroups[group.key] ?? i === 0;
            const limit = limits[group.key] || 60;
            const filtering = query.trim().length > 0;
            const groupAction = t(filtering ? 'groupFiltered' : 'groupCheck');
            return h('section', { className: 'ahb-group', key: group.key },
              h('div', { className: 'ahb-grouprow' },
                h('label', { className: 'ahb-check', title: groupAction }, h('input', {
                  type: 'checkbox', 'aria-label': `${groupAction}: ${group.title || t('noGroup')}`, checked: checked === group.tasks.length,
                  ref: el => checkedGroup(el, checked > 0 && checked < group.tasks.length), disabled: !!busy,
                  onChange: ev => {
                     const check = ev.target.checked;
                     if (check) setGroupSelections(prev => new Set([...prev, group.key]));
                     toggle(group.tasks.map(task => task.id), check);
                   },
                })),
                btn('', { className: 'ahb-plain ahb-disclose', 'aria-expanded': expanded, onClick: () => setOpen(prev => ({ ...prev, [group.key]: !expanded })) }, [
                  h('span', { key: 'toggle' }, icon('chevron', { transform: expanded ? 'rotate(90deg)' : 'none' })),
                  h('span', { key: 'label', className: 'ahb-itemtext' }, h('strong', { className: 'ahb-line' }, group.title || t('noGroup')),
                    h('span', { className: 'ahb-muted ahb-line', title: group.cwd }, [sourceName(group.source), group.cwd].filter(Boolean).join(' · '))),
                  h('span', { key: 'count', className: 'ahb-metric' }, filtering ? `${group.tasks.length}/${totals.get(group.key)} ${t('matching')}` : checked ? `${checked}/${group.tasks.length}` : group.tasks.length),
                ])),
              expanded ? h('div', null, group.tasks.slice(0, limit).map(renderTask), group.tasks.length > limit ? h('div', { className: 'ahb-pad' }, btn('more', { onClick: () => setLimits(prev => ({ ...prev, [group.key]: limit + 60 })) })) : null) : null);
          }
          function renderQueuedTask(task, nested = false) {
            return h('div', { className: 'ahb-item', key: task.id },
              h('div', { className: 'ahb-itemtext' }, h('strong', { className: 'ahb-line', title: task.title }, task.title),
                h('span', { className: 'ahb-muted ahb-line' }, [!nested && sourceName(task.source), !nested && task.group, when(task.updatedAt), metric(task)].filter(Boolean).join(' · '))),
              removeQueued(task.title, [task.id]));
          }
          function removeQueued(title, ids) {
            return btn('remove', { className: 'ahb-plain', disabled: !!busy, 'aria-label': `${t('remove')}: ${title}`, title: t('remove'), onClick: () => { toggle(ids, false); queueHeading.current?.focus(); } }, icon('close'));
          }
          const queueBuckets = new Map();
          for (const task of queue) {
            const groupKey = groupKeyFor(task);
            if (!queueBuckets.has(groupKey)) queueBuckets.set(groupKey, []);
            queueBuckets.get(groupKey).push(task);
          }
          const queueRows = [...queueBuckets].flatMap(([groupKey, tasks]) => {
            if (!groupSelections.has(groupKey)) return tasks.map(task => renderQueuedTask(task));
            const { source: origin, group, cwd } = tasks[0];
            const title = group || t('noGroup');
            const detail = [sourceName(origin), `${tasks.length} ${t('picked')}`, cwd].filter(Boolean).join(' · ');
            return [h('div', { key: groupKey, className: 'ahb-queuegroup' },
              h('details', null, h('summary', null, icon('folder'), h('span', { className: 'ahb-itemtext' }, h('strong', { className: 'ahb-line', title }, title), h('span', { className: 'ahb-muted ahb-line', title: detail }, detail))),
                tasks.map(task => renderQueuedTask(task, true))), removeQueued([title, cwd].filter(Boolean).join(' — '), tasks.map(task => task.id)))];
          });
          const note = data?.sources.find(s => s.id === source);
          const over = queue.length > (data?.maxBatch ?? 500);
          return h('section', { className: 'ahb', 'aria-label': t('title') }, h('style', null, css), h('div', { className: 'ahb-inner' },
            h('header', { className: 'ahb-head' }, h('div', null, h('h1', null, t('title')), h('p', { className: 'ahb-muted' }, t('intro'))),
              h('div', { className: 'ahb-scan' }, btn(busy === 'scan' ? 'scanning' : data ? 'rescan' : 'scan', { disabled: !!busy, className: 'ahb-primary', onClick: () => run('scan', true) }),
                data?.scannedAt ? h('span', { className: 'ahb-metric' }, `${t('scanned')} · ${new Date(data.scannedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`) : null)),
            h('p', { className: 'ahb-privacy ahb-muted' }, icon('local'), t('privacy')),
            h('div', { className: 'ahb-grid' },
              h('section', { className: 'ahb-col', 'aria-label': t('inbox'), 'aria-busy': busy === 'scan' },
                h('div', { className: 'ahb-pad ahb-stack' }, h('div', { className: 'ahb-bar' }, h('h2', null, t('inbox')), data ? h('span', { className: 'ahb-metric' }, data.tasks.length) : null),
                  data ? h(React.Fragment, null,
                    h('nav', { className: 'ahb-tabs', 'aria-label': t('projects') }, btn('', { 'aria-pressed': source === '', onClick: () => setSource('') }, h('span', null, t('all'), badge(data.tasks.length))),
                      sources.map(s => btn('', { key: s.id, title: s.note || t(s.status), 'aria-pressed': source === s.id, onClick: () => setSource(s.id) }, h('span', null, s.name, badge(s.count))))),
                    h('p', { className: 'ahb-muted' }, t('discovered')),
                    h('input', { type: 'search', 'aria-label': t('search'), placeholder: t('search'), value: query, onChange: ev => setQuery(ev.target.value) })) : null),
                note ? h('p', { className: 'ahb-detail ahb-muted' }, note.note || t(note.status)) : null,
                h('div', { className: 'ahb-list' }, groups.length ? (source ? groups.map(renderGroup) : sources.flatMap(s => { const own = groups.filter(g => g.source === s.id); return own.length ? [h('section', { key: s.id, 'aria-label': s.name }, h('h3', { className: 'ahb-pad' }, s.name, badge(s.count), s.status === 'partial' ? h('span', { className: 'ahb-muted', title: t('partial') }, ' · ', t('truncated')) : null), own.map(renderGroup))] : []; })) : h('div', { className: 'ahb-pad ahb-muted', role: 'status' }, t(busy === 'scan' ? 'scanning' : !data ? 'first' : sources.find(s => s.id === source)?.status === 'unsupported' ? 'unsupported' : data.tasks.length ? 'noMatch' : 'empty')))),
              h('aside', { className: 'ahb-col ahb-queue', 'aria-label': t('queue') },
                h('div', { className: 'ahb-pad ahb-stack' }, h('div', { className: 'ahb-qhead' }, h('h2', { ref: queueHeading, tabIndex: -1 }, t('queue')), queue.length ? btn('clear', { className: 'ahb-plain', disabled: !!busy, onClick: () => { setSelected(new Set()); queueHeading.current?.focus(); } }) : null),
                  h('p', { className: 'ahb-muted', 'aria-live': 'polite' }, queue.length ? `${queue.length} ${t('picked')} · ≈${number.format(queue.reduce((sum, task) => sum + (task.tokens || 0), 0))} tok` : t('noSelection'))),
                queue.length ? h('div', { className: 'ahb-queue-list' }, queueRows) : null,
                h('div', { className: 'ahb-foot' },
                  h('fieldset', { className: 'ahb-destination' }, h('legend', null, t('destination')),
                    h('div', { className: 'ahb-modes' }, ['existing', 'independent'].map(m => h('label', { key: m }, h('input', { type: 'radio', name: 'ahb-destination', checked: mode === m, disabled: !!busy, onChange: () => setMode(m) }), t(m === 'existing' ? 'existingMode' : m)))),
                    mode === 'existing' ? h(React.Fragment, null,
                      h('select', { value: target, 'aria-label': t('choose'), disabled: !!busy || !data?.workspaces.length, onChange: ev => setTarget(ev.target.value) },
                        h('option', { value: '' }, t('choose')), data?.workspaces.map(w => h('option', { key: w.id, value: w.id }, `${w.title} — ${w.path}`))),
                      h('p', { className: 'ahb-muted' }, t(data && !data.workspaces.length ? 'noWorkspace' : 'destNote')),
                      data ? btn('refreshWorkspace', { disabled: !!busy, className: 'ahb-plain ahb-refresh', onClick: () => run('workspaces') }) : null
                    ) : h('p', { className: 'ahb-muted' }, t('independentNote')),
                    h('div', { className: 'ahb-conflicts' },
                      mode === 'independent' ? h('label', { className: 'ahb-stack' }, h('strong', null, t('groupConflict')), h('select', { value: groupConflict, disabled: !!busy, onChange: ev => setGroupConflict(ev.target.value) }, h('option', { value: 'rename' }, t('renameGroup')), h('option', { value: 'merge' }, t('mergeGroup')))) : null,
                       h('label', { className: 'ahb-stack' }, h('strong', null, t('taskHandling')), h('select', { value: explicitMerge ? taskConflict : taskConflict === 'merge' ? 'merge' : 'rename', disabled: !!busy, onChange: ev => { setPeers([]); setTaskConflict(ev.target.value); } }, h('option', { value: 'rename' }, t('renameTask')), h('option', { value: 'merge' }, t('mergeTask')), mode === 'existing' ? h('option', { value: 'selected' }, t('mergeSpecific')) : null, mode === 'existing' ? h('option', { value: 'deduplicate' }, t('mergeExisting')) : null))),
                    explicitMerge && target ? h('div', { className: 'ahb-stack' },
                       h('select', { 'aria-label': t(deduplicate ? 'baseSession' : 'chooseSession'), value: mergeSessionId, disabled: !!busy || mergeTargets?.workspaceId !== target || !mergeTargets.sessions?.length, onChange: ev => { setPeers([]); setMergeSessionId(ev.target.value); } },
                         h('option', { value: '' }, t(deduplicate ? 'baseSession' : 'chooseSession')), mergeTargets?.workspaceId === target ? mergeTargets.sessions?.map(session => h('option', { key: session.id, value: session.id }, deduplicate || mergeTargets.sessions.some(other => other.id !== session.id && other.title === session.title) ? `${session.title} · ${session.id.slice(-8)}` : session.title)) : null),
                      mergeTargets?.workspaceId !== target ? h('p', { role: 'status', className: 'ahb-muted' }, t('loadingTargets')) : mergeTargets.error ? h(React.Fragment, null,
                        h('p', { role: 'alert', className: 'ahb-error' }, Object.hasOwn(words, mergeTargets.error) ? errorLabel(mergeTargets.error) : t('targetLoadFailed')),
                        btn('reloadTargets', { onClick: () => reloadTargets(n => n + 1) })) : !mergeTargets.sessions?.length ? h('p', { className: 'ahb-muted' }, t('emptyTargets')) : null) : null,
                     h('p', { className: 'ahb-muted' }, t(deduplicate ? 'peerNote' : explicitMerge ? 'mergeNote' : taskConflict === 'merge' ? 'sameTitleNote' : 'renameNote')),
                      explicitMerge && mergeSessionId && mergeTargets?.workspaceId === target && (deduplicate || mergeTargets.sessions?.length > 1) ? h(React.Fragment, null,
                        !deduplicate ? h('p', { className: 'ahb-muted' }, t('mixedNote')) : null,
                        !deduplicate ? h('input', { 'aria-label': t('copyTitle'), placeholder: t('copyTitle'), value: copyTitle, disabled: !!busy, onChange: ev => setCopyTitle(ev.target.value) }) : null,
                        h('div', { style: { maxHeight: 140, overflowY: 'auto' }, className: 'ahb-stack' }, mergeTargets.sessions?.filter(session => session.id !== mergeSessionId).map(session =>
                        h('label', { key: session.id }, h('input', { type: 'checkbox', checked: peers.includes(session.id), disabled: !!busy || (peers.length >= 10 && !peers.includes(session.id)), onChange: ev => setPeers(ev.target.checked ? [...peers, session.id] : peers.filter(id => id !== session.id)) }), ` ${session.title} · ${session.id.slice(-8)}`)))) : null),
                    h('div', { className: 'ahb-actions' }, btn('export', { disabled: !!busy || !queue.length || over, onClick: () => run('export') }), btn(deduplicate ? 'mergeExisting' : 'import', { className: 'ahb-primary', disabled: !!busy || (mode === 'existing' && !target) || (explicitMerge && (!mergeSessionId || mergeTargets?.workspaceId !== target)) || (deduplicate ? !peers.length : !queue.length || over || (explicitMerge && peers.length > 0 && !copyTitle.trim())), onClick: () => run('import') })),
                  over ? h('p', { className: 'ahb-error', role: 'alert' }, `${t('batch')} (${data.maxBatch})`) : null,
                  h('p', { className: 'ahb-muted' }, t('limits'), ' ', t('approximate'), data ? ` · ${t('cap')}: ${data.maxBatch}` : ''),
                  exportFailures.length ? h('details', { className: 'ahb-error' }, h('summary', null, `${t('exportSkipped')}: ${exportFailures.length}`), h('ul', null, exportFailures.map((name, i) => h('li', { key: i }, name)))) : null,
                   h('p', { role: 'status', className: 'ahb-status' }, busy === 'import' ? t(deduplicate ? 'creatingCopy' : 'importing') : busy === 'export' ? t('exporting') : notice),
                  error ? h('p', { role: 'alert', className: 'ahb-error ahb-status' }, errorLabel(error)) : null),
                results.length ? h('section', { className: 'ahb-results', 'aria-label': t('results') }, h('h3', { 'aria-live': 'polite' }, `${t('results')} · ${['imported', 'merged', 'existing', 'failed'].map(status => `${t(status)} ${results.filter(row => row.status === status).length}`).join(' · ')}`), results.map(item => h('div', { className: 'ahb-item', key: item.id },
                   h('div', { className: 'ahb-itemtext' }, h('strong', { className: 'ahb-line', title: item.title }, item.title), h('span', { className: item.reason ? 'ahb-error' : 'ahb-muted' }, [t(item.status), item.workspaceTitle, item.sourceCount > 1 ? `${item.sourceCount} ${t('mergedSelection')}` : '', item.duplicatesRemoved ? `${item.duplicatesRemoved} ${t('removedDuplicates')}` : '', item.truncated ? t('truncated') : '', item.reason ? errorLabel(item.reason) : ''].filter(Boolean).join(' · '))),
                  item.sessionId ? btn(openingId === item.sessionId ? 'opening' : 'open', { disabled: !!busy || !!openingId, 'aria-label': `${t('open')}: ${item.title}`, onClick: () => openImported(item.sessionId) }) : null))) : null))));
        }
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name: 'sidebar.footer.action', id: key, order: 10, label: () => t('title') }, Open));
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key }, Panel));
      },
    };
  },
});
