const ICON_CHECK_12 =
  '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="m5.5 8.2 1.7 1.7 3.3-3.5"/></svg>';

const ICON_ALERT_12 =
  '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.25 14 13H2L8 2.25Z"/><path d="M8 6.25v3M8 11.25h.01"/></svg>';

const ICON_DIFF_12 =
  '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4.5 2.5 8l3 3.5M10.5 4.5 13.5 8l-3 3.5"/></svg>';

const ICON_COPY_12 =
  '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5"/><path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/></svg>';

const ICON_PASS_12 =
  '<svg class="term-check-ico is-pass" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.25 6.3 4.75 8.8 9.75 3.5"/></svg>';

const ICON_FAIL_12 =
  '<svg class="term-check-ico is-fail" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>';

const PRESET_SHORT_LABELS = {
  "token-bucket-race": "Token Bucket Race",
  "cron-next-tick": "Cron Next-Tick",
  "weighted-job-dp": "Weighted Job DP",
  "mini-sql-3vl": "Mini SQL Engine",
  "dag-async-scheduler": "Async DAG Scheduler",
};

const state = {
  presets: [],
  strategies: [],
  activePresetId: null,
  currentRace: null,
  activeDiffLaneId: null,
  diffMode: "split",
  modalDiffMode: "split",
  modalLaneId: null,
  eventSource: null,
  pollTimer: null,
  activeVms: 0,
  forkClientStartMs: null,
  timerRaf: null,
  demoMode: false,
  rawLogLanes: new Set(),
};

const els = {
  runtimePill: document.getElementById("runtime-pill"),
  runtimeDot: document.getElementById("runtime-dot"),
  runtimeLabel: document.getElementById("runtime-label"),
  historyCountBadge: document.getElementById("history-count-badge"),
  btnThemeToggle: document.getElementById("btn-theme-toggle"),
  btnHistoryJump: document.getElementById("btn-history-jump"),

  kpiBootMs: document.getElementById("kpi-boot-ms"),
  kpiBaseId: document.getElementById("kpi-base-id"),
  kpiSeedSub: document.getElementById("kpi-seed-sub"),
  kpiForkHeading: document.getElementById("kpi-fork-heading"),
  kpiForkMode: document.getElementById("kpi-fork-mode"),
  kpiForkMs: document.getElementById("kpi-fork-ms"),
  kpiForkSub: document.getElementById("kpi-fork-sub"),
  btnTimingDrawer: document.getElementById("btn-timing-drawer"),
  kpiActiveVms: document.getElementById("kpi-active-vms"),
  kpiVmBadge: document.getElementById("kpi-vm-badge"),
  kpiCleanupSub: document.getElementById("kpi-cleanup-sub"),
  kpiWinnerName: document.getElementById("kpi-winner-name"),
  kpiWinAttempt: document.getElementById("kpi-win-attempt"),
  kpiWinnerSub: document.getElementById("kpi-winner-sub"),

  presetBar: document.getElementById("preset-bar"),
  presetDescription: document.getElementById("preset-description"),
  raceForm: document.getElementById("race-form"),
  inputTitle: document.getElementById("input-title"),
  selectLanguage: document.getElementById("select-language"),
  inputForkCount: document.getElementById("input-fork-count"),
  forkCountSeg: document.getElementById("fork-count-seg"),
  btnLaunch: document.getElementById("btn-launch"),
  btnLaunchLabel: document.getElementById("btn-launch-label"),
  formError: document.getElementById("form-error"),
  editorGrid: document.getElementById("editor-grid"),
  btnToggleEditors: document.getElementById("btn-toggle-editors"),
  btnToggleEditorsLabel: document.getElementById("btn-toggle-editors-label"),
  btnResetPreset: document.getElementById("btn-reset-preset"),
  sourceFilenameLabel: document.getElementById("source-filename-label"),
  testFilenameLabel: document.getElementById("test-filename-label"),
  sourceLinesLabel: document.getElementById("source-lines-label"),
  testLinesLabel: document.getElementById("test-lines-label"),
  inputSource: document.getElementById("input-source"),
  inputTest: document.getElementById("input-test"),

  pitHeading: document.getElementById("pit-heading"),
  pitRaceTitle: document.getElementById("pit-race-title"),
  raceStatusBanner: document.getElementById("race-status-banner"),
  raceStatusText: document.getElementById("race-status-text"),
  raceErrorBanner: document.getElementById("race-error-banner"),
  laneGrid: document.getElementById("lane-grid"),
  btnExportMd: document.getElementById("btn-export-md"),
  btnExportJson: document.getElementById("btn-export-json"),

  diffSection: document.getElementById("diff-section"),
  diffLaneTabs: document.getElementById("diff-lane-tabs"),
  diffMetaStrip: document.getElementById("diff-meta-strip"),
  diffViewport: document.getElementById("diff-viewport"),
  btnCopyPatch: document.getElementById("btn-copy-patch"),
  btnOpenDiffModal: document.getElementById("btn-open-diff-modal"),

  statsStrip: document.getElementById("stats-strip"),
  strategyChart: document.getElementById("strategy-chart"),
  racesTbody: document.getElementById("races-tbody"),
  btnRefreshHistory: document.getElementById("btn-refresh-history"),

  diffDialog: document.getElementById("diff-dialog"),
  diffDialogEyebrow: document.getElementById("diff-dialog-eyebrow"),
  diffDialogTitle: document.getElementById("diff-dialog-title"),
  diffDialogBody: document.getElementById("diff-dialog-body"),
  btnModalCopy: document.getElementById("btn-modal-copy"),

  timingDialog: document.getElementById("timing-dialog"),
  timingDialogBody: document.getElementById("timing-dialog-body"),
  toast: document.getElementById("toast"),
};

// ---------------- Theme Toggle ----------------
function getStoredScheme() {
  try {
    const v = localStorage.getItem("color-scheme");
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
}

function applySchemeMeta(scheme) {
  const theme = scheme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", theme);
  }
}

function toggleColorScheme() {
  const rendered = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const target = rendered === "dark" ? "light" : "dark";
  try {
    localStorage.setItem("color-scheme", target);
  } catch {
    // ignore storage errors
  }
  applySchemeMeta(target);
}

window.addEventListener("storage", (event) => {
  if (event.key === "color-scheme") {
    applySchemeMeta(getStoredScheme());
  }
});

// ---------------- Dialog Light-Dismiss Fallback ----------------
function installDialogFallbacks() {
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.addEventListener("close", () => {
      dialog.returnValue = "";
    });
  }

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }
}

// ---------------- Formatting & Utilities ----------------
function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatMs(ms) {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) return "--";
  const num = Number(ms);
  if (num < 100) return `${num.toFixed(1)} ms`;
  if (num < 1000) return `${Math.round(num)} ms`;
  if (num < 10_000) return `${(num / 1000).toFixed(2)} s`;
  return `${(num / 1000).toFixed(1)} s`;
}

function formatKpiMsHtml(ms, { decimalsUnder100 = false } = {}) {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) {
    return `--<span class="kpi-unit"> ms</span>`;
  }
  const num = Number(ms);
  if (num >= 1000) {
    const val = num < 10_000 ? (num / 1000).toFixed(2) : (num / 1000).toFixed(1);
    return `${val}<span class="kpi-unit"> s</span>`;
  }
  const val = decimalsUnder100 && num < 100 ? num.toFixed(1) : String(Math.round(num));
  return `${val}<span class="kpi-unit"> ms</span>`;
}

function resolveSandboxCounts(race) {
  const observed = new Set();
  if (race?.base_sandbox_id) observed.add(race.base_sandbox_id);
  for (const lane of race?.lanes || []) {
    if (lane.sandbox_id) observed.add(lane.sandbox_id);
  }
  const minCompletedTotal =
    race?.status === "completed" && Array.isArray(race.lanes) && race.lanes.length > 0
      ? 1 + race.lanes.length
      : 0;
  const rawTotal = Number(race?.sandboxes_total || 0);
  const rawCleaned = Number(race?.sandboxes_cleaned || 0);
  const total = Math.max(rawTotal, observed.size, minCompletedTotal);
  const isTerminal = race?.status === "completed" || race?.status === "failed";
  const cleaned =
    isTerminal && (rawTotal === 0 || rawCleaned >= rawTotal)
      ? Math.max(rawCleaned, total)
      : Math.min(rawCleaned, total);
  return { total, cleaned };
}

function formatShortSandbox(id) {
  if (!id) return "Pending";
  return id.length > 18 ? `${id.slice(0, 10)}…${id.slice(-4)}` : id;
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

async function copyText(text, label = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast("Clipboard unavailable");
  }
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------------- Health & Initial Data Load ----------------
async function fetchHealth() {
  try {
    const res = await fetch("./healthz", { cache: "no-store" });
    const data = await res.json();
    state.demoMode = Boolean(data.demo_mode);
    state.activeVms = Number(data.active_vms ?? 0);

    if (data.demo_mode) {
      els.runtimePill.dataset.tone = "warning";
      els.runtimeDot.className = "b3-live-dot is-warn";
      els.runtimeLabel.textContent = "Demo mode";
    } else if (data.ok) {
      els.runtimePill.dataset.tone = "quiet";
      els.runtimeDot.className = "b3-live-dot";
      els.runtimeLabel.textContent = "Sandbox ready";
    } else {
      els.runtimePill.dataset.tone = "error";
      els.runtimeDot.className = "b3-live-dot is-error";
      els.runtimeLabel.textContent = "Runtime degraded";
    }
  } catch {
    els.runtimePill.dataset.tone = "error";
    els.runtimeDot.className = "b3-live-dot is-error";
    els.runtimeLabel.textContent = "Disconnected";
  }
}

async function loadInitialData() {
  const [presetsRes, strategiesRes] = await Promise.all([
    fetch("./api/presets", { cache: "no-store" }),
    fetch("./api/strategies", { cache: "no-store" }),
  ]);
  const presetsJson = await presetsRes.json();
  const strategiesJson = await strategiesRes.json();

  state.presets = presetsJson.presets || [];
  state.strategies = strategiesJson.strategies || [];

  renderPresetBar();
  if (state.presets.length > 0) {
    selectPreset(state.presets[0].id);
  }
  renderIdleLanes();
  const races = await loadHistory();
  const latestCompleted = races.find((r) => r.status === "completed");
  if (latestCompleted && !state.currentRace) {
    setEditorsCollapsed(true);
    await loadRaceById(latestCompleted.id, { scroll: false });
  }
}

// ---------------- Presets & Editor Deck ----------------
function renderPresetBar() {
  els.presetBar.innerHTML = state.presets
    .map((p) => {
      const chipLabel = PRESET_SHORT_LABELS[p.id] || p.title;
      return `
      <button
        type="button"
        role="tab"
        class="preset-pill"
        data-preset-id="${escapeHtml(p.id)}"
        title="${escapeHtml(p.title)}"
        aria-selected="${p.id === state.activePresetId ? "true" : "false"}"
      >
        <span>${escapeHtml(chipLabel)}</span>
        <span class="lang-chip">${p.language === "python" ? "PY" : "JS"}</span>
      </button>
    `;
    })
    .join("");
}

function selectPreset(presetId) {
  const preset = state.presets.find((p) => p.id === presetId);
  if (!preset) return;
  state.activePresetId = preset.id;

  els.inputTitle.value = preset.title;
  els.selectLanguage.value = preset.language;
  els.inputSource.value = preset.source_code;
  els.inputTest.value = preset.test_code;
  els.presetDescription.textContent = `${preset.category} · ${preset.difficulty} — ${preset.description}`;

  updateEditorMeta();
  renderPresetBar();
  hideFormError();
}

function updateEditorMeta() {
  const isJs = els.selectLanguage.value === "javascript";
  els.sourceFilenameLabel.textContent = isJs ? "solution.mjs" : "solution.py";
  els.testFilenameLabel.textContent = isJs ? "test_solution.mjs" : "test_solution.py";

  const srcLines = els.inputSource.value ? els.inputSource.value.split("\n").length : 0;
  const testLines = els.inputTest.value ? els.inputTest.value.split("\n").length : 0;
  els.sourceLinesLabel.textContent = `${srcLines} lines`;
  els.testLinesLabel.textContent = `${testLines} lines`;
}

function setForkCount(count) {
  const normalized = [2, 3, 5].includes(Number(count)) ? Number(count) : 5;
  els.inputForkCount.value = String(normalized);
  for (const btn of els.forkCountSeg.querySelectorAll("button[data-fork-count]")) {
    const active = Number(btn.dataset.forkCount) === normalized;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  }
  updateForkCountUI();
}

function updateForkCountUI() {
  const count = Number(els.inputForkCount.value) || 5;
  els.btnLaunchLabel.textContent = `Launch ${count}× fork race`;
  if (!state.currentRace) {
    els.kpiForkHeading.textContent = `${count}× Firecracker fork`;
    els.pitHeading.textContent = `${count}-lane racing pit wall`;
    els.pitRaceTitle.textContent = "";
    renderIdleLanes();
  }
}

function showFormError(msg) {
  els.formError.textContent = msg;
  els.formError.hidden = false;
}

function hideFormError() {
  els.formError.hidden = true;
  els.formError.textContent = "";
}

function setEditorsCollapsed(collapsed) {
  els.editorGrid.hidden = collapsed;
  els.btnToggleEditors.setAttribute("aria-expanded", collapsed ? "false" : "true");
  els.btnToggleEditorsLabel.textContent = collapsed ? "Show editors" : "Hide editors";
}

// ---------------- Pit Wall Rendering ----------------
function renderIdleLanes() {
  const count = Number(els.inputForkCount.value) || 5;
  const strategies = state.strategies.slice(0, count);
  els.laneGrid.style.setProperty("--lanes", String(count));
  els.laneGrid.innerHTML = strategies
    .map(
      (s, i) => `
      <article class="lane-col">
        <div class="lane-head">
          <div class="lane-head-top">
            <span class="lane-num tabular-nums">Lane 0${i + 1} · T=${s.temperature}</span>
            <span class="b3-pill" data-tone="quiet">Standby</span>
          </div>
          <div class="lane-title" title="${escapeHtml(s.label)}">${escapeHtml(s.label)}</div>
          <div class="lane-sbx">
            <span class="lane-sbx-id">Awaiting fork</span>
            <span class="tabular-nums">Attempt 0/2</span>
          </div>
        </div>
        <div class="lane-metrics tabular-nums">
          <div class="lane-metric"><span class="lane-metric-k">Elapsed</span><span class="lane-metric-v">--</span></div>
          <div class="lane-metric"><span class="lane-metric-k">Infer</span><span class="lane-metric-v">--</span></div>
          <div class="lane-metric"><span class="lane-metric-k">Tests</span><span class="lane-metric-v">--</span></div>
        </div>
        <div class="lane-terminal"><div class="term-raw-list"><span class="term-line term-system">${escapeHtml(s.summary)}</span></div></div>
        <div class="lane-footer">
          <span class="mono-subtle">Ready</span>
          <div class="lane-actions">
            <button type="button" class="b3-btn b3-btn-raised" data-size="xs" disabled>${ICON_DIFF_12}<span>Diff</span></button>
          </div>
        </div>
      </article>
    `,
    )
    .join("");
}

function renderLanePill(lane) {
  if (lane.status === "passed") {
    if (lane.is_winner) {
      return `<span class="b3-pill" data-tone="brand">${ICON_CHECK_12}<span>P1 · ${escapeHtml(formatMs(lane.total_ms))}</span></span>`;
    }
    return `<span class="b3-pill" data-tone="success">${ICON_CHECK_12}<span>Passed</span></span>`;
  }
  if (lane.status === "failed") {
    return `<span class="b3-pill" data-tone="error">${ICON_ALERT_12}<span>Failed</span></span>`;
  }
  if (lane.status === "retrying") {
    return `<span class="b3-pill" data-tone="warning"><span class="b3-live-dot is-warn" aria-hidden="true"></span><span>Retry ${lane.attempt}/${lane.max_attempts}</span></span>`;
  }
  if (lane.status === "forked" || lane.status === "thinking" || lane.status === "testing") {
    const label = lane.status === "forked" ? "Forked" : lane.status === "thinking" ? "Thinking" : "Testing";
    return `<span class="b3-pill" data-tone="brand"><span class="b3-live-dot is-brand" aria-hidden="true"></span><span>${label}</span></span>`;
  }
  return `<span class="b3-pill" data-tone="quiet">Queued</span>`;
}

function formatTestDisplayName(rawName) {
  let clean = String(rawName || "").trim();
  // Strip redundant unittest `test_` prefix while preserving meaningful snake_case identifiers.
  if (/^test_[A-Za-z0-9_]/.test(clean)) {
    clean = clean.slice(5);
  }
  return clean || String(rawName || "").trim();
}

function coalesceLaneBlocks(lane) {
  const isPass = lane.status === "passed" || (lane.exit_code === 0 && lane.status !== "failed");
  const rawEntries = Array.isArray(lane.logs) ? lane.logs : [];
  const mergedBlocks = [];
  for (const entry of rawEntries) {
    const stream = String(entry.stream || "system");
    const text = String(entry.text ?? "").replaceAll("\r\n", "\n");
    const prev = mergedBlocks[mergedBlocks.length - 1];
    if (prev && prev.stream === stream && (stream === "stdout" || stream === "stderr")) {
      prev.text += text;
    } else {
      mergedBlocks.push({ stream, text });
    }
  }

  // Prefer the most recent attempt's test output once stdout/stderr begins streaming,
  // avoiding duplicated check rows across retry attempts while keeping full logs in Raw view.
  let activeBlocks = mergedBlocks;
  if (mergedBlocks.length > 0) {
    let lastAttemptStart = -1;
    for (let i = mergedBlocks.length - 1; i >= 0; i -= 1) {
      if (mergedBlocks[i].stream === "system" && /^Model responded in|^Attempt \d+/i.test(mergedBlocks[i].text.trim())) {
        lastAttemptStart = i;
        if (/^Model responded in/i.test(mergedBlocks[i].text.trim())) break;
      }
    }
    if (lastAttemptStart >= 0) {
      const slice = mergedBlocks.slice(lastAttemptStart).filter((b) => b.stream !== "system");
      if (slice.length > 0) activeBlocks = slice;
    }
  }

  const allRawLines = [];
  for (const block of mergedBlocks) {
    for (const rawLine of block.text.split("\n")) {
      const trimmed = rawLine.trim();
      if (!trimmed || /^[-=]{10,}$/.test(trimmed)) continue;
      allRawLines.push({ stream: block.stream, text: rawLine.trimEnd() });
    }
  }

  const activeLines = [];
  for (const block of activeBlocks) {
    for (const rawLine of block.text.split("\n")) {
      const trimmed = rawLine.trim();
      if (!trimmed || /^[-=]{10,}$/.test(trimmed)) continue;
      activeLines.push({ stream: block.stream, text: rawLine.trimEnd() });
    }
  }

  return { activeLines, allRawLines };
}

function parseLaneTestResults(lane, activeLines) {
  const checks = [];
  let durationText = null;
  let declaredTotal = null;
  let errorHint = null;

  for (const { text } of activeLines) {
    const trimmed = text.trim();
    if (!trimmed) continue;

    // 1. Python unittest -v: `test_foo (test_solution.TestCls.test_foo) ... ok` or `test_foo ... FAIL`
    const pyMatch =
      /^([A-Za-z_][A-Za-z0-9_.-]*)(?:\s+\(([^)]*)\))?\s+(?:\.{3}|·)\s*(ok|FAIL|ERROR|skipped(?:\s+.*)?)$/i.exec(
        trimmed,
      );
    if (pyMatch && (pyMatch[1].startsWith("test_") || pyMatch[2])) {
      const rawResult = pyMatch[3].toLowerCase();
      const status = rawResult === "ok" ? "pass" : rawResult.startsWith("skipped") ? "skip" : "fail";
      checks.push({
        status,
        name: formatTestDisplayName(pyMatch[1]),
        raw: trimmed,
      });
      continue;
    }

    // 2. Node --test spec output: `✔ test name (1.23ms)` or `✖ test name (1.23ms)`
    const nodeSpecMatch = /^([✔✓✖✕])\s+(.+?)(?:\s+\(([0-9.]+\s*(?:ms|s))\))?$/.exec(trimmed);
    if (nodeSpecMatch) {
      const mark = nodeSpecMatch[1];
      const status = mark === "✔" || mark === "✓" ? "pass" : "fail";
      checks.push({
        status,
        name: formatTestDisplayName(nodeSpecMatch[2]),
        raw: trimmed,
      });
      continue;
    }

    // 3. Node --test TAP output: `ok 1 - test name` / `not ok 2 - test name`
    const tapMatch = /^(ok|not ok)\s+\d+\s*-\s*(.+)$/i.exec(trimmed);
    if (tapMatch) {
      checks.push({
        status: tapMatch[1].toLowerCase() === "ok" ? "pass" : "fail",
        name: formatTestDisplayName(tapMatch[2]),
        raw: trimmed,
      });
      continue;
    }

    // 4. Python unittest summary: `Ran 4 tests in 0.002s`
    const ranMatch = /^Ran\s+(\d+)\s+tests?\s+in\s+([0-9.]+)\s*s\b/i.exec(trimmed);
    if (ranMatch) {
      declaredTotal = Number.parseInt(ranMatch[1], 10);
      durationText = `${ranMatch[2]} s`;
      continue;
    }

    // 5. Node --test duration summary: `# duration_ms 12.34` or `ℹ duration_ms 12.34`
    const nodeDurMatch = /^(?:ℹ|#)\s*duration_ms\s+([0-9.]+)/i.exec(trimmed);
    if (nodeDurMatch) {
      durationText = formatMs(Number.parseFloat(nodeDurMatch[1]));
      continue;
    }

    // Capture a concise assertion/error hint for failing lanes.
    if (!errorHint && /^(?:AssertionError|TypeError|ValueError|SyntaxError|ReferenceError|Error):/i.test(trimmed)) {
      errorHint = trimmed;
    }
  }

  const passedCount = checks.filter((c) => c.status === "pass").length;
  const failedCount = checks.filter((c) => c.status === "fail").length;
  if (!durationText && lane.exec_ms !== null && lane.exec_ms !== undefined) {
    durationText = formatMs(lane.exec_ms);
  }

  return {
    checks,
    passedCount,
    failedCount,
    declaredTotal,
    durationText,
    errorHint,
  };
}

function buildRawTerminalHtml(lane, rawLines, { showChecksToggle = false } = {}) {
  const isPass = lane.status === "passed" || (lane.exit_code === 0 && lane.status !== "failed");
  const isFail = lane.status === "failed" || (lane.exit_code !== null && lane.exit_code !== 0);

  if (rawLines.length === 0) {
    return `<div class="term-raw-list"><span class="term-line term-system">Waiting for microVM fork…</span></div>`;
  }

  const displayLines = showChecksToggle ? rawLines.slice(-24) : rawLines.slice(-8);
  const logMarkup = displayLines
    .map(({ stream, text }) => {
      const trimmed = text.trim();
      let extra = "";
      if (
        isPass &&
        (/^OK\b/.test(trimmed) ||
          /^Ran \d+ tests?/.test(trimmed) ||
          /(\.\.\.|·)\s*ok$/i.test(trimmed) ||
          /^✔|^# pass/i.test(trimmed))
      ) {
        extra = " is-ok-line";
      } else if (
        isFail &&
        (stream === "stderr" || /^(FAIL|ERROR|AssertionError|Traceback)/i.test(trimmed))
      ) {
        extra = " is-error-line";
      }
      return `<span class="term-line term-${escapeHtml(stream)}${extra}" title="${escapeHtml(text)}">${escapeHtml(text)}</span>`;
    })
    .join("");

  if (!showChecksToggle) {
    return `<div class="term-raw-list">${logMarkup}</div>`;
  }

  return `
    <div class="term-raw-list is-scrollable">${logMarkup}</div>
    <div class="term-summary-bar">
      <span class="term-summary-text">Raw output (${rawLines.length} lines)</span>
      <button
        type="button"
        class="term-raw-toggle"
        data-action="toggle-raw-logs"
        data-lane-id="${escapeHtml(lane.id)}"
        aria-pressed="true"
        title="Return to structured test checks"
      >Checks</button>
    </div>
  `;
}

function buildCompactTerminalHtml(lane) {
  const { activeLines, allRawLines } = coalesceLaneBlocks(lane);
  const parsed = parseLaneTestResults(lane, activeLines);
  const showRaw = state.rawLogLanes.has(lane.id);

  if (parsed.checks.length > 0 && showRaw) {
    return buildRawTerminalHtml(lane, allRawLines, { showChecksToggle: true });
  }

  if (parsed.checks.length > 0) {
    const checkRows = parsed.checks
      .map((chk) => {
        const isPassRow = chk.status === "pass";
        const rowCls = isPassRow ? "is-pass" : "is-fail";
        const icon = isPassRow ? ICON_PASS_12 : ICON_FAIL_12;
        return `
          <div class="term-check-row ${rowCls}" title="${escapeHtml(chk.raw)}">
            ${icon}
            <span class="term-check-name">${escapeHtml(chk.name)}</span>
          </div>
        `;
      })
      .join("");

    const errorRow =
      parsed.failedCount > 0 && parsed.errorHint
        ? `<div class="term-error-note" title="${escapeHtml(parsed.errorHint)}">${escapeHtml(parsed.errorHint)}</div>`
        : "";

    const summaryParts = [];
    if (parsed.failedCount > 0) {
      if (parsed.passedCount > 0) summaryParts.push(`${parsed.passedCount} passed`);
      summaryParts.push(`${parsed.failedCount} failed`);
    } else {
      const passTotal = parsed.declaredTotal && parsed.declaredTotal > parsed.passedCount ? parsed.declaredTotal : parsed.passedCount;
      summaryParts.push(`${passTotal} passed`);
    }
    if (parsed.durationText) {
      summaryParts.push(parsed.durationText);
    }
    const summaryTone = parsed.failedCount > 0 ? "is-fail" : "is-pass";

    return `
      <div class="term-checks">${checkRows}${errorRow}</div>
      <div class="term-summary-bar">
        <span class="term-summary-text ${summaryTone} tabular-nums">${escapeHtml(summaryParts.join(" · "))}</span>
        <button
          type="button"
          class="term-raw-toggle"
          data-action="toggle-raw-logs"
          data-lane-id="${escapeHtml(lane.id)}"
          aria-pressed="false"
          title="View raw sandbox test logs"
        >Raw</button>
      </div>
    `;
  }

  return buildRawTerminalHtml(lane, activeLines, { showChecksToggle: false });
}

function refreshLaneTerminal(lane) {
  const term = els.laneGrid.querySelector(`[data-lane-terminal="${CSS.escape(lane.id)}"]`);
  if (!term) return;
  const nearBottom = term.scrollHeight - term.scrollTop - term.clientHeight < 48;
  term.innerHTML = buildCompactTerminalHtml(lane);
  const scrollTarget = term.querySelector(".term-raw-list.is-scrollable") || term;
  if (nearBottom) {
    scrollTarget.scrollTop = scrollTarget.scrollHeight;
  }
}

function renderRace(race) {
  state.currentRace = race;
  els.laneGrid.style.setProperty("--lanes", String(race.fork_count));
  els.pitHeading.textContent = `${race.fork_count}-lane racing pit wall`;
  els.pitRaceTitle.textContent = race.title || "";

  // Top unified telemetry strip
  els.kpiBootMs.innerHTML = formatKpiMsHtml(race.boot_ms);
  els.kpiBaseId.textContent = race.base_sandbox_id ? formatShortSandbox(race.base_sandbox_id) : "Booting…";
  els.kpiSeedSub.textContent =
    race.seed_ms !== null
      ? `Seeded in ${formatMs(race.seed_ms)} · egress deny`
      : "1 base VM · egress deny";

  els.kpiForkHeading.textContent = `${race.fork_count}× Firecracker fork`;
  els.kpiForkMs.innerHTML = formatKpiMsHtml(race.fork_ms, { decimalsUnder100: true });

  if (race.fork_mode === "parallel_create") {
    els.kpiForkMode.textContent = "Parallel fallback";
    els.kpiForkMode.dataset.tone = "warning";
    els.kpiForkSub.textContent = "Parallel sandbox create";
  } else if (race.fork_mode === "demo") {
    els.kpiForkMode.textContent = "Demo fork";
    els.kpiForkMode.dataset.tone = "quiet";
    els.kpiForkSub.textContent = "Simulated COW fork";
  } else {
    els.kpiForkMode.textContent = "COW fork";
    els.kpiForkMode.dataset.tone = "brand";
    const coldSpeedup =
      race.boot_ms && race.fork_ms && race.fork_ms > 0 && race.boot_ms >= 200
        ? (race.boot_ms * race.fork_count) / race.fork_ms
        : null;
    els.kpiForkSub.textContent =
      coldSpeedup && coldSpeedup >= 1.5
        ? `${coldSpeedup.toFixed(1)}× faster than cold boots`
        : "Copy-on-write clone";
  }

  els.btnTimingDrawer.hidden = !(Array.isArray(race.fork_timing) && race.fork_timing.length > 0);

  const isRunning = race.status === "booting" || race.status === "forking" || race.status === "racing";
  const sandboxCounts = resolveSandboxCounts(race);
  els.kpiActiveVms.textContent = String(isRunning ? state.activeVms : 0);
  if (isRunning) {
    els.kpiVmBadge.textContent = `${sandboxCounts.total || state.activeVms} live`;
    els.kpiCleanupSub.textContent = "Isolated microVMs · zero egress";
  } else if (sandboxCounts.total > 0) {
    const orphans = Math.max(0, sandboxCounts.total - sandboxCounts.cleaned);
    els.kpiVmBadge.textContent = `${sandboxCounts.cleaned}/${sandboxCounts.total} torn down`;
    els.kpiCleanupSub.textContent = `Cleaned in ${formatMs(race.cleanup_ms)} · ${orphans} orphan${orphans === 1 ? "" : "s"}`;
  } else {
    els.kpiVmBadge.textContent = "Idle";
    els.kpiCleanupSub.textContent = "Automatic teardown";
  }

  if (race.winner_strategy) {
    els.kpiWinnerName.textContent = race.winner_strategy;
    const winLane = race.lanes.find((l) => l.id === race.winner_lane_id);
    els.kpiWinAttempt.textContent = winLane ? `Attempt ${winLane.attempt}/${winLane.max_attempts}` : "P1";
    els.kpiWinnerSub.textContent = `Solved in ${formatMs(race.winner_total_ms)} · tests ${formatMs(race.winner_exec_ms)}`;
  } else if (isRunning) {
    els.kpiWinnerName.textContent = "Racing…";
    els.kpiWinAttempt.textContent = "Live";
    els.kpiWinnerSub.textContent = "First lane with exit 0 wins";
  } else {
    els.kpiWinnerName.textContent = "No passing patch";
    els.kpiWinAttempt.textContent = "0 passed";
    els.kpiWinnerSub.textContent = "Inspect lane logs below";
  }

  // Pit Wall Status Pill — icons on static completed/failed states, dot ONLY while live running
  if (race.status === "completed") {
    const passed = race.lanes.filter((l) => l.status === "passed").length;
    els.raceStatusBanner.dataset.tone = "success";
    els.raceStatusBanner.innerHTML = `${ICON_CHECK_12}<span id="race-status-text">Finished · ${passed}/${race.fork_count} passed</span>`;
  } else if (race.status === "failed") {
    els.raceStatusBanner.dataset.tone = "error";
    els.raceStatusBanner.innerHTML = `${ICON_ALERT_12}<span id="race-status-text">Race failed</span>`;
  } else {
    const runMsg =
      race.status === "booting"
        ? "Booting base Firecracker VM…"
        : race.status === "forking"
          ? `Forking ${race.fork_count} microVMs…`
          : `Racing ${race.fork_count} parallel strategies…`;
    els.raceStatusBanner.dataset.tone = "brand";
    els.raceStatusBanner.innerHTML = `<span class="b3-live-dot is-brand" aria-hidden="true"></span><span id="race-status-text">${escapeHtml(runMsg)}</span>`;
  }

  if (race.error_message) {
    els.raceErrorBanner.textContent = race.error_message;
    els.raceErrorBanner.hidden = false;
  } else {
    els.raceErrorBanner.hidden = true;
  }

  els.btnExportMd.disabled = false;
  els.btnExportJson.disabled = false;

  // Render 5 lane cards with identical header height
  els.laneGrid.innerHTML = race.lanes.map((lane) => renderLaneCardHtml(lane)).join("");
  if (isRunning) {
    scrollActiveTerminals();
  }

  // Show diff workbench if any lane has candidate code
  const lanesWithCode = race.lanes.filter((l) => Boolean(l.candidate_code));
  if (lanesWithCode.length > 0) {
    if (!state.activeDiffLaneId || !lanesWithCode.some((l) => l.id === state.activeDiffLaneId)) {
      state.activeDiffLaneId = race.winner_lane_id || lanesWithCode[0].id;
    }
    renderDiffSection(race);
  } else {
    els.diffSection.hidden = true;
  }

  if (isRunning) {
    startElapsedLoop();
  } else {
    stopElapsedLoop();
  }
}

function renderLaneCardHtml(lane) {
  const classes = ["lane-col", lane.is_winner ? "is-winner" : ""].filter(Boolean).join(" ");
  const isPass = lane.status === "passed" || (lane.exit_code === 0 && lane.status !== "failed");
  const isFail = lane.status === "failed" || (lane.exit_code !== null && lane.exit_code !== 0);
  const termToneClass = isFail ? " is-fail-output" : isPass ? " is-pass-output" : "";

  const elapsedVal =
    lane.total_ms !== null
      ? formatMs(lane.total_ms)
      : lane.started_at
        ? formatMs(Math.max(0, Date.now() - Date.parse(lane.started_at)))
        : "--";

  const hasPatch = Boolean(lane.candidate_code);

  return `
    <article class="${classes}" data-lane-id="${escapeHtml(lane.id)}">
      <div class="lane-head">
        <div class="lane-head-top">
          <span class="lane-num tabular-nums">Lane 0${lane.lane_index + 1} · T=${lane.temperature}</span>
          ${renderLanePill(lane)}
        </div>
        <div class="lane-title" title="${escapeHtml(lane.strategy_label)}">${escapeHtml(lane.strategy_label)}</div>
        <div class="lane-sbx">
          <span class="lane-sbx-id" title="${escapeHtml(lane.sandbox_id || "")}">${escapeHtml(formatShortSandbox(lane.sandbox_id))}</span>
          <span class="tabular-nums">Attempt ${lane.attempt}/${lane.max_attempts}</span>
        </div>
      </div>

      <div class="lane-metrics tabular-nums">
        <div class="lane-metric">
          <span class="lane-metric-k">Elapsed</span>
          <span class="lane-metric-v" data-lane-elapsed="${escapeHtml(lane.id)}">${escapeHtml(elapsedVal)}</span>
        </div>
        <div class="lane-metric">
          <span class="lane-metric-k">Infer</span>
          <span class="lane-metric-v">${escapeHtml(formatMs(lane.infer_ms))}</span>
        </div>
        <div class="lane-metric">
          <span class="lane-metric-k">Tests</span>
          <span class="lane-metric-v">${escapeHtml(formatMs(lane.exec_ms))}</span>
        </div>
      </div>

      <div class="lane-terminal${termToneClass}" data-lane-terminal="${escapeHtml(lane.id)}">${buildCompactTerminalHtml(lane)}</div>

      <div class="lane-footer">
        <span class="diff-stat-chip tabular-nums">
          ${
            hasPatch
              ? `<span class="stat-add">+${lane.diff_additions}</span><span class="stat-del">-${lane.diff_deletions}</span>`
              : `<span class="mono-subtle">No patch yet</span>`
          }
        </span>
        <div class="lane-actions">
          <button type="button" class="b3-btn b3-btn-raised" data-size="xs" data-action="inspect-lane" data-lane-id="${escapeHtml(lane.id)}" ${hasPatch ? "" : "disabled"}>
            ${ICON_DIFF_12}<span>Diff</span>
          </button>
          <button type="button" class="b3-btn b3-btn-raised" data-size="xs" data-action="copy-lane" data-lane-id="${escapeHtml(lane.id)}" ${hasPatch ? "" : "disabled"}>
            ${ICON_COPY_12}<span>Copy</span>
          </button>
        </div>
      </div>
    </article>
  `;
}

function appendLogDomOnly(laneId, _entry) {
  const lane = state.currentRace?.lanes?.find((l) => l.id === laneId);
  if (lane) {
    refreshLaneTerminal(lane);
  }
}

function scrollActiveTerminals() {
  for (const term of els.laneGrid.querySelectorAll(".lane-terminal")) {
    term.scrollTop = term.scrollHeight;
  }
}

function startElapsedLoop() {
  if (state.timerRaf !== null) return;
  const tick = () => {
    const race = state.currentRace;
    if (!race || (race.status !== "booting" && race.status !== "forking" && race.status !== "racing")) {
      stopElapsedLoop();
      return;
    }
    const now = Date.now();
    for (const lane of race.lanes) {
      if (lane.total_ms === null && lane.started_at) {
        const el = els.laneGrid.querySelector(`[data-lane-elapsed="${CSS.escape(lane.id)}"]`);
        if (el) {
          el.textContent = formatMs(Math.max(0, now - Date.parse(lane.started_at)));
        }
      }
    }
    state.timerRaf = requestAnimationFrame(tick);
  };
  state.timerRaf = requestAnimationFrame(tick);
}

function stopElapsedLoop() {
  if (state.timerRaf !== null) {
    cancelAnimationFrame(state.timerRaf);
    state.timerRaf = null;
  }
}

// ---------------- Diff Rendering ----------------
function renderDiffSection(race) {
  els.diffSection.hidden = false;
  const lanesWithCode = race.lanes.filter((l) => Boolean(l.candidate_code));
  els.diffLaneTabs.innerHTML = lanesWithCode
    .map((lane) => {
      const selected = lane.id === state.activeDiffLaneId;
      const badge = lane.is_winner ? "P1" : lane.status === "passed" ? "Pass" : "Fail";
      return `
        <button
          type="button"
          role="tab"
          class="diff-tab"
          data-diff-lane-id="${escapeHtml(lane.id)}"
          aria-selected="${selected ? "true" : "false"}"
        >
          <span>L0${lane.lane_index + 1} ${escapeHtml(lane.strategy_short)}</span>
          <span class="tab-badge">${badge}</span>
        </button>
      `;
    })
    .join("");

  const activeLane = lanesWithCode.find((l) => l.id === state.activeDiffLaneId) || lanesWithCode[0];
  if (!activeLane) return;

  els.diffMetaStrip.innerHTML = `
    <span><strong>${escapeHtml(activeLane.strategy_label)}</strong></span>
    <span>Exit code <strong>${activeLane.exit_code ?? "--"}</strong></span>
    <span>Total <strong>${formatMs(activeLane.total_ms)}</strong></span>
    <span>Tests <strong>${formatMs(activeLane.exec_ms)}</strong></span>
    <span>Delta <strong class="stat-add">+${activeLane.diff_additions}</strong> / <strong class="stat-del">-${activeLane.diff_deletions}</strong></span>
  `;

  els.diffViewport.innerHTML = buildDiffMarkup(race.source_code, activeLane, state.diffMode);
}

function buildDiffMarkup(originalSource, lane, mode) {
  if (mode === "source") {
    const lines = String(lane.candidate_code || "").split("\n");
    const rows = lines
      .map((line, idx) => `<tr><td class="diff-lineno">${idx + 1}</td><td>${escapeHtml(line)}</td></tr>`)
      .join("");
    return `<table class="diff-table"><tbody>${rows}</tbody></table>`;
  }

  if (mode === "unified") {
    const lines = String(lane.diff_text || "").split("\n");
    const rows = lines
      .map((line, idx) => {
        let cls = "";
        if (line.startsWith("@@")) cls = "diff-row-hunk";
        else if (line.startsWith("+") && !line.startsWith("+++")) cls = "diff-row-add";
        else if (line.startsWith("-") && !line.startsWith("---")) cls = "diff-row-del";
        return `<tr class="${cls}"><td class="diff-lineno">${idx + 1}</td><td>${escapeHtml(line)}</td></tr>`;
      })
      .join("");
    return `<table class="diff-table"><tbody>${rows}</tbody></table>`;
  }

  const beforeLines = String(originalSource || "").replace(/\r\n/g, "\n").split("\n");
  const afterLines = String(lane.candidate_code || "").replace(/\r\n/g, "\n").split("\n");
  const delSet = new Set();
  const addSet = new Set();
  let oldLine = 0;
  let newLine = 0;

  for (const line of String(lane.diff_text || "").split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldLine = Number.parseInt(hunk[1], 10);
      newLine = Number.parseInt(hunk[2], 10);
      continue;
    }
    if (line.startsWith("---") || line.startsWith("+++") || !oldLine) continue;
    if (line.startsWith("-")) {
      delSet.add(oldLine);
      oldLine += 1;
    } else if (line.startsWith("+")) {
      addSet.add(newLine);
      newLine += 1;
    } else {
      oldLine += 1;
      newLine += 1;
    }
  }

  const leftRows = beforeLines
    .map((line, idx) => {
      const no = idx + 1;
      const cls = delSet.has(no) ? "diff-row-del" : "";
      return `<tr class="${cls}"><td class="diff-lineno">${no}</td><td>${escapeHtml(line)}</td></tr>`;
    })
    .join("");

  const rightRows = afterLines
    .map((line, idx) => {
      const no = idx + 1;
      const cls = addSet.has(no) ? "diff-row-add" : "";
      return `<tr class="${cls}"><td class="diff-lineno">${no}</td><td>${escapeHtml(line)}</td></tr>`;
    })
    .join("");

  return `
    <div class="split-diff-grid">
      <div class="split-pane">
        <div class="split-pane-head">Original source (${beforeLines.length} lines)</div>
        <table class="diff-table"><tbody>${leftRows}</tbody></table>
      </div>
      <div class="split-pane">
        <div class="split-pane-head">${escapeHtml(lane.strategy_label)} patch (${afterLines.length} lines)</div>
        <table class="diff-table"><tbody>${rightRows}</tbody></table>
      </div>
    </div>
  `;
}

function openDiffDialog(laneId) {
  const race = state.currentRace;
  if (!race) return;
  const lane = race.lanes.find((l) => l.id === laneId);
  if (!lane || !lane.candidate_code) return;

  state.modalLaneId = lane.id;
  els.diffDialogEyebrow.textContent = `Lane 0${lane.lane_index + 1} · ${lane.is_winner ? "P1 winner" : lane.status}`;
  els.diffDialogTitle.textContent = `${lane.strategy_label} — ${race.title}`;
  renderModalDiffBody();
  els.diffDialog.showModal();
}

function renderModalDiffBody() {
  const race = state.currentRace;
  if (!race || !state.modalLaneId) return;
  const lane = race.lanes.find((l) => l.id === state.modalLaneId);
  if (!lane) return;
  els.diffDialogBody.innerHTML = `<div class="diff-viewport" style="max-height:none">${buildDiffMarkup(
    race.source_code,
    lane,
    state.modalDiffMode,
  )}</div>`;
}

function openTimingDialog() {
  const race = state.currentRace;
  if (!race || !race.fork_timing || race.fork_timing.length === 0) return;
  const maxDur = Math.max(...race.fork_timing.map((p) => p.dur_ms), 1);

  els.timingDialogBody.innerHTML = `
    <p class="preset-description" style="margin-bottom:14px">
      HTTP <code>Server-Timing</code> phases reported during <code>POST /v1/sandboxes/${escapeHtml(
        formatShortSandbox(race.base_sandbox_id),
      )}/fork</code> (${race.fork_count}× microVMs).
    </p>
    <div class="timing-list tabular-nums">
      ${race.fork_timing
        .map((phase) => {
          const pct = Math.max(2, Math.min(100, (phase.dur_ms / maxDur) * 100));
          return `
            <div class="timing-row">
              <div class="timing-row-top">
                <span class="mono">${escapeHtml(phase.name)}</span>
                <strong>${phase.dur_ms.toFixed(2)} ms</strong>
              </div>
              <div class="timing-bar-bg">
                <div class="timing-bar-fill" style="width:${pct}%"></div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
  els.timingDialog.showModal();
}

// ---------------- Launching & Streaming a Live Race ----------------
function closeActiveStream() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

async function launchRace(event) {
  event?.preventDefault();
  hideFormError();

  const title = els.inputTitle.value.trim();
  const language = els.selectLanguage.value;
  const fork_count = Number(els.inputForkCount.value);
  const source_code = els.inputSource.value;
  const test_code = els.inputTest.value;

  if (!source_code.trim() || !test_code.trim()) {
    showFormError("Both source code and unit test suite are required.");
    return;
  }

  closeActiveStream();
  els.btnLaunch.disabled = true;
  els.btnLaunchLabel.textContent = "Launching…";

  try {
    const res = await fetch("./api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: title || "Custom Speculative Race",
        preset_id: state.activePresetId,
        language,
        source_code,
        test_code,
        fork_count,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      showFormError(data.detail || data.error || `Request failed (${res.status})`);
      return;
    }

    setEditorsCollapsed(true);
    state.activeDiffLaneId = null;
    state.rawLogLanes.clear();
    renderRace(data.race);
    attachRaceStream(data.race.id);
    document.getElementById("pit-wall")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showFormError(err instanceof Error ? err.message : "Failed to launch race");
  } finally {
    els.btnLaunch.disabled = false;
    updateForkCountUI();
  }
}

function attachRaceStream(raceId) {
  closeActiveStream();
  const es = new EventSource(`./api/races/${encodeURIComponent(raceId)}/stream`);
  state.eventSource = es;

  const parseData = (e) => {
    try {
      return JSON.parse(e.data);
    } catch {
      return null;
    }
  };

  es.addEventListener("snapshot", (e) => {
    const ev = parseData(e);
    if (!ev?.payload?.race) return;
    state.activeVms = Number(ev.payload.active_vms ?? 0);
    renderRace(ev.payload.race);
  });

  es.addEventListener("race.started", (e) => {
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.activeVms = Number(ev.payload.active_vms ?? 0);
    renderRace(state.currentRace);
  });

  es.addEventListener("race.base_ready", (e) => {
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.activeVms = Number(ev.payload.active_vms ?? 1);
    state.currentRace.status = "forking";
    state.currentRace.base_sandbox_id = ev.payload.base_sandbox_id;
    state.currentRace.boot_ms = ev.payload.boot_ms;
    state.currentRace.seed_ms = ev.payload.seed_ms;
    renderRace(state.currentRace);
  });

  es.addEventListener("race.forked", (e) => {
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.activeVms = Number(ev.payload.active_vms ?? state.currentRace.fork_count + 1);
    state.currentRace.status = "racing";
    state.currentRace.fork_ms = ev.payload.fork_ms;
    state.currentRace.fork_mode = ev.payload.fork_mode;
    state.currentRace.fork_timing = ev.payload.fork_timing || [];
    state.currentRace.fork_fallback_reason = ev.payload.fork_fallback_reason || null;
    const nowIso = ev.ts || new Date().toISOString();
    for (const assign of ev.payload.lanes || []) {
      const lane = state.currentRace.lanes.find((l) => l.id === assign.lane_id);
      if (lane) {
        lane.sandbox_id = assign.sandbox_id;
        lane.status = "forked";
        lane.started_at = nowIso;
      }
    }
    renderRace(state.currentRace);
  });

  es.addEventListener("lane.status", (e) => {
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    const lane = state.currentRace.lanes.find((l) => l.id === ev.payload.lane_id);
    if (!lane) return;
    Object.assign(lane, {
      status: ev.payload.status,
      attempt: ev.payload.attempt,
      infer_ms: ev.payload.infer_ms,
      exec_ms: ev.payload.exec_ms,
      total_ms: ev.payload.total_ms,
      exit_code: ev.payload.exit_code,
      diff_additions: ev.payload.diff_additions ?? lane.diff_additions,
      diff_deletions: ev.payload.diff_deletions ?? lane.diff_deletions,
      is_winner: Boolean(ev.payload.is_winner),
      error_message: ev.payload.error_message ?? lane.error_message,
    });
    if (lane.is_winner) {
      state.currentRace.winner_lane_id = lane.id;
      state.currentRace.winner_strategy = lane.strategy_label;
      state.currentRace.winner_total_ms = lane.total_ms;
      state.currentRace.winner_exec_ms = lane.exec_ms;
    }
    renderRace(state.currentRace);
  });

  es.addEventListener("lane.log", (e) => {
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    const lane = state.currentRace.lanes.find((l) => l.id === ev.payload.lane_id);
    if (!lane || !ev.payload.entry) return;
    lane.logs.push(ev.payload.entry);
    appendLogDomOnly(lane.id, ev.payload.entry);
  });

  es.addEventListener("lane.completed", (e) => {
    const ev = parseData(e);
    if (!ev?.payload?.lane || !state.currentRace) return;
    const idx = state.currentRace.lanes.findIndex((l) => l.id === ev.payload.lane.id);
    if (idx >= 0) {
      state.currentRace.lanes[idx] = ev.payload.lane;
      if (ev.payload.lane.is_winner) {
        state.currentRace.winner_lane_id = ev.payload.lane.id;
        state.currentRace.winner_strategy = ev.payload.lane.strategy_label;
        state.currentRace.winner_total_ms = ev.payload.lane.total_ms;
        state.currentRace.winner_exec_ms = ev.payload.lane.exec_ms;
        state.activeDiffLaneId = ev.payload.lane.id;
      }
      renderRace(state.currentRace);
    }
  });

  es.addEventListener("race.error", (e) => {
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.currentRace.error_message = ev.payload.error || "Race failed";
    renderRace(state.currentRace);
  });

  es.addEventListener("race.finished", (e) => {
    const ev = parseData(e);
    closeActiveStream();
    if (ev?.payload?.race) {
      state.activeVms = Number(ev.payload.active_vms ?? 0);
      renderRace(ev.payload.race);
    }
    void loadHistory();
  });

  es.onerror = () => {
    if (state.currentRace && (state.currentRace.status === "completed" || state.currentRace.status === "failed")) {
      closeActiveStream();
    }
  };

  state.pollTimer = setInterval(async () => {
    try {
      const res = await fetch(`./api/races/${encodeURIComponent(raceId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.race) return;
      if (data.race.winner_lane_id && !state.activeDiffLaneId) {
        state.activeDiffLaneId = data.race.winner_lane_id;
      }
      renderRace(data.race);
      if (data.race.status === "completed" || data.race.status === "failed") {
        closeActiveStream();
        void loadHistory();
      }
    } catch {
      // ignore transient poll failures
    }
  }, 450);
}

// ---------------- History & Strategy Leaderboard ----------------
async function loadHistory() {
  try {
    const res = await fetch("./api/races?limit=30", { cache: "no-store" });
    const data = await res.json();
    const races = data.races || [];
    const stats = data.stats || {};

    els.historyCountBadge.textContent = String(stats.total_races ?? races.length);
    renderStats(stats);
    renderStrategyChart(stats.strategies || []);
    renderHistoryTable(races);
    return races;
  } catch {
    return [];
  }
}

function renderStats(stats) {
  els.statsStrip.innerHTML = `
    <div class="stat-mini">
      <span class="b3-label">Avg base boot</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.avg_boot_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="b3-label">Avg 5× fork</span>
      <span class="stat-mini-val is-accent">${escapeHtml(formatMs(stats.avg_fork_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="b3-label">Fastest fork</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.fastest_fork_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="b3-label">Fastest win</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.fastest_pass_ms))}</span>
    </div>
  `;
}

function renderStrategyChart(rows) {
  if (!rows.length) {
    els.strategyChart.innerHTML =
      '<p class="preset-description">Run a race to populate per-strategy win rates and solve latencies.</p>';
    return;
  }

  els.strategyChart.innerHTML = rows
    .map((row) => {
      const winPct = Math.max(0, Math.min(100, Number(row.win_rate || 0)));
      const passPct = Math.max(0, Math.min(100, Number(row.pass_rate || 0)));
      return `
        <div class="chart-row">
          <div class="chart-row-head">
            <strong>${escapeHtml(row.strategy_label)}</strong>
            <span class="b3-label tabular-nums">
              ${row.wins}W / ${row.passes}P of ${row.races} (${winPct}% win · avg ${escapeHtml(formatMs(row.avg_total_ms))})
            </span>
          </div>
          <svg class="chart-bar-svg" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(row.strategy_label)} win rate ${winPct} percent">
            <rect x="0" y="0" width="100" height="6" rx="2" fill="var(--app-tbg)" />
            <rect x="0" y="0" width="${passPct}" height="6" rx="2" fill="var(--hp4-data-mass)" opacity="0.35" />
            <rect x="0" y="0" width="${winPct}" height="6" rx="2" fill="var(--hp4-accent)" />
          </svg>
        </div>
      `;
    })
    .join("");
}

function renderHistoryTable(races) {
  if (!races.length) {
    els.racesTbody.innerHTML =
      '<tr><td colspan="7" class="empty-cell">No races recorded yet. Launch a 5× fork race above.</td></tr>';
    return;
  }

  els.racesTbody.innerHTML = races
    .map((r) => {
      const selected = state.currentRace?.id === r.id ? "is-selected" : "";
      const winnerLabel = r.winner_strategy
        ? `${r.winner_strategy} (${formatMs(r.winner_total_ms)})`
        : r.status === "failed"
          ? "No pass"
          : r.status;
      return `
        <tr class="${selected}" data-race-id="${escapeHtml(r.id)}">
          <th scope="row" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}</th>
          <td class="mono-subtle">${r.language === "python" ? "Python" : "Node"}</td>
          <td class="tabular-nums">${escapeHtml(formatMs(r.boot_ms))}</td>
          <td class="tabular-nums" style="color:var(--hp4-accent-text);font-weight:600">${escapeHtml(formatMs(r.fork_ms))}</td>
          <td>${escapeHtml(winnerLabel)}</td>
          <td class="tabular-nums">${r.passed_count}/${r.fork_count}</td>
          <td>
            <div class="row-actions">
              <button type="button" class="b3-btn b3-btn-raised" data-size="xs" data-action="load-race" data-race-id="${escapeHtml(r.id)}">Replay</button>
              <button type="button" class="b3-btn b3-btn-danger-quiet row-del-btn" data-size="xs" data-action="delete-race" data-race-id="${escapeHtml(r.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function loadRaceById(raceId, options = {}) {
  const shouldScroll = options.scroll !== false;
  closeActiveStream();
  try {
    const res = await fetch(`./api/races/${encodeURIComponent(raceId)}`, { cache: "no-store" });
    if (!res.ok) {
      showToast("Could not load race");
      return;
    }
    const data = await res.json();
    state.activeDiffLaneId = data.race.winner_lane_id || null;
    state.rawLogLanes.clear();
    renderRace(data.race);
    if (["booting", "forking", "racing"].includes(data.race.status)) {
      attachRaceStream(data.race.id);
    }
    if (shouldScroll) {
      document.getElementById("pit-wall")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch {
    showToast("Failed to fetch race details");
  }
}

async function deleteRaceById(raceId) {
  try {
    const res = await fetch(`./api/races/${encodeURIComponent(raceId)}`, { method: "DELETE" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.detail || "Could not delete race");
      return;
    }
    if (state.currentRace?.id === raceId) {
      state.currentRace = null;
      els.diffSection.hidden = true;
      updateForkCountUI();
    }
    showToast("Race deleted");
    await loadHistory();
  } catch {
    showToast("Delete failed");
  }
}

// ---------------- Export Helpers ----------------
function exportRaceMarkdown() {
  const race = state.currentRace;
  if (!race) return;
  const winLane = race.lanes.find((l) => l.id === race.winner_lane_id);
  const sandboxCounts = resolveSandboxCounts(race);
  const lines = [
    `# B3IQ Fork Arena Report — ${race.title}`,
    "",
    `- Race ID: \`${race.id}\``,
    `- Model: \`${race.model}\``,
    `- Runtime: \`${race.language}\``,
    `- Base MicroVM Boot: **${formatMs(race.boot_ms)}**`,
    `- ${race.fork_count}× Firecracker Fork (${race.fork_mode}): **${formatMs(race.fork_ms)}**`,
    `- Teardown: ${sandboxCounts.cleaned}/${sandboxCounts.total} VMs cleaned in ${formatMs(race.cleanup_ms)}`,
    `- Winner: **${race.winner_strategy || "None"}** (${formatMs(race.winner_total_ms)})`,
    "",
    "## Lane Telemetry",
    "",
    "| Lane | Strategy | Status | Attempts | Infer | Tests | Total | Delta |",
    "| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
    ...race.lanes.map(
      (l) =>
        `| L0${l.lane_index + 1} | ${l.strategy_label} | ${l.is_winner ? "P1 PASS" : l.status.toUpperCase()} | ${l.attempt}/${l.max_attempts} | ${formatMs(l.infer_ms)} | ${formatMs(l.exec_ms)} | ${formatMs(l.total_ms)} | +${l.diff_additions}/-${l.diff_deletions} |`,
    ),
  ];

  if (winLane?.diff_text) {
    lines.push("", "## Winning Unified Diff", "", "```diff", winLane.diff_text.trimEnd(), "```");
  }
  downloadFile(`${race.id}-report.md`, `${lines.join("\n")}\n`, "text/markdown;charset=utf-8");
  showToast("Exported Markdown report");
}

function exportRaceJson() {
  const race = state.currentRace;
  if (!race) return;
  downloadFile(`${race.id}-trace.json`, JSON.stringify(race, null, 2), "application/json;charset=utf-8");
  showToast("Exported JSON telemetry");
}

// ---------------- Event Bindings ----------------
function bindEvents() {
  els.btnThemeToggle.addEventListener("click", toggleColorScheme);

  els.btnHistoryJump.addEventListener("click", () => {
    document.getElementById("history-section")?.scrollIntoView({ behavior: "smooth" });
  });

  els.presetBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset-id]");
    if (btn) selectPreset(btn.dataset.presetId);
  });

  els.selectLanguage.addEventListener("change", updateEditorMeta);
  els.inputSource.addEventListener("input", updateEditorMeta);
  els.inputTest.addEventListener("input", updateEditorMeta);

  els.forkCountSeg.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-fork-count]");
    if (btn) setForkCount(Number(btn.dataset.forkCount));
  });

  for (const editor of [els.inputSource, els.inputTest]) {
    editor.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const start = editor.selectionStart;
        const end = editor.selectionEnd;
        const indent = els.selectLanguage.value === "python" ? "    " : "  ";
        editor.value = editor.value.slice(0, start) + indent + editor.value.slice(end);
        editor.selectionStart = editor.selectionEnd = start + indent.length;
        updateEditorMeta();
      }
    });
  }

  els.btnToggleEditors.addEventListener("click", () => {
    setEditorsCollapsed(!els.editorGrid.hidden);
  });

  els.btnResetPreset.addEventListener("click", () => {
    if (state.activePresetId) {
      selectPreset(state.activePresetId);
      showToast("Preset code restored");
    }
  });

  els.raceForm.addEventListener("submit", launchRace);
  els.btnTimingDrawer.addEventListener("click", openTimingDialog);
  els.btnExportMd.addEventListener("click", exportRaceMarkdown);
  els.btnExportJson.addEventListener("click", exportRaceJson);
  els.btnRefreshHistory.addEventListener("click", () => void loadHistory());

  els.laneGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || !state.currentRace) return;
    const laneId = btn.dataset.laneId;
    const lane = state.currentRace.lanes.find((l) => l.id === laneId);
    if (!lane) return;
    if (btn.dataset.action === "inspect-lane") {
      state.activeDiffLaneId = lane.id;
      renderDiffSection(state.currentRace);
      openDiffDialog(lane.id);
    } else if (btn.dataset.action === "copy-lane" && lane.candidate_code) {
      void copyText(lane.candidate_code, `Copied ${lane.strategy_short} patch`);
    } else if (btn.dataset.action === "toggle-raw-logs") {
      if (state.rawLogLanes.has(lane.id)) {
        state.rawLogLanes.delete(lane.id);
      } else {
        state.rawLogLanes.add(lane.id);
      }
      refreshLaneTerminal(lane);
    }
  });

  els.diffLaneTabs.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-diff-lane-id]");
    if (!tab || !state.currentRace) return;
    state.activeDiffLaneId = tab.dataset.diffLaneId;
    renderDiffSection(state.currentRace);
  });

  for (const btn of document.querySelectorAll("[data-diff-mode]")) {
    btn.addEventListener("click", () => {
      state.diffMode = btn.dataset.diffMode;
      for (const b of document.querySelectorAll("[data-diff-mode]")) {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (state.currentRace) renderDiffSection(state.currentRace);
    });
  }

  for (const btn of document.querySelectorAll("[data-modal-diff-mode]")) {
    btn.addEventListener("click", () => {
      state.modalDiffMode = btn.dataset.modalDiffMode;
      for (const b of document.querySelectorAll("[data-modal-diff-mode]")) {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      }
      renderModalDiffBody();
    });
  }

  els.btnCopyPatch.addEventListener("click", () => {
    const lane = state.currentRace?.lanes.find((l) => l.id === state.activeDiffLaneId);
    if (lane?.candidate_code) void copyText(lane.candidate_code, "Patched source copied");
  });

  els.btnOpenDiffModal.addEventListener("click", () => {
    if (state.activeDiffLaneId) openDiffDialog(state.activeDiffLaneId);
  });

  els.btnModalCopy.addEventListener("click", () => {
    const lane = state.currentRace?.lanes.find((l) => l.id === state.modalLaneId);
    if (lane?.candidate_code) void copyText(lane.candidate_code, "Patched source copied");
  });

  els.racesTbody.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const raceId = btn.dataset.raceId;
    if (btn.dataset.action === "load-race") {
      void loadRaceById(raceId);
    } else if (btn.dataset.action === "delete-race") {
      void deleteRaceById(raceId);
    }
  });

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !els.btnLaunch.disabled) {
      e.preventDefault();
      void launchRace();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (
      e.key.toLowerCase() === "h" &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      tag !== "INPUT" &&
      tag !== "TEXTAREA" &&
      tag !== "SELECT"
    ) {
      document.getElementById("history-section")?.scrollIntoView({ behavior: "smooth" });
    }
  });
}

// ---------------- Bootstrap ----------------
installDialogFallbacks();
bindEvents();
setForkCount(5);
void fetchHealth();
void loadInitialData();
