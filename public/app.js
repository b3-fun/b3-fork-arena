B3UI.mount();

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
  "token-bucket-race": "Token Bucket",
  "cron-next-tick": "Cron Next-Tick",
  "weighted-job-dp": "Job DP",
  "mini-sql-3vl": "Mini SQL",
  "dag-async-scheduler": "Async DAG",
};

const LANE_STATUS_RANK = {
  queued: 0,
  forked: 1,
  thinking: 2,
  applying: 3,
  testing: 4,
  retrying: 5,
  passed: 6,
  failed: 6,
  error: 6,
};

const state = {
  presets: [],
  solver: "strategy",
  harnesses: [],
  goals: [],
  forkCount: 2,
  strategies: [],
  activePresetId: null,
  currentRace: null,
  activeDiffLaneId: null,
  diffMode: "unified",
  selectedAttempt: "latest",
  compareFirst: true,
  modalDiffMode: "split",
  modalLaneId: null,
  modalAttempt: "latest",
  eventSource: null,
  sseConnected: false,
  sseFallbackStartTimer: null,
  pollTimer: null,
  isLaunching: false,
  healthStatus: "ready",
  activeVms: 0,
  timerRaf: null,
  demoMode: false,
};

const els = {
  brief: document.getElementById("repair-brief"),
  runtimePill: document.getElementById("runtime-pill"),
  runtimeDot: document.getElementById("runtime-dot"),
  runtimeLabel: document.getElementById("runtime-label"),
  historyCountBadge: document.getElementById("history-count-badge"),
  btnThemeToggle: document.getElementById("btn-theme-toggle"),
  btnHistoryJump: document.getElementById("btn-history-jump"),

  kpiBootMs: document.getElementById("kpi-boot-ms"),
  kpiSeedSub: document.getElementById("kpi-seed-sub"),
  kpiForkHeading: document.getElementById("kpi-fork-heading"),
  kpiForkMs: document.getElementById("kpi-fork-ms"),
  kpiForkSub: document.getElementById("kpi-fork-sub"),
  kpiWinnerName: document.getElementById("kpi-winner-name"),
  kpiWinnerSub: document.getElementById("kpi-winner-sub"),
  kpiPassRate: document.getElementById("kpi-pass-rate"),
  kpiCleanupSub: document.getElementById("kpi-cleanup-sub"),

  presetBar: document.getElementById("preset-bar"),
  presetDescription: document.getElementById("preset-description"),
  raceForm: document.getElementById("race-form"),
  inputTitle: document.getElementById("input-title"),
  selectLanguage: document.getElementById("select-language"),
  forkCountSeg: document.getElementById("fork-count-seg"),
  btnLaunch: document.getElementById("btn-launch"),
  btnLaunchLabel: document.getElementById("btn-launch-label"),
  formError: document.getElementById("form-error"),
  editorDrawer: document.getElementById("editor-drawer"),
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
  raceFallbackBanner: document.getElementById("race-fallback-banner"),
  raceErrorBanner: document.getElementById("race-error-banner"),
  laneGrid: document.getElementById("lane-grid"),
  btnNewRace: document.getElementById("btn-new-race"),
  exportMenu: document.getElementById("export-menu"),
  btnExportMd: document.getElementById("btn-export-md"),
  btnExportJson: document.getElementById("btn-export-json"),
  btnTimingDrawer: document.getElementById("btn-timing-drawer"),
  btnHistoryTiming: document.getElementById("btn-history-timing"),

  diffSection: document.getElementById("diff-section"),
  raceSummary: document.getElementById("race-summary"),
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
  attemptPicker: document.getElementById("attempt-picker"),
  diffDialogMeta: document.getElementById("diff-dialog-meta"),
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

function closeMenus() {
  for (const menu of document.querySelectorAll("details.b3-menu[open]")) {
    menu.removeAttribute("open");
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
  // Observed IDs establish a minimum. A completed race alone cannot prove cleanup.
  const total = Math.max(Number(race?.sandboxes_total || 0), observed.size);
  const cleaned = Math.min(Number(race?.sandboxes_cleaned || 0), total);
  return { total, cleaned };
}

function isRaceActive(race) {
  return Boolean(race && ["queued", "booting", "forking", "racing", "running"].includes(race.status));
}

function syncRuntimePill() {
  if (state.healthStatus === "offline") {
    els.runtimePill.dataset.tone = "error";
    els.runtimeLabel.textContent = "Offline";
    return;
  }
  if (state.healthStatus === "degraded") {
    els.runtimePill.dataset.tone = "error";
    els.runtimeLabel.textContent = "Degraded";
    return;
  }
  const race = state.currentRace;
  if (race ? simulated(race) : state.demoMode) {
    els.runtimePill.dataset.tone = "warning";
    els.runtimeLabel.textContent = "Simulation";
    return;
  }
  if (isRaceActive(race)) {
    els.runtimePill.dataset.tone = "brand";
    els.runtimeLabel.textContent = "Racing…";
    return;
  }
  if (race && (race.status === "failed" || race.status === "error")) {
    els.runtimePill.dataset.tone = "error";
    els.runtimeLabel.textContent = "Race failed";
    return;
  }
  els.runtimePill.dataset.tone = "live";
  els.runtimeLabel.textContent = "Ready";
}

function chooseSolver(solver) {
  const managed = solver === "harness" && state.harnesses.length >= 2;
  state.solver = managed ? "harness" : "strategy";
  document.getElementById("solver-switch").hidden = !state.harnesses.length;
  for (const btn of document.querySelectorAll("[data-solver]")) {
    const active = btn.dataset.solver === state.solver;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
  document.querySelector('[data-fork-count="5"]').hidden = managed;
  const third = document.querySelector('[data-fork-count="3"]');
  els.forkCountSeg.hidden = managed && state.harnesses.length === 2;
  third.textContent = managed ? "+ Codex" : "3";
  third.title = managed ? "Experimental. Codex may stop before tests." : "Three strategies";
  document.querySelector('[data-fork-count="2"]').textContent = managed ? "Duo" : "2";
  hideFormError();
  setForkCount(managed ? 2 : state.forkCount);
}

function editedChallenge() {
  const preset = state.presets.find(p => p.id === state.activePresetId);
  return preset && (preset.title !== els.inputTitle.value || preset.language !== els.selectLanguage.value ||
    preset.source_code !== els.inputSource.value || preset.test_code !== els.inputTest.value);
}

function updateBrief() {
  const managed = state.solver === "harness";
  const count = state.forkCount;
  const hint = document.getElementById("brief-hint");
  const brief = els.brief.value.trim();
  const goals = state.goals.filter(([pattern]) => new RegExp(pattern,"i").test(brief)).slice(0,4).map(([,goal]) => goal);
  const agents = state.harnesses.slice(0, count).map(h => h.label).join(" vs ");
  document.getElementById("arena-heading").textContent = managed ? "Race coding agents" : "Race repair strategies";
  document.getElementById("lineup").textContent = managed
    ? agents+" · First to pass the same tests wins"
    : state.harnesses.length ? "Try a quick fix or switch to Harnesses for OpenCode vs Claude Code." : "One model, different approaches. First to pass the same tests wins.";
  hint.textContent = state.demoMode ? "Sample patches and outcomes. Code and goals are not run."
    : !managed ? "Source, tests and brief are public. Remove secrets."
    : editedChallenge() ? "Edited challenge. Reset or choose Strategies."
    : brief ? (goals.length ? "Goals sent · "+goals.join(" · ") : "No matching goal. Try “minimal diff” or use Strategies.")
    : "Built-in challenges only. Agents receive matching goals.";
  els.brief.disabled = state.demoMode;
  document.getElementById("brief-row").hidden = state.demoMode;
  document.getElementById("race-cost").textContent = state.demoMode ? "Offline"
    : managed && count === 3 ? "Uses credits · Experimental Codex may stop before tests."
    : managed ? "Uses credits · Up to 130s per lane." : "Uses credits · One retry per lane";
}

function syncLaunchControls() {
  updateBrief();
  const count = state.forkCount;
  const active = state.isLaunching || isRaceActive(state.currentRace);
  els.btnLaunch.disabled = active || !state.activePresetId;
  if (state.isLaunching) {
    els.btnLaunchLabel.textContent = "Launching…";
  } else if (isRaceActive(state.currentRace)) {
    els.btnLaunchLabel.textContent = "Racing…";
  } else {
    els.btnLaunchLabel.textContent = state.demoMode ? `Simulate ${count} lanes` : `Race ${count} ${state.solver === "harness" ? "agents" : "strategies"}`;
  }
  if (els.btnNewRace) {
    els.btnNewRace.hidden = !state.currentRace || isRaceActive(state.currentRace);
  }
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
    const data = await res.json().catch(() => null);
    if (!data) {
      state.healthStatus = "offline";
      syncRuntimePill();
      return;
    }
    state.demoMode = Boolean(data.demo_mode);
    syncLaunchControls();
    state.activeVms = Number(data.active_vms ?? 0);

    if (res.ok && data.ok) {
      state.healthStatus = data.demo_mode ? "demo" : "ready";
    } else {
      state.healthStatus = "degraded";
    }
    syncRuntimePill();
  } catch {
    state.healthStatus = "offline";
    syncRuntimePill();
  }
}

async function loadInitialData() {
  // Fetch history without delaying the editor or enabling replay before presets exist.
  const history = fetch("./api/races?limit=30", { cache: "no-store" }).catch(() => null);
  try {
    const [presetsRes, strategiesRes] = await Promise.all([
      fetch("./api/presets", { cache: "no-store" }),
      fetch("./api/strategies", { cache: "no-store" }),
    ]);
    if (!presetsRes.ok || !strategiesRes.ok) {
      throw new Error(`Failed to load arena catalog (HTTP ${!presetsRes.ok ? presetsRes.status : strategiesRes.status})`);
    }
    const [presetsJson, strategiesJson] = await Promise.all([
      presetsRes.json(),
      strategiesRes.json(),
    ]);

    state.presets = presetsJson.presets || [];
    state.strategies = strategiesJson.strategies || [];
    state.harnesses = strategiesJson.harnesses || [];
    state.goals = strategiesJson.repair_goals || [];
    state.demoMode = strategiesJson.demo_mode === true;
    chooseSolver("strategy");

    renderPresetBar();
    if (state.presets.length > 0) {
      selectPreset(state.presets[0].id);
    }
    setEditorsCollapsed(true);
    renderIdleLanes();
    syncLaunchControls();
    const races = await loadHistory(history);
    const activeRemote = races.find((r) => isRaceActive(r));
    if (activeRemote && !state.currentRace) {
      await loadRaceById(activeRemote.id, { scroll: false });
    }
  } catch (err) {
    showFormError(err instanceof Error ? err.message : "Failed to initialize Fork Arena");
    showToast("Could not load presets");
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
  els.brief.placeholder = [
    "Add a goal, e.g. guard against clock rewind",
    "Add a goal, e.g. check leap years and Sunday aliases",
    "Add a goal, e.g. optimize for large overlapping intervals",
    "Add a goal, e.g. preserve SQL nulls and ordering",
    "Add a goal, e.g. detect cycles and handle retries",
  ][state.presets.indexOf(preset)] || "Add a repair goal";

  els.inputTitle.value = preset.title;
  els.selectLanguage.value = preset.language;
  els.inputSource.value = preset.source_code;
  els.inputTest.value = preset.test_code;
  const summary = `${preset.category} · ${preset.description}`;
  els.presetDescription.textContent = summary;
  els.presetDescription.title = summary;

  updateEditorMeta();
  if (!state.currentRace) renderIdleLanes();
  renderPresetBar();
  hideFormError();
}

function updateEditorMeta() {
  updateBrief();
  const isJs = els.selectLanguage.value === "javascript";
  els.sourceFilenameLabel.textContent = isJs ? "solution.mjs" : "solution.py";
  els.testFilenameLabel.textContent = isJs ? "test_solution.mjs" : "test_solution.py";

  const srcLines = els.inputSource.value ? els.inputSource.value.split("\n").length : 0;
  const testLines = els.inputTest.value ? els.inputTest.value.split("\n").length : 0;
  els.sourceLinesLabel.textContent = `${srcLines} lines`;
  els.testLinesLabel.textContent = `${testLines} lines`;
  if (!state.currentRace && els.laneGrid.querySelector(".start-grid")) renderLineup();
}

function setForkCount(count) {
  const normalized = state.solver === "harness" && count > state.harnesses.length ? 2 : [2, 3, 5].includes(Number(count)) ? Number(count) : 5;
  state.forkCount = normalized;
  for (const btn of els.forkCountSeg.querySelectorAll("button[data-fork-count]")) {
    const active = Number(btn.dataset.forkCount) === normalized;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  }
  updateForkCountUI();
}

function updateForkCountUI() {
  const count = state.forkCount;
  syncLaunchControls();
  if (!state.currentRace) {
    els.kpiForkHeading.textContent = `${count}× fork`;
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
  els.editorDrawer.hidden = collapsed;
  els.btnToggleEditors.setAttribute("aria-expanded", collapsed ? "false" : "true");
  els.btnToggleEditorsLabel.textContent = collapsed ? "Edit code" : "Hide code";
}

// ---------------- Racing Lanes Rendering ----------------
// A shared, rounded time scale keeps failed and successful runs comparable.
function raceScale(lanes) {
  const peak = Math.max(1, ...lanes.map(lane => lane.total_ms ?? 0));
  const unit = 10 ** Math.floor(Math.log10(peak / 4));
  return Math.ceil(peak / (4 * unit)) * 4 * unit;
}

function simulated(race) {
  return Boolean(race.demo_mode || race.fork_mode === "demo");
}

function executionLabel(race) {
  if (race.solver === "harness" && race.fork_mode === "fork") return "Managed harnesses · On-demand test forks";
  if (simulated(race)) return "Times and test results are simulated. Patches were not executed.";
  if (race.fork_mode === "parallel_create") return "Fallback · Separate VMs created in parallel";
  if (race.fork_mode === "sequential_reuse") return "Fallback · Tests ran sequentially in one VM. Times include waiting.";
  if (race.fork_mode === "fork" && race.fork_fallback_reason) return "Fallback · Copy-on-write forks in waves. Times include waiting.";
  return race.fork_mode === "fork" ? "Copy-on-write forks" : "Setup pending";
}

// The runner records each unsuccessful first attempt as a retry entry. Its exit
// code may remain on the lane if the next attempt fails before reaching tests.
function testAttempts(lane) {
  const retry = lane.logs?.find(entry => entry.stream === "retry");
  const second = lane.attempt > 1 || Boolean(retry);
  const first = !retry ? "Unknown" : /timed out/i.test(retry.text) ? "Timeout" : "Fail";
  let result = "Pending";
  if (lane.status === "passed") result = "Pass";
  else if (lane.status === "failed" || lane.status === "error") {
    if (/timed out|time limit reached/i.test(lane.error_message || "")) result = "Timeout";
    else if (/^Tests exited with code/i.test(lane.error_message || "")) result = "Fail";
    else result = "No result";
  }
  return second ? [first, result] : [result, null];
}

function attemptCell(result, label) {
  const value = result || "No retry";
  const symbol = result === "Pass" ? ICON_PASS_12 : result === "Fail" ? ICON_FAIL_12 :
    result === "Timeout" ? "T" : result === "No result" || result === "Unknown" ? "?" : "–";
  const tone = result === "Pass" ? "pass" : result === "Fail" ? "fail" : "other";
  return `<span class="attempt" role="img" data-result="${tone}" title="${label} · ${value}" aria-label="${label} · ${value}">${symbol}</span>`;
}

function testSummary(race) {
  let first = 0, retried = 0, failed = 0, unknown = 0;
  for (const lane of race.lanes) {
    const [a, b] = testAttempts(lane);
    if (a === "Pass") first++;
    else if (b === "Pass") retried++;
    else if ((b || a) === "Fail") failed++;
    else if (["No result", "Timeout"].includes(b || a)) unknown++;
  }
  return [
    first && `${first} passed first try`,
    retried && `${retried} passed on retry`,
    failed && `${failed} failed`,
    unknown && `${unknown} without a result`,
  ].filter(Boolean).join(" · ") || "Waiting for test results";
}

function renderSuite(race) {
  const box = document.getElementById("suite-evidence");
  const source = document.getElementById("suite-source");
  const button = document.getElementById("btn-suite");
  box.hidden = false;
  if (box.dataset.race !== race.id) {
    source.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.textContent = "View shared tests";
    box.dataset.race = race.id;
  }
  if (source.textContent !== race.test_code) source.textContent = race.test_code || "";
  button.disabled = !race.test_code;
  document.getElementById("suite-outcome").textContent = testSummary(race);
  const brief = document.getElementById("suite-brief");
  brief.hidden = !race.brief;
  brief.textContent = "Repair brief · "+race.brief;
}

function comparisonAxis(scale, managed = false) {
  const ticks = Array.from({ length: 5 }, (_, n) =>
    `<span>${n ? formatMs(scale * n / 4) : "0"}</span>`
  ).join("");
  return `<div class="comparison-axis" aria-hidden="true">
    <span>${managed ? "Harness" : "Strategy"}</span><span class="attempts"><span>First</span><span>Retry</span></span><div>${ticks}</div><span>Time</span><span>Result</span>
  </div>`;
}

// A local illustration only. It never creates a race, a history row, or an export.
let previewFrame = 0;
let previewActivity;
function stopPreview() {
  cancelAnimationFrame(previewFrame);
  previewActivity?.end("Replay stopped", { tone: "warning" });
  previewActivity = null;
}

function renderLineup() {
  const preset = state.presets.find(p => p.id === state.activePresetId);
  if (!preset) return;
  const count = state.forkCount;
  const managed = state.solver === "harness";
  const language = els.selectLanguage.value;
  const checks = els.inputTest.value.match(language === "python" ? /^\s*def test_/gm : /^test\(/gm)?.length;
  const racers = (managed ? state.harnesses : state.strategies).slice(0, count);
  const wire = `<svg class="wires" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    ${racers.map((_, i) => {
      const y = (i + .5) * 100 / count;
      const d = `M0 50 H19 C51 50 48 ${y} 77 ${y} H100`;
      return `<path d="${d}"/><path class="pulse" d="${d}"/>`;
    }).join("")}</svg>`;
  document.getElementById("pit-heading").textContent = "Starting grid";
  els.pitRaceTitle.textContent = "One retry on failing checks";
  document.getElementById("race-preview").textContent = "Preview a strategy race";
  els.laneGrid.innerHTML = `<div class="start-grid">
    <button type="button" data-see="source">${ICON_DIFF_12}<b>${escapeHtml(els.sourceFilenameLabel.textContent)}</b><small>View source</small></button>
    ${wire}
    <div class="racers">${racers.map((agent,i) => `
      <button type="button" data-see="${i}"><span class="lane-num">0${i+1}</span>${escapeHtml(agent.short_label || agent.label)}</button>`).join("")}</div>
    ${wire}
    <button type="button" data-see="tests">${ICON_CHECK_12}<b>${checks ? checks + (checks === 1 ? " test" : " tests") : "Checks"}</b><small>View checks</small></button>
    </div>
    <div id="grid-inspector" hidden><strong></strong><pre tabindex="0"></pre></div>`;
  const inspector = document.getElementById("grid-inspector");
  for (const btn of els.laneGrid.querySelectorAll("[data-see]")) {
    const key = btn.dataset.see;
    btn.setAttribute("aria-expanded","false");
    btn.setAttribute("aria-controls",inspector.id);
    btn.addEventListener("click", () => {
      const expand = btn.getAttribute("aria-expanded") !== "true";
      els.laneGrid.querySelector('[aria-expanded="true"]')?.setAttribute("aria-expanded","false");
      btn.setAttribute("aria-expanded",String(expand));
      inspector.hidden = !expand;
      if (!expand) return;
      const agent = racers[key];
      inspector.querySelector("strong").textContent = agent?.label || (key === "source" ? els.sourceFilenameLabel.textContent : els.testFilenameLabel.textContent);
      inspector.querySelector("pre").textContent = agent
        ? agent.summary || "Managed on B3IQ · Read-only · No external network\nReturns a corrected file. The arena runs it in a separate test VM."
        : key === "source" ? els.inputSource.value : els.inputTest.value;
    });
  }
}

function renderIdleLanes(replay = false) {
  stopPreview();
  const replayRun = replay ? window.B3Activity?.start({ title: "Example race", mode: "sample" }) : null;
  previewActivity = replayRun;
  replayRun?.log("Example", "Replaying simulated times and results");
  els.raceSummary.hidden = true;
  document.getElementById("suite-evidence").hidden = true;
  document.querySelector(".pit-toolbar").hidden = true;
  document.getElementById("race-preview").hidden = false;
  document.getElementById("switch-strategies").hidden = true;
  const count = state.forkCount;
  const strategies = state.strategies.slice(0, count);
  els.laneGrid.classList.remove("managed");
  if (!replay && !state.demoMode) return renderLineup();
  document.getElementById("race-preview").textContent = !state.demoMode ? "Back to starting grid" : "Replay example";
  document.getElementById("pit-heading").textContent = "How a race works";
  els.pitRaceTitle.textContent = "Example · Simulated times and results";
  const finish = [2200, 3300, 4500, 1750, 3750].slice(0, count);
  els.laneGrid.innerHTML = `<div class="preview">
    <div class="preview-lede"><strong>${count} strategies. One test suite.</strong>
      <span>The first fix to pass wins.</span>
    </div>
    ${comparisonAxis(4800)}
    ${strategies.map((s, i) => `
      <div class="lane-col">
        <button class="compare-row" type="button" aria-expanded="false" aria-controls="preview-${i}">
          <span class="lane-label"><span class="lane-num">0${i+1}</span>${escapeHtml(s.label)}</span>
          <span class="attempts"></span>
          <span class="track" aria-hidden="true"><span></span></span>
          <span class="time"></span>
          <span class="preview-state"></span>
        </button>
        <div id="preview-${i}" class="preview-detail" hidden>${escapeHtml(s.summary)}</div>
      </div>`).join("")}
  </div>`;
  const rows = Array.from(els.laneGrid.querySelectorAll(".compare-row"), btn => {
    btn.addEventListener("click", () => {
      const info = btn.nextElementSibling;
      info.hidden = !info.hidden;
      btn.setAttribute("aria-expanded", String(!info.hidden));
    });
    return { btn, progress: btn.querySelector(".track span"), time: btn.querySelector(".time"),
      attempts: btn.querySelector(".attempts"), state: btn.querySelector(".preview-state") };
  });
  const start = performance.now();
  const staticView = !replay && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function step(now) {
    const elapsed = staticView ? 4800 : now - start;
    rows.forEach((row, i) => {
      const ms = Math.min(finish[i], elapsed);
      const done = ms >= finish[i];
      const retry = i === 2 && ms >= 1950;
      const winner = done && ms === Math.min(...finish);
      const failed = done && i === 4;
      const status = done ? (failed ? "Failed" : winner ? "Winner" : "Passed")
        : (retry ? "Retrying" : ms >= finish[i] * 0.6 ? "Testing" : "Writing");
      row.progress.style.width = `${ms / 48}%`;
      row.time.textContent = formatMs(ms);
      if (row.state.dataset.phase === status) return;
      row.state.dataset.phase = status;
      if (done || status === "Retrying") {
        replayRun?.log(`Lane ${i + 1}`, `${status} · ${formatMs(ms)}`, {
          tone: failed || !done ? "warning" : "success",
        });
      }
      row.btn.classList.toggle("is-winner", winner);
      row.btn.classList.toggle("in-progress", !done);
      row.btn.classList.toggle("is-failed", failed);
      row.state.innerHTML = `<span class="b3-pill" data-tone="${winner ? "brand" : failed ? "error" : "quiet"}">${status}</span>`;
      const test = done ? (failed ? "Fail" : "Pass") : "Pending";
      row.attempts.innerHTML = attemptCell(retry ? "Fail" : test, "First") + attemptCell(retry ? test : null, "Retry");
    });
    const progress = rows.map(r => r.state.dataset.phase);
    if (replayRun && step.last !== progress.join()) {
      step.last = progress.join();
      replayRun.snapshot?.({agents: strategies.map((strategy, i) => ({
        key: "lane-" + i, label: strategy.label, group: "strategy",
        status: ["Winner", "Passed"].includes(progress[i]) ? "success" : progress[i] === "Failed" ? "error" : "running",
        detail: "Simulated · " + progress[i], ms: Math.round(Math.min(finish[i], elapsed)),
        inspect: () => rows[i].btn.click(),
      }))});
    }
    if (elapsed < Math.max(...finish)) previewFrame = requestAnimationFrame(step);
    else if (replayRun) {
      replayRun.end("Replay complete");
      previewActivity = null;
    }
  }
  step(start);
}

function renderLanePill(lane) {
  if (lane.status === "passed") {
    if (lane.is_winner) {
      return `<span class="b3-pill tabular-nums" data-tone="brand">${ICON_CHECK_12}<span>First</span></span>`;
    }
    return `<span class="b3-pill" data-tone="quiet">${ICON_CHECK_12}<span>Passed</span></span>`;
  }
  if (lane.status === "failed" || lane.status === "error") {
    const [first, retry] = testAttempts(lane);
    const label = (retry || first) === "Fail" ? "Failed" : retry || first;
    return `<span class="b3-pill" data-tone="error">${ICON_ALERT_12}<span>${label}</span></span>`;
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
  if (/^test_[A-Za-z0-9_]/.test(clean)) {
    clean = clean.slice(5);
  }
  return clean || String(rawName || "").trim();
}

function coalesceLaneBlocks(lane) {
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

  // A second turn can be in progress or fail before returning any source.
  // Its checks must never include the first attempt's test output.
  const retryAt = mergedBlocks.findLastIndex(block => block.stream === "retry");
  let activeBlocks = mergedBlocks.slice(retryAt + 1);
  if (activeBlocks.length > 0) {
    let lastAttemptStart = -1;
    for (let i = mergedBlocks.length - 1; i > retryAt; i -= 1) {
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
  let failureDetails = false;

  for (const { text } of activeLines) {
    const trimmed = text.trim();
    if (!trimmed) continue;

    // 1. Python unittest -v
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

    // 2. Node --test spec output
    const nodeSpecMatch = /^([✔✓✖✕])\s+(.+?)(?:\s+\(([0-9.]+\s*(?:ms|s))\))?$/.exec(trimmed);
    // The spec reporter repeats failed test names below the summary.
    if (/^✖ failing tests:/.test(trimmed)) failureDetails = true;
    if (nodeSpecMatch && !failureDetails) {
      const mark = nodeSpecMatch[1];
      const status = mark === "✔" || mark === "✓" ? "pass" : "fail";
      checks.push({
        status,
        name: formatTestDisplayName(nodeSpecMatch[2]),
        raw: trimmed,
      });
      continue;
    }

    // 3. Node --test TAP output
    const tapMatch = /^(ok|not ok)\s+\d+\s*-\s*(.+)$/i.exec(trimmed);
    if (tapMatch) {
      checks.push({
        status: tapMatch[1].toLowerCase() === "ok" ? "pass" : "fail",
        name: formatTestDisplayName(tapMatch[2]),
        raw: trimmed,
      });
      continue;
    }

    // 4. Python unittest summary
    const ranMatch = /^Ran\s+(\d+)\s+tests?\s+in\s+([0-9.]+)\s*s\b/i.exec(trimmed);
    if (ranMatch) {
      declaredTotal = Number.parseInt(ranMatch[1], 10);
      durationText = `${ranMatch[2]} s`;
      continue;
    }

    // 5. Node --test duration summary
    const nodeDurMatch = /^(?:ℹ|#)\s*duration_ms\s+([0-9.]+)/i.exec(trimmed);
    if (nodeDurMatch) {
      durationText = formatMs(Number.parseFloat(nodeDurMatch[1]));
      continue;
    }

    if (!errorHint && /^(?:AssertionError|TypeError|ValueError|SyntaxError|ReferenceError|Error)(?: \[[^\]]+\])?:/i.test(trimmed)) {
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

function formatConciseLaneError(lane, race) {
  const raw = String(lane?.error_message || race?.error_message || "").trim();
  if (lane?.strategy_id?.startsWith("harness:") && raw) return raw;
  if (/concurrency|429|sandbox.*limit/i.test(raw) && !lane?.candidate_code) {
    return "Skipped — org sandbox concurrency limit reached";
  }
  if (/interrupted by server restart|service restarted/i.test(raw)) {
    return "Interrupted by server restart";
  }
  if (/node_unavailable|503/i.test(raw)) {
    return "Skipped — B3IQ node temporarily unavailable";
  }
  if (raw) {
    return raw.length > 140 ? `${raw.slice(0, 137)}…` : raw;
  }
  return "Lane failed before test execution";
}

function buildCompactTerminalHtml(lane, race = state.currentRace) {
  if (simulated(race)) {
    const [first, retry] = testAttempts(lane);
    return `<div class="term-raw-list">
      <span class="term-line term-system">Simulated test results</span>
      <span class="term-line">First attempt · ${first}${retry ? `  /  Retry · ${retry}` : ""}</span>
    </div>`;
  }
  const { activeLines } = coalesceLaneBlocks(lane);
  const parsed = parseLaneTestResults(lane, activeLines);
  const laneFailed = lane.status === "failed" || lane.status === "error";
  const raceFailed = race?.status === "failed" || race?.status === "error";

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

    return `<div class="term-checks">${checkRows}${errorRow}</div>`;
  }

  if (activeLines.length === 0) {
    if (laneFailed || raceFailed) {
      const reason = formatConciseLaneError(lane, race);
      return `<div class="term-raw-list"><span class="term-fail-reason" title="${escapeHtml(reason)}">${escapeHtml(reason)}</span></div>`;
    }
    return `<div class="term-raw-list"><span class="term-line term-system">Waiting for microVM fork…</span></div>`;
  }

  const isPass = lane.status === "passed" || (lane.exit_code === 0 && !laneFailed);
  const isFail = laneFailed || (lane.exit_code !== null && lane.exit_code !== 0);
  const recentLines = activeLines.slice(-5);
  const hasVisibleErrorLine = recentLines.some(
    ({ stream, text }) => stream === "stderr" || /^(?:ERROR|FAIL|Skipped|Interrupted)/i.test(text.trim()),
  );
  const logMarkup = recentLines
    .map(({ stream, text }) => {
      const trimmed = text.trim();
      let extra = "";
      if (isPass && (/^OK\b/.test(trimmed) || /^Ran \d+ tests?/.test(trimmed))) {
        extra = " is-ok-line";
      } else if (isFail && (stream === "stderr" || /^(FAIL|ERROR|AssertionError|Traceback)/i.test(trimmed))) {
        extra = " is-error-line";
      }
      return `<span class="term-line term-${escapeHtml(stream)}${extra}" title="${escapeHtml(text)}">${escapeHtml(text)}</span>`;
    })
    .join("");

  const extraFailRow =
    (laneFailed || raceFailed) && !hasVisibleErrorLine
      ? `<span class="term-fail-reason" title="${escapeHtml(formatConciseLaneError(lane, race))}">${escapeHtml(formatConciseLaneError(lane, race))}</span>`
      : "";

  return `<div class="term-raw-list">${logMarkup}${extraFailRow}</div>`;
}

function captureTerminalScrollPositions() {
  const saved = new Map();
  for (const term of els.laneGrid.querySelectorAll("[data-lane-terminal]")) {
    const scroller = term.querySelector(".term-checks, .term-raw-list");
    if (scroller && scroller.scrollTop > 0) {
      saved.set(term.dataset.laneTerminal, scroller.scrollTop);
    }
  }
  return saved;
}

function restoreTerminalScrollPositions(saved) {
  if (!saved || saved.size === 0) return;
  for (const [laneId, top] of saved.entries()) {
    const term = els.laneGrid.querySelector(`[data-lane-terminal="${CSS.escape(laneId)}"]`);
    const scroller = term?.querySelector(".term-checks, .term-raw-list");
    if (scroller) {
      scroller.scrollTop = top;
    }
  }
}

function refreshLaneTerminal(lane) {
  const term = els.laneGrid.querySelector(`[data-lane-terminal="${CSS.escape(lane.id)}"]`);
  if (!term) return;
  const prevScroller = term.querySelector(".term-checks, .term-raw-list");
  const prevScrollTop = prevScroller ? prevScroller.scrollTop : 0;
  const wasNearBottom = prevScroller
    ? prevScroller.scrollHeight - prevScroller.clientHeight - prevScroller.scrollTop < 12
    : true;
  term.innerHTML = buildCompactTerminalHtml(lane, state.currentRace);
  const nextScroller = term.querySelector(".term-checks, .term-raw-list");
  if (nextScroller) {
    nextScroller.scrollTop = wasNearBottom ? nextScroller.scrollHeight : prevScrollTop;
  }
}

function formatFallbackBadgeLabel(race) {
  if (race.fork_mode === "sequential_reuse") return "Sequential base VM";
  if (race.fork_mode === "parallel_create") return "Parallel fallback";
  if (/rolling/i.test(race.fork_fallback_reason || "")) return "Rolling COW waves";
  return "Adaptive mode";
}

function renderRace(race) {
  stopPreview();
  document.querySelector(".pit-toolbar").hidden = false;
  document.getElementById("race-preview").hidden = true;
  const savedScrolls = captureTerminalScrollPositions();
  if (state.currentRace?.id !== race.id) state.selectedAttempt = "latest";
  state.currentRace = race;
  if (raceObserver?.id === race.id) raceObserver.record(race);
  els.raceSummary.hidden = false;
  const managed = race.solver === "harness";
  document.getElementById("pit-heading").textContent = managed ? "Harness race" : "Strategy race";
  els.laneGrid.classList.toggle("managed", managed);
  els.pitRaceTitle.textContent = race.title || "";
  renderSuite(race);
  if (race.winner_strategy) {
    document.getElementById("pit-heading").textContent = race.winner_strategy + " passed first";
  }

  const isRunning = isRaceActive(race);
  const passedCount = race.lanes.filter((l) => l.status === "passed").length;
  const sandboxCounts = resolveSandboxCounts(race);

  // 1. Base boot
  els.kpiBootMs.innerHTML = formatKpiMsHtml(race.boot_ms);
  els.kpiSeedSub.textContent = simulated(race) ? "Simulated boot" : "Egress-deny microVM";

  // 2. N× fork
  els.kpiForkHeading.textContent = managed && race.fork_mode === "fork" ? "Latest test fork" : race.fork_mode === "fork" && !race.fork_fallback_reason
    ? `${race.fork_count}× fork` : "Lane setup";
  els.kpiForkMs.innerHTML = formatKpiMsHtml(race.fork_ms, { decimalsUnder100: true });
  if (race.fork_mode === "pending" && !simulated(race)) {
    els.kpiForkSub.textContent = "Awaiting setup";
  } else if (race.fork_mode === "sequential_reuse") {
    els.kpiForkSub.textContent = "Sequential in base VM";
  } else if (race.fork_mode === "parallel_create") {
    els.kpiForkSub.textContent = "Parallel sandbox create";
  } else if (simulated(race)) {
    els.kpiForkSub.textContent = "Simulated COW clone";
  } else if (race.fork_fallback_reason) {
    els.kpiForkSub.textContent = "Rolling COW waves";
  } else {
    els.kpiForkSub.textContent = managed ? "On demand" : "Copy-on-write clone";
  }

  // 3. Winner
  if (race.winner_strategy) {
    els.kpiWinnerName.textContent = race.winner_strategy;
    const missing = !isRunning && race.lanes.some(l => {
      const [first, retry] = testAttempts(l);
      return ["No result", "Timeout"].includes(retry || first);
    });
    const comparison = missing ? "Partial race" : isRunning ? "Still racing" : "Verified";
    els.kpiWinnerSub.textContent = `${simulated(race) ? "Simulated" : comparison} · ${formatMs(race.winner_total_ms)}`;
  } else if (isRunning) {
    els.kpiWinnerName.textContent = "Racing…";
    els.kpiWinnerSub.textContent = "First passing lane wins";
  } else {
    els.kpiWinnerName.textContent = "No passing patch";
    els.kpiWinnerSub.textContent = race.lanes.some(l => l.diff_text) ? "Inspect lane diffs below" : "See lane logs";
  }

  // 4. Pass rate
  els.kpiPassRate.textContent = `${passedCount} / ${race.fork_count}`;
  if (simulated(race)) {
    els.kpiCleanupSub.textContent = "Simulated results";
  } else if (isRunning) {
    const liveVms = state.activeVms;
    els.kpiCleanupSub.textContent = liveVms ? `${liveVms} active microVM${liveVms === 1 ? "" : "s"}` : "Waiting for results";
  } else if (sandboxCounts.total > 0) {
    const orphans = Math.max(0, sandboxCounts.total - sandboxCounts.cleaned);
    els.kpiCleanupSub.textContent =
      orphans === 0 ? "Test VMs released" : `${sandboxCounts.cleaned}/${sandboxCounts.total} sandboxes cleaned`;
  } else {
    els.kpiCleanupSub.textContent = "No cleanup data";
  }

  // Telemetry dialog trigger availability (in Export menu + Leaderboard header)
  const hasTelemetry =
    Boolean(race.base_sandbox_id) ||
    (Array.isArray(race.fork_timing) && race.fork_timing.length > 0) ||
    sandboxCounts.total > 0;
  els.btnTimingDrawer.hidden = !hasTelemetry;
  els.btnHistoryTiming.hidden = !hasTelemetry;

  // Racing lanes unboxed inline status (matches 32px Export button cleanly)
  if (race.status === "completed") {
    els.raceStatusBanner.dataset.tone = "live";
    els.raceStatusBanner.innerHTML = `<span class="b3-live-dot" aria-hidden="true"></span><span id="race-status-text">${passedCount}/${race.fork_count} passed</span>`;
  } else if (race.status === "failed" || race.status === "error") {
    els.raceStatusBanner.dataset.tone = "error";
    els.raceStatusBanner.innerHTML = `<span class="b3-live-dot" aria-hidden="true"></span><span id="race-status-text">Race failed</span>`;
  } else {
    const runMsg =
      race.status === "booting"
        ? "Booting base VM…"
        : race.status === "forking"
          ? `Preparing ${race.fork_count} lanes…`
          : race.solver === "harness"
            ? `Racing ${race.fork_count} agents…`
            : `Testing ${race.fork_count} strategies…`;
    els.raceStatusBanner.dataset.tone = "brand";
    els.raceStatusBanner.innerHTML = `<span class="b3-live-dot" aria-hidden="true"></span><span id="race-status-text">${escapeHtml(runMsg)}</span>`;
  }

  if (simulated(race) || ["parallel_create", "sequential_reuse"].includes(race.fork_mode)) {
    els.raceFallbackBanner.textContent = executionLabel(race);
    els.raceFallbackBanner.hidden = false;
  } else if (race.fork_fallback_reason) {
    const badge = formatFallbackBadgeLabel(race);
    els.raceFallbackBanner.innerHTML = `<span class="inline-info-badge">${escapeHtml(badge)}</span><span>${escapeHtml(race.fork_fallback_reason)}</span>`;
    els.raceFallbackBanner.hidden = false;
  } else {
    els.raceFallbackBanner.hidden = true;
    els.raceFallbackBanner.textContent = "";
  }

  if (race.error_message) {
    const failures = new Set(race.lanes.map(l => l.error_message));
    const reason = managed && failures.size === 1 && !race.lanes.some(l => l.exit_code != null)
      ? race.lanes[0]?.error_message : null;
    els.raceErrorBanner.textContent = reason || race.error_message;
    els.raceErrorBanner.hidden = false;
  } else {
    els.raceErrorBanner.hidden = true;
    els.raceErrorBanner.textContent = "";
  }

  document.getElementById("switch-strategies").hidden =
    !managed || isRunning || !race.lanes.some(l => l.status === "failed" && l.exit_code == null);
  els.btnExportMd.disabled = false;
  els.btnExportJson.disabled = false;

  // Render racing lane cards and preserve terminal scroll positions
  const opened = new Set(Array.from(els.laneGrid.querySelectorAll("details[open]"), el => el.dataset.checks));
  const scale = isRunning ? liveScale(race.lanes, Date.now()) : raceScale(race.lanes);
  const timed = race.lanes.some(lane => lane.total_ms != null);
  els.laneGrid.innerHTML = (timed || isRunning ? comparisonAxis(scale, managed) : "") +
    race.lanes.map(lane => renderLaneCardHtml(lane, race, scale, opened.has(lane.id))).join("");
  restoreTerminalScrollPositions(savedScrolls);
  if (els.diffDialog.open && race.lanes.some(l => l.id === state.modalLaneId)) openDiffDialog(state.modalLaneId);

  // Show diff workbench if any lane has candidate code
  const lanesWithCode = race.lanes.filter((l) => l.candidate_code || l.first_attempt);
  if (lanesWithCode.length > 0) {
    if (!state.activeDiffLaneId || !lanesWithCode.some((l) => l.id === state.activeDiffLaneId)) {
      state.activeDiffLaneId = race.winner_lane_id || lanesWithCode[0].id;
      state.selectedAttempt = "latest";
    }
    renderDiffSection(race);
  } else {
    els.diffSection.hidden = true;
  }

  syncRuntimePill();
  syncLaunchControls();

  if (isRunning) {
    startElapsedLoop();
  } else {
    stopElapsedLoop();
  }
}

// Never estimate a missing historical boundary from model or execution times.
function renderSegments(lane, now) {
  const end = laneMillis(lane, now);
  const cut = lane.first_attempt?.elapsed_ms;
  const [first, retry] = testAttempts(lane);
  const segment = (which, label, result, time, width) => {
    const title = `${lane.strategy_label} · ${label} · ${result} · ${formatMs(time)}`;
    const tone = result === "Pass" ? "passed" : result === "Pending" ? "pending" : "failed";
    return `<button class="${B3UI.cn("race-segment",tone)}" data-view="${which}" data-action="receipt"
      type="button" data-lane-id="${escapeHtml(lane.id)}" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}"
      aria-controls="diff-section" style="width:${width}%" ${lane.first_attempt || lane.candidate_code ? "" : "disabled"}>
      ${label} · ${result}</button>`;
  };
  if (Number.isFinite(cut) && cut > 0 && end > 0) {
    const pct = Math.min(100, cut / end * 100);
    return segment("first","First",first,cut,pct) + segment("latest","Retry",retry,end,100-pct);
  }
  return segment("latest",retry ? "Total" : "First",retry || first,end,100);
}

function renderLaneCardHtml(lane, race, scale, expanded) {
  const classes = B3UI.cn("lane-col", lane.is_winner && "is-winner");
  const isPass = lane.status === "passed";
  const isFail = lane.status === "failed" || lane.status === "error" || (lane.exit_code !== null && lane.exit_code !== 0);
  const termToneClass = isFail ? " is-fail-output" : isPass ? " is-pass-output" : "";

  const elapsedVal =
    lane.total_ms !== null
      ? formatMs(lane.total_ms)
      : lane.started_at
        ? formatMs(Math.max(0, Date.now() - Date.parse(lane.started_at)))
        : "--";

  const hasPatch = Boolean(lane.candidate_code);
  const canInspect = hasPatch || Boolean(lane.logs?.length);
  const running = isRaceActive(race) && lane.total_ms == null && lane.started_at;
  const width = Math.min(100, 100 * laneMillis(lane, Date.now()) / scale);
  const id = escapeHtml(lane.id);
  const [first, retry] = testAttempts(lane);
  const managed = race.solver === "harness";
  return `
    <article class="${classes}" data-lane-id="${id}">
      <div class="${B3UI.cn("compare-row", "timeline-row", running ? "in-progress" : isFail && "is-failed")}">
        <button class="lane-label" type="button" data-action="select-patch" data-lane-id="${id}" ${hasPatch ? "" : "disabled"}>
          <span class="lane-num">0${lane.lane_index + 1}</span><span>${escapeHtml(lane.strategy_label)}${managed ? `<small data-progress>${escapeHtml(laneDetail(lane))}</small>` : ""}</span>
        </button>
        <span class="attempts">
          ${[first,retry].map((result,i) => {
            const attempt = i ? "latest" : lane.first_attempt ? "first" : "latest";
            const mark = attemptCell(result, i ? "Retry" : "First");
            return (!i && (lane.first_attempt || (!retry && hasPatch))) || (i && retry && lane.first_attempt)
              ? `<button type="button" data-action="receipt" data-lane-id="${id}" data-view="${attempt}" aria-controls="diff-section">${mark}</button>` : mark;
          }).join("")}
        </span>
        <div class="track"><span class="elapsed" style="width:${width}%">${renderSegments(lane, Date.now())}</span></div>
        <span class="time" data-lane-elapsed="${id}">${escapeHtml(elapsedVal)}</span>
        ${renderLanePill(lane)}
      </div>
      <button type="button" class="trace-link b3-btn b3-btn-quiet" data-size="sm" data-action="inspect-log"
        data-lane-id="${id}" aria-label="Log for ${escapeHtml(lane.strategy_label)}" ${canInspect ? "" : "disabled"}>Log ↗</button>
      <details class="checks" data-checks="${id}" ${expanded ? "open" : ""}>
        <summary aria-label="Checks for ${escapeHtml(lane.strategy_label)}">Checks</summary>
        <div class="lane-terminal${termToneClass}" data-lane-terminal="${id}">${buildCompactTerminalHtml(lane, race)}</div>
        <div class="lane-footer">
          <span class="mono-subtle">Tests · ${formatMs(lane.exec_ms)}</span>
          <div class="lane-actions">
            <button type="button" class="b3-btn b3-btn-raised" data-size="sm" data-action="inspect-lane" data-lane-id="${id}" ${canInspect ? "" : "disabled"}>${ICON_DIFF_12} Inspect</button>
            <button type="button" class="b3-btn b3-btn-raised" data-size="sm" data-action="copy-lane" data-lane-id="${id}" ${hasPatch ? "" : "disabled"}>${ICON_COPY_12} Copy</button>
          </div>
        </div>
      </details>
    </article>`;
}

function appendLogDomOnly(laneId, _entry) {
  const lane = state.currentRace?.lanes?.find((l) => l.id === laneId);
  if (lane) {
    refreshLaneTerminal(lane);
  }
}

function laneMillis(lane, now) {
  return lane.total_ms ?? (lane.started_at ? Math.max(0, now - (Date.parse(lane.started_at) || now)) : 0);
}

function liveScale(lanes, now) {
  const max = Math.max(2000, ...lanes.map(lane => laneMillis(lane, now)));
  return 2000 * 2 ** Math.ceil(Math.log2(max / 2000));
}

function startElapsedLoop() {
  let lastDraw = 0;
  if (state.timerRaf !== null) return;
  const tick = () => {
    const race = state.currentRace;
    if (!race || (race.status !== "booting" && race.status !== "forking" && race.status !== "racing")) {
      stopElapsedLoop();
      return;
    }
    const now = Date.now();
    if (now - lastDraw >= 50) {
      lastDraw = now;
      const scale = liveScale(race.lanes, now);
      const axis = els.laneGrid.querySelector(".comparison-axis");
      if (axis && Number(axis.dataset.scale) !== scale) {
        axis.dataset.scale = String(scale);
        axis.querySelectorAll("div span").forEach((tick, i) => {
          if (i) tick.textContent = formatMs(scale * i / 4);
        });
      }
      const rows = els.laneGrid.querySelectorAll(".compare-row");
      race.lanes.forEach((lane, i) => {
        if (!rows[i]) return;
        const elapsed = laneMillis(lane, now);
        const bars = rows[i].querySelector(".elapsed");
        bars.style.width = `${100 * elapsed / scale}%`;
        if (bars.children.length === 2 && elapsed > 0) {
          const first = Math.min(100, lane.first_attempt.elapsed_ms / elapsed * 100);
          bars.children[0].style.width = first + "%";
          bars.children[1].style.width = (100 - first) + "%";
        }
        if (lane.total_ms == null && lane.started_at) {
          rows[i].querySelector(".time").textContent = formatMs(elapsed);
        }
      });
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
  const lanesWithCode = race.lanes.filter((l) => l.candidate_code || l.first_attempt);
  for (const row of els.laneGrid.querySelectorAll("[data-view]")) {
    row.setAttribute("aria-pressed", String(row.dataset.laneId === state.activeDiffLaneId && row.dataset.view === state.selectedAttempt));
  }

  const lane = lanesWithCode.find((l) => l.id === state.activeDiffLaneId) || lanesWithCode[0];
  if (!lane) return;
  let activeLane = inspectedAttempt(lane, state.selectedAttempt);
  const first = lane.first_attempt && state.selectedAttempt === "first";
  const label = first ? "First attempt" : lane.attempt > 1 ? "Retry" : "First attempt";
  const elapsed = first ? lane.first_attempt.elapsed_ms : lane.total_ms;
  const compare = document.getElementById("compare-first");
  compare.hidden = first || !lane.first_attempt || !lane.candidate_code;
  const comparing = !compare.hidden && state.compareFirst;
  compare.classList.toggle("active", comparing);
  compare.setAttribute("aria-pressed", String(comparing));
  for (const button of document.querySelectorAll("[data-diff-mode]")) {
    const pressed = !comparing && button.dataset.diffMode === state.diffMode;
    button.classList.toggle("active", pressed);
    button.setAttribute("aria-pressed", String(pressed));
  }
  let priorError = "";
  if (comparing) {
    const before = inspectedAttempt(lane, "first");
    priorError = parseLaneTestResults(before, coalesceLaneBlocks(before).activeLines).errorHint;
    const {diff, stats} = B3UI.createUnifiedDiff(before.candidate_code, lane.candidate_code,
      race.language === "python" ? "solution.py" : "solution.mjs");
    activeLane = {...activeLane, diff_text: diff, diff_additions: stats.additions, diff_deletions: stats.deletions};
  }
  document.getElementById("diff-heading").textContent = lane.strategy_label + " / " + label;
  els.btnCopyPatch.disabled = !activeLane.candidate_code;
  for (const button of document.querySelectorAll("[data-diff-mode]")) button.disabled = !activeLane.candidate_code;
  const parsed = parseLaneTestResults(activeLane, coalesceLaneBlocks(activeLane).activeLines);
  const outcome = first ? testAttempts(lane)[0] : testAttempts(lane)[1] || testAttempts(lane)[0];
  const summary = parsed.checks.length ? `${parsed.passedCount}/${parsed.checks.length} listed checks passed` : "Checks · " + outcome;
  document.getElementById("attempt-results").innerHTML = `
    <div><strong>${escapeHtml(summary)}</strong><button type="button" class="b3-btn b3-btn-quiet" data-size="sm" id="receipt-log">View log ↗</button></div>
    ${!first && lane.error_message && outcome === "No result" ? `<code>${escapeHtml(formatConciseLaneError(lane, race))}</code>` : ""}
    ${parsed.errorHint ? `<code>${escapeHtml(parsed.errorHint)}</code>` : ""}
    ${parsed.checks.map(c => `<p class="${c.status}"><b>${c.status === "pass" ? "✓" : c.status === "skip" ? "–" : "×"}</b>${escapeHtml(c.name.replaceAll("_"," "))}</p>`).join("")}
    ${priorError ? `<code>First attempt · ${escapeHtml(priorError)}</code>` : ""}
    ${!first && lane.first_attempt ? '<button type="button" class="b3-btn b3-btn-raised" data-size="sm" id="see-first">Inspect first failure</button>' : ""}
  `;
  document.getElementById("receipt-log").onclick = () => {
    state.modalDiffMode = "raw";
    openDiffDialog(lane.id, state.selectedAttempt);
  };
  document.getElementById("see-first")?.addEventListener("click", () => {
    state.selectedAttempt = "first";
    renderDiffSection(race);
  });

  els.diffMetaStrip.innerHTML = `
    <span><strong>${escapeHtml(outcome)}</strong></span>
    ${simulated(race) ? "<span>Simulated result</span>" : ""}
    <span>Exit code <strong>${activeLane.exit_code ?? "--"}</strong></span>
    <span>Elapsed <strong>${formatMs(elapsed)}</strong></span>
    <span>Tests <strong>${formatMs(activeLane.exec_ms)}</strong></span>
    <span>${comparing ? "Since first attempt" : "From original"} <strong class="stat-add">+${activeLane.diff_additions}</strong> / <strong class="stat-del">-${activeLane.diff_deletions}</strong></span>
  `;

  els.diffViewport.innerHTML = buildDiffMarkup(race.source_code, activeLane, comparing ? "unified" : state.diffMode);
  const change = els.diffViewport.querySelector(".diff-row-del, .diff-row-add");
  if (change) els.diffViewport.scrollTop = Math.max(0, change.offsetTop - els.diffViewport.offsetTop - 55);
}

function buildRawLogsModalMarkup(lane) {
  const { allRawLines } = coalesceLaneBlocks(lane);
  if (!allRawLines.length) {
    return `<pre class="modal-raw-logs">No sandbox logs recorded for this lane.</pre>`;
  }
  const linesHtml = allRawLines
    .map(({ stream, text }) => `<span class="modal-raw-line term-${escapeHtml(stream)}">${escapeHtml(text)}</span>`)
    .join("");
  return `<pre class="modal-raw-logs">${linesHtml}</pre>`;
}

function buildDiffMarkup(originalSource, lane, mode) {
  if (mode === "raw") {
    return buildRawLogsModalMarkup(lane);
  }

  if (!lane.candidate_code) {
    return buildRawLogsModalMarkup(lane);
  }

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

function syncModalDiffButtons(mode) {
  for (const b of document.querySelectorAll("[data-modal-diff-mode]")) {
    const active = b.dataset.modalDiffMode === mode;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", active ? "true" : "false");
  }
}

// Original runs predate saved attempts. Keep their complete log and latest patch.
function inspectedAttempt(lane, which = state.modalAttempt) {
  if (!lane?.first_attempt) return lane;
  const first = which === "first";
  const boundary = lane.logs.findIndex(entry => entry.stream === "retry");
  const logs = boundary < 0 ? (first ? [] : lane.logs) :
    first ? lane.logs.slice(0, boundary) : lane.logs.slice(boundary + 1);
  if (first) {
    return { ...lane, ...lane.first_attempt, attempt: 1, is_winner: false,
      status: "failed", logs };
  }
  const spent = lane.first_attempt.infer_ms;
  // The lane receipt reports cumulative inference across both attempts.
  const infer_ms = lane.candidate_code && lane.infer_ms != null && spent != null
    ? Math.max(0, lane.infer_ms - spent) : null;
  return { ...lane, infer_ms, logs };
}

function syncAttemptPicker(lane) {
  const picker = els.attemptPicker;
  picker.hidden = !lane.first_attempt;
  if (picker.hidden) return;
  const results = testAttempts(lane);
  const parsed = parseLaneTestResults(lane, coalesceLaneBlocks(lane).activeLines);
  const first = lane.first_attempt;
  const counts = [
    first.passed_count != null && first.reported_count > 0 ? `${first.passed_count}/${first.reported_count}` : null,
    lane.exit_code != null && parsed.checks.length ? `${parsed.passedCount}/${parsed.checks.length}` : null,
  ];
  [...picker.children].forEach((button, i) => {
    const label = i ? "Retry" : "First";
    const outcome = results[i] || "Pending";
    button.textContent = `${label} · ${counts[i] || outcome}`;
    button.dataset.tone = outcome === "Pass" ? "pass" : outcome === "Pending" ? "pending" : "fail";
    button.setAttribute("aria-label", `${label} attempt · ${outcome}${counts[i] ? " · " + counts[i] + " passed" : ""}`);
    button.setAttribute("aria-pressed", String(state.modalAttempt === button.dataset.attempt));
  });
}

function openDiffDialog(laneId, which = "latest") {
  const race = state.currentRace;
  const lane = race?.lanes.find(l => l.id === laneId);
  if (!lane) return;
  if (!els.diffDialog.open || state.modalLaneId !== laneId) state.modalAttempt = which;
  state.modalLaneId = laneId;
  const view = inspectedAttempt(lane);
  syncAttemptPicker(lane);
  if (!view.candidate_code) state.modalDiffMode = "raw";
  syncModalDiffButtons(state.modalDiffMode);
  for (const button of els.diffDialog.querySelectorAll("[data-modal-diff-mode]")) {
    button.disabled = !view.candidate_code && button.dataset.modalDiffMode !== "raw";
  }
  els.diffDialogEyebrow.textContent = `${simulated(race) ? "Simulated · " : ""}Lane 0${lane.lane_index + 1} · ${view.is_winner ? "First pass" : view.status}`;
  els.diffDialogTitle.textContent = `${lane.strategy_label} — ${race.title}`;
  const sandbox = view.sandbox_id;
  const targets = view.logs?.find(entry => entry.repair_targets?.length)?.repair_targets;
  els.diffDialogMeta.innerHTML = `
    ${sandbox ? `<span title="${escapeHtml(sandbox)}">VM <strong class="mono">${escapeHtml(formatShortSandbox(sandbox))}</strong></span>` : ""}
    ${targets ? `<span data-repair-targets>Retry scope <strong class="mono">${escapeHtml(targets.join(", "))}</strong></span>` :
      race.solver === "harness" ? "<span>Managed harness</span>" : `<span>Temp <strong>T=${escapeHtml(lane.temperature)}</strong></span>`}
    ${lane.first_attempt ? "" : `<span>Attempt <strong>${lane.attempt}/${lane.max_attempts}</strong></span>`}
    <span>${race.solver === "harness" ? "Turn" : "Infer"} <strong>${escapeHtml(formatMs(view.infer_ms))}</strong></span>
    <span>Tests <strong>${escapeHtml(formatMs(view.exec_ms))}</strong></span>
    <span>Lane total <strong>${escapeHtml(formatMs(lane.total_ms))}</strong></span>
  `;
  els.btnModalCopy.disabled = !view.candidate_code;
  renderModalDiffBody();
  if (!els.diffDialog.open) els.diffDialog.showModal();
}

function renderModalDiffBody() {
  const race = state.currentRace;
  const view = inspectedAttempt(race?.lanes.find(l => l.id === state.modalLaneId));
  if (!view) return;
  els.diffDialogBody.innerHTML = `<div class="diff-viewport" style="max-height:none">${buildDiffMarkup(
    race.source_code, view, state.modalDiffMode,
  )}</div>`;
}

function openTimingDialog() {
  const race = state.currentRace;
  if (!race) return;
  const sandboxCounts = resolveSandboxCounts(race);
  const phases = Array.isArray(race.fork_timing) ? race.fork_timing : [];
  const maxDur = Math.max(...phases.map((p) => p.dur_ms), 1);

  const summaryStrip = `
    <div class="b3-strip telemetry-summary-strip tabular-nums">
      <div class="telemetry-summary-cell">
        <span class="b3-label">Base VM</span>
        <span class="telemetry-summary-val mono" title="${escapeHtml(race.base_sandbox_id || "")}">${escapeHtml(formatShortSandbox(race.base_sandbox_id))}</span>
      </div>
      <div class="telemetry-summary-cell">
        <span class="b3-label">Fork mode</span>
        <span class="telemetry-summary-val">${escapeHtml(
          race.fork_mode === "sequential_reuse"
            ? "Sequential reuse"
            : race.fork_mode === "parallel_create"
              ? "Parallel create"
              : race.fork_mode === "demo"
                ? "Demo fork"
                : "COW fork",
        )}</span>
      </div>
      <div class="telemetry-summary-cell">
        <span class="b3-label">Teardown</span>
        <span class="telemetry-summary-val">${sandboxCounts.cleaned}/${sandboxCounts.total} cleaned</span>
      </div>
    </div>
  `;

  const phasesHtml = phases.length
    ? `
      <p class="b3-label" style="margin:0 0 12px">
        HTTP <code>Server-Timing</code> phases for <code>POST /v1/sandboxes/${escapeHtml(formatShortSandbox(race.base_sandbox_id))}/fork</code> (${race.fork_count}× VMs)
      </p>
      <div class="timing-list tabular-nums">
        ${phases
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
    `
    : `<p class="b3-label" style="margin:0">No Server-Timing header phases recorded for this run (boot ${escapeHtml(formatMs(race.boot_ms))}, seed ${escapeHtml(formatMs(race.seed_ms))}, cleanup ${escapeHtml(formatMs(race.cleanup_ms))}).</p>`;

  const fallbackNoteHtml = race.fork_fallback_reason
    ? `<div class="inline-info" style="margin-bottom:14px"><span class="inline-info-badge">${escapeHtml(formatFallbackBadgeLabel(race))}</span><span>${escapeHtml(race.fork_fallback_reason)}</span></div>`
    : "";

  els.timingDialogBody.innerHTML = `<p class="b3-label">${escapeHtml(executionLabel(race))}</p>${summaryStrip}${fallbackNoteHtml}${phasesHtml}`;
  els.timingDialog.showModal();
}

// ---------------- Launching & Streaming a Live Race ----------------
function stopFallbackPolling() {
  if (state.sseFallbackStartTimer) {
    clearTimeout(state.sseFallbackStartTimer);
    state.sseFallbackStartTimer = null;
  }
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

// A snapshot, a progress event and a poll can all report the same transition.
let raceObserver;
function laneDetail(lane) {
  if (lane.status === "passed" && lane.attempt > 1) return "Passed on retry";
  if (lane.status === "passed") return lane.is_winner ? "First verified pass" : "Tests passed";
  if (lane.status === "failed") {
    const http = /HTTP (\d{3})/.exec(lane.error_message || "");
    return http ? "HTTP " + http[1] + " · See log" : lane.exit_code ? "Tests failed" : "See lane log";
  }
  if (lane.status === "testing") return "Running shared tests";
  if (lane.status === "retrying") return "Revising patch";
  const last = lane.logs?.findLast(entry => entry.stream === "harness");
  return last?.text || (lane.status === "thinking" ? "Writing patch" : "Preparing");
}

function observeRace(id, run, recordedStart = null) {
  const seen = new Set();
  let finished = false;
  function once(key, tool, text, tone = "info") {
    if (finished || seen.has(key)) return;
    seen.add(key);
    run?.log(tool, text, { tone });
  }
  function end(label, tone) {
    if (finished) return;
    finished = true;
    run?.end(label, { tone });
  }
  function record(race) {
    if (finished) return;
    const demo = simulated(race);
    const managed = race.solver === "harness";
    const counts = resolveSandboxCounts(race);
    run?.snapshot?.({
      agents: race.lanes.map((lane, i) => ({
        key: "lane-" + i, label: lane.strategy_label, group: managed ? "harness" : "strategy",
        status: lane.status === "passed" ? "success" : lane.status === "failed" ? "error" :
          lane.status === "queued" ? "queued" : "running",
        detail: laneDetail(lane), ms: lane.total_ms ?? undefined,
        inspect: () => {
          if (state.currentRace?.id !== race.id) return showToast("Open this race in history to inspect it.");
          state.modalDiffMode = lane.candidate_code ? "unified" : "raw";
          syncModalDiffButtons(state.modalDiffMode);
          openDiffDialog(lane.id);
        },
      })),
      ...(demo ? {} : {vms: counts.total, released: counts.cleaned}),
    });
    if (recordedStart !== null) {
      // Rebuild the timeline from the selected race, even if another live stream
      // was open. Keep code, command output and raw exceptions in the lane view.
      const rows = race.lanes.flatMap(lane => (lane.logs || []).flatMap(entry => {
        const atMs = Date.parse(entry.ts) - recordedStart;
        if (!Number.isFinite(atMs)) return [];
        if (entry.stream === "harness") return [{ atMs, lane, text: entry.text, tone: /failed|Try Strategies/i.test(entry.text) ? "warning" : "info" }];
        if (entry.stream === "retry") return [{ atMs, lane, text: "Retrying after a failed test", tone: "warning" }];
        if (entry.stream !== "verdict") return [];
        const passed = lane.status === "passed";
        return [{ atMs, lane, text: passed ? (lane.is_winner ? "First pass" : "Passed") : "Failed", tone: passed ? "success" : "warning" }];
      }));
      for (const { lane, text, atMs, tone } of rows.sort((a, b) => a.atMs - b.atMs)) {
        run?.log(lane.strategy_label, text, { atMs, tone });
      }
      const passed = race.lanes.filter(l => l.status === "passed").length;
      return end(`${demo ? "Simulated · " : ""}${passed}/${race.lanes.length} passed`, passed ? "success" : "error");
    }
    if (Number.isFinite(race.boot_ms)) {
      once("base", "VM", `${demo ? "Simulated boot" : "Base ready"} · ${formatMs(race.boot_ms)}`);
    }
    if (Number.isFinite(race.fork_ms)) {
      const fallback = !demo && (race.fork_mode !== "fork" || race.fork_fallback_reason);
      const mode = demo ? "Simulated setup" : fallback ? formatFallbackBadgeLabel(race) : "Copy-on-write forks";
      once("fork", "Fork", `${mode} · ${formatMs(race.fork_ms)}`, fallback ? "warning" : "info");
    }
    if (race.lanes.some(l => l.status === "thinking")) {
      once("thinking", "Agents", demo ? "Simulating fixes" : "Writing candidate fixes");
    }
    if (race.lanes.some(l => l.status === "testing")) {
      once("tests", "Tests", demo ? "Simulating test results" : "Checking fixes against the same suite");
    }
    race.lanes.forEach((lane, i) => {
      const label = managed ? lane.strategy_label : `Lane ${i + 1}`;
      if (managed) for (const entry of lane.logs || []) {
        if (entry.stream === "harness") once(i + entry.ts + entry.text, label, entry.text, /Try Strategies/.test(entry.text) ? "error" : "info");
      }
      if (lane.status === "retrying") once("retry" + i, label, "Retrying after a failed test", "warning");
      if (lane.status !== "passed" && lane.status !== "failed") return;
      const passed = lane.status === "passed";
      const result = passed ? (lane.is_winner ? "First pass" : "Passed") : "Failed";
      const duration = Number.isFinite(lane.total_ms) ? ` · ${formatMs(lane.total_ms)}` : "";
      once("result" + i, label, result + duration, passed ? "success" : "warning");
    });
    if (race.status === "failed" && race.cleanup_ms != null) return end("Race failed", "error");
    if (race.status === "completed") {
      const passed = race.lanes.filter(l => l.status === "passed").length;
      end(`${demo ? "Simulated · " : ""}${passed}/${race.lanes.length} passed`, passed ? "success" : "warning");
    }
  }
  return { id, record, once, end };
}

function closeActiveStream() {
  raceObserver?.end("Stopped following race", "warning");
  raceObserver = null;
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
  state.sseConnected = false;
  stopFallbackPolling();
}

function mergePolledRace(current, incoming) {
  if (!current || current.id !== incoming.id) return incoming;
  const isIncomingTerminal = incoming.status === "completed" || incoming.status === "failed";
  const mergedLanes = (incoming.lanes || []).map((inLane) => {
    const prev = (current.lanes || []).find((l) => l.id === inLane.id);
    if (!prev) return inLane;
    const prevRank = LANE_STATUS_RANK[prev.status] ?? 0;
    const inRank = LANE_STATUS_RANK[inLane.status] ?? 0;
    const keepPrevLogs =
      !isIncomingTerminal &&
      inLane.status !== "passed" &&
      inLane.status !== "failed" &&
      Array.isArray(prev.logs) &&
      prev.logs.length > (Array.isArray(inLane.logs) ? inLane.logs.length : 0);
    const keepPrevStatus =
      !isIncomingTerminal &&
      inLane.attempt <= prev.attempt &&
      prevRank > inRank;
    return {
      ...inLane,
      status: keepPrevStatus ? prev.status : inLane.status,
      started_at: inLane.started_at || prev.started_at,
      logs: keepPrevLogs ? prev.logs : inLane.logs,
    };
  });
  return {
    ...incoming,
    lanes: mergedLanes,
  };
}

function startFallbackPolling(raceId) {
  if (state.pollTimer || state.sseConnected) return;
  const source = state.eventSource;
  const stale = () => source !== state.eventSource || state.sseConnected || state.currentRace?.id !== raceId;
  let pending = false, misses = 0;
  raceObserver?.once("poll", "Updates", "Stream interrupted · checking for results", "warning");
  state.pollTimer = setInterval(async () => {
    if (state.sseConnected) {
      stopFallbackPolling();
      return;
    }
    if (pending || stale()) return;
    pending = true;
    try {
      const res = await fetch(`./api/races/${encodeURIComponent(raceId)}`, {
        cache: "no-store", signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => null);
      if (stale()) return;
      if (!res.ok || !data?.race) throw Object.assign(new Error("Unavailable"), {status: res.status});
      misses = 0;
      const merged = mergePolledRace(state.currentRace, data.race);
      if (merged.winner_lane_id && !state.activeDiffLaneId) {
        state.activeDiffLaneId = merged.winner_lane_id;
      }
      renderRace(merged);
      if (merged.status === "completed" || merged.status === "failed") {
        closeActiveStream();
        void loadHistory();
      }
    } catch (err) {
      if (!stale() && ([401, 403, 404].includes(err.status) || ++misses >= 5)) {
        raceObserver?.end("Race updates unavailable", "error");
        clearCurrentRaceView();
        showToast("Reopen the race from history to resume updates.");
        void loadHistory();
      }
    } finally {
      pending = false;
    }
  }, 1000);
}

async function launchRace(event) {
  event?.preventDefault();
  if (!state.activePresetId || state.isLaunching || isRaceActive(state.currentRace)) {
    return;
  }
  hideFormError();

  const managed = state.solver === "harness";
  if (managed && editedChallenge()) {
    showFormError("Harnesses use the original challenge. Reset your edits or select Strategies.");
    return;
  }
  const title = els.inputTitle.value.trim();
  const language = els.selectLanguage.value;
  const fork_count = state.forkCount;
  const source_code = els.inputSource.value;
  const test_code = els.inputTest.value;

  if (!source_code.trim() || !test_code.trim()) {
    showFormError("Both source code and unit test suite are required.");
    setEditorsCollapsed(false);
    return;
  }

  raceSelection++;
  closeActiveStream();
  stopPreview();
  const run = window.B3Activity?.start({ title: managed ? "Race coding agents" : "Race strategies", mode: state.demoMode ? "demo" : "live" });
  run?.log("Arena", `Requesting ${fork_count} lanes for one suite`);
  state.isLaunching = true;
  syncLaunchControls();

  try {
    const res = await fetch("./api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        solver: state.solver,
        brief: state.demoMode ? "" : els.brief.value.trim(),
        title: title || "Custom Speculative Race",
        preset_id: state.activePresetId,
        language,
        source_code,
        test_code,
        fork_count,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showFormError(data.detail || data.error || `Request failed (HTTP ${res.status})`);
      run?.end(res.status === 409 ? "A race is already running" : "Race not started", { tone: "error" });
      if (res.status === 409 && data.active_race_id) {
        void loadRaceById(data.active_race_id, { scroll: false });
      }
      return;
    }

    setEditorsCollapsed(true);
    state.activeDiffLaneId = null;
    renderRace(data.race);
    attachRaceStream(data.race.id, run);
    els.raceSummary.scrollIntoView({ block: "start" });
  } catch (err) {
    run?.end("Race request failed", { tone: "error" });
    showFormError(err instanceof Error ? err.message : "Failed to launch race");
  } finally {
    state.isLaunching = false;
    syncLaunchControls();
  }
}

function attachRaceStream(raceId, run) {
  closeActiveStream();
  raceObserver = observeRace(raceId, run || window.B3Activity?.start({
    title: "Follow race", mode: simulated(state.currentRace) ? "demo" : "live",
  }));
  raceObserver.record(state.currentRace);
  if (!isRaceActive(state.currentRace)) return;
  raceObserver.once("start", "Arena", simulated(state.currentRace) ? "Simulation started" : "Race in progress");
  const es = new EventSource(`./api/races/${encodeURIComponent(raceId)}/stream`);
  state.eventSource = es;

  const markSseAlive = () => {
    if (es !== state.eventSource) return false;
    state.sseConnected = true;
    stopFallbackPolling();
    return true;
  };

  // Start fallback polling ONLY if SSE fails to open within 2.5s (e.g. proxy buffering/blocking).
  state.sseFallbackStartTimer = setTimeout(() => {
    if (!state.sseConnected && state.currentRace?.id === raceId && isRaceActive(state.currentRace)) {
      startFallbackPolling(raceId);
    }
  }, 2500);

  es.onopen = () => {
    if (!markSseAlive()) return;
  };

  const parseData = (e) => {
    try {
      return JSON.parse(e.data);
    } catch {
      return null;
    }
  };

  es.addEventListener("snapshot", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev?.payload?.race) return;
    state.activeVms = Number(ev.payload.active_vms ?? 0);
    renderRace(ev.payload.race);
  });

  es.addEventListener("race.started", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.activeVms = Number(ev.payload.active_vms ?? 0);
    renderRace(state.currentRace);
  });

  es.addEventListener("race.base_ready", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.activeVms = Number(ev.payload.active_vms ?? 1);
    if (isRaceActive(state.currentRace)) {
      state.currentRace.status = "forking";
    }
    state.currentRace.base_sandbox_id = ev.payload.base_sandbox_id;
    state.currentRace.boot_ms = ev.payload.boot_ms;
    state.currentRace.seed_ms = ev.payload.seed_ms;
    renderRace(state.currentRace);
  });

  es.addEventListener("race.forked", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.activeVms = Number(ev.payload.active_vms ?? state.currentRace.fork_count + 1);
    if (isRaceActive(state.currentRace)) {
      state.currentRace.status = "racing";
    }
    if (ev.payload.fork_ms !== undefined) state.currentRace.fork_ms = ev.payload.fork_ms;
    if (ev.payload.fork_mode !== undefined) state.currentRace.fork_mode = ev.payload.fork_mode;
    if (Array.isArray(ev.payload.fork_timing) && ev.payload.fork_timing.length > 0) {
      state.currentRace.fork_timing = ev.payload.fork_timing;
    }
    if (ev.payload.fork_fallback_reason !== undefined) {
      state.currentRace.fork_fallback_reason = ev.payload.fork_fallback_reason || null;
    }
    const nowIso = ev.ts || new Date().toISOString();
    for (const assign of ev.payload.lanes || []) {
      const lane = state.currentRace.lanes.find((l) => l.id === assign.lane_id);
      if (lane) {
        if (assign.sandbox_id) {
          lane.sandbox_id = assign.sandbox_id;
        }
        // Never downgrade a lane already in thinking/applying/testing/retrying/passed/failed back to forked,
        // and never overwrite an existing started_at timestamp on rolling wave updates.
        const currentRank = LANE_STATUS_RANK[lane.status] ?? 0;
        if (currentRank < LANE_STATUS_RANK.forked) {
          lane.status = "forked";
        }
        if (!lane.started_at) {
          lane.started_at = nowIso;
        }
      }
    }
    renderRace(state.currentRace);
  });

  es.addEventListener("lane.retry", (e) => {
    if (!markSseAlive()) return;
    const data = parseData(e)?.payload;
    const lane = state.currentRace?.lanes.find(l => l.id === data?.lane_id);
    if (!lane || !data.first_attempt || lane.attempt >= data.attempt ||
        lane.status === "passed" || lane.status === "failed") return;
    Object.assign(lane, {
      first_attempt: data.first_attempt, attempt: data.attempt, status: "retrying",
      sandbox_id: data.sandbox_id, candidate_code: null, diff_text: null,
      diff_additions: 0, diff_deletions: 0, exec_ms: null, exit_code: null, stdout: "", stderr: "",
    });
    renderRace(state.currentRace);
  });

  es.addEventListener("lane.status", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    const lane = state.currentRace.lanes.find((l) => l.id === ev.payload.lane_id);
    if (!lane || ev.payload.attempt < lane.attempt) return;
    const isAlreadyTerminal = lane.status === "passed" || lane.status === "failed";
    const incomingTerminal = ev.payload.status === "passed" || ev.payload.status === "failed";
    const nextStatus = isAlreadyTerminal && !incomingTerminal ? lane.status : ev.payload.status;
    Object.assign(lane, {
      status: nextStatus,
      started_at: lane.started_at || ev.ts,
      candidate_code: ev.payload.candidate_code ?? lane.candidate_code,
      diff_text: ev.payload.diff_text ?? lane.diff_text,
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
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    const lane = state.currentRace.lanes.find((l) => l.id === ev.payload.lane_id);
    if (!lane || !ev.payload.entry) return;
    lane.logs.push(ev.payload.entry);
    if (ev.payload.entry.stream === "harness") {
      const status = els.laneGrid.querySelector(`article[data-lane-id="${CSS.escape(lane.id)}"] [data-progress]`);
      if (status) status.textContent = laneDetail(lane);
      raceObserver?.record(state.currentRace);
    }
    if (els.diffDialog.open && state.modalLaneId === lane.id && state.modalDiffMode === "raw"
        && state.modalAttempt !== "first") renderModalDiffBody();
    appendLogDomOnly(lane.id, ev.payload.entry);
  });

  es.addEventListener("lane.completed", (e) => {
    if (!markSseAlive()) return;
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
        if (state.selectedAttempt !== "first") state.activeDiffLaneId = ev.payload.lane.id;
      }
      renderRace(state.currentRace);
    }
  });

  es.addEventListener("race.error", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (!ev || !state.currentRace) return;
    state.currentRace.status = "failed";
    state.currentRace.error_message = ev.payload.error || "Race failed";
    for (const lane of state.currentRace.lanes || []) {
      if (lane.status !== "passed" && lane.status !== "failed") {
        lane.status = "failed";
        if (!lane.error_message) {
          lane.error_message = state.currentRace.error_message;
        }
      }
    }
    renderRace(state.currentRace);
  });

  es.addEventListener("race.finished", (e) => {
    if (!markSseAlive()) return;
    const ev = parseData(e);
    if (ev?.payload?.race) {
      state.activeVms = Number(ev.payload.active_vms ?? 0);
      renderRace(ev.payload.race);
    }
    closeActiveStream();
    void loadHistory();
  });

  es.onerror = () => {
    if (state.eventSource !== es) return;
    state.sseConnected = false;
    if (state.currentRace && !isRaceActive(state.currentRace)) {
      closeActiveStream();
      return;
    }
    // Only fall back to DB polling while SSE is disconnected.
    startFallbackPolling(raceId);
  };
}

// ---------------- History & Strategy Leaderboard ----------------
let historyVersion = 0;
async function loadHistory(initial) {
  if (initial && historyVersion) return [];
  const version = ++historyVersion;
  try {
    const res = await (initial ?? fetch("./api/races?limit=30", { cache: "no-store" }));
    if (!res?.ok) return [];
    const data = await res.json();
    if (version !== historyVersion) return [];
    const races = data.races || [];
    const stats = data.stats || {};

    els.historyCountBadge.textContent = String(stats.total_races ?? races.length);
    const hasDemo = races.some(simulated);
    const partial = stats.total_races > races.length;
    document.getElementById("history-provenance").textContent = hasDemo
      ? "Includes simulated times and test results"
      : partial ? "All modes combined, including any simulations" : "All saved execution modes";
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
      <span class="b3-label">Avg lane setup</span>
      <span class="stat-mini-val is-accent">${escapeHtml(formatMs(stats.avg_fork_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="b3-label">Fastest setup</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.fastest_fork_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="b3-label">Fastest pass</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.fastest_pass_ms))}</span>
    </div>
  `;
}

function renderStrategyChart(rows) {
  if (!rows.length) {
    els.strategyChart.innerHTML =
      '<p class="b3-label" style="margin:0">Run a race to compare first passes and times.</p>';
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
              ${row.wins} first · ${row.passes}/${row.races} passed · avg ${escapeHtml(formatMs(row.avg_total_ms))}
            </span>
          </div>
          <svg class="chart-bar-svg" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(row.strategy_label)} first pass rate ${winPct} percent">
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
      '<tr><td colspan="7" class="empty-cell">No races recorded yet. Start a fork race above.</td></tr>';
    return;
  }

  els.racesTbody.innerHTML = races
    .map((r) => {
      const selected = B3UI.cn(state.currentRace?.id === r.id && "is-selected");
      const winnerLabel = r.winner_strategy
        ? `${r.winner_strategy} (${formatMs(r.winner_total_ms)})`
        : r.status === "failed"
          ? "No pass"
          : r.status;
      return `
        <tr class="${selected}" data-race-id="${escapeHtml(r.id)}">
          <th scope="row" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}${simulated(r) ? " · Simulated" : ["parallel_create", "sequential_reuse"].includes(r.fork_mode) ? " · Fallback" : ""}</th>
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

let raceSelection = 0;
async function loadRaceById(raceId, options = {}) {
  const shouldScroll = options.scroll !== false;
  const selection = ++raceSelection;
  try {
    const res = await fetch(`./api/races/${encodeURIComponent(raceId)}`, { cache: "no-store" });
    if (!res.ok) {
      showToast("Could not load race");
      return;
    }
    const data = await res.json();
    if (selection !== raceSelection) return;
    closeActiveStream();
    state.activeDiffLaneId = data.race.winner_lane_id || null;
    state.selectedAttempt = "latest";
    renderRace(data.race);
    if (isRaceActive(data.race)) {
      attachRaceStream(data.race.id);
    } else if (shouldScroll) {
      const race = data.race;
      const start = Date.parse(race.created_at);
      const recordedMs = Date.parse(race.finished_at) - start;
      const run = window.B3Activity?.start({
        title: "Replay · " + race.title,
        mode: simulated(race) ? "demo" : "live",
        recordedMs: Number.isFinite(recordedMs) ? recordedMs : 0,
      });
      observeRace(race.id, run, start).record(race);
    }
    if (shouldScroll) {
      els.raceSummary.scrollIntoView({ block: "start" });
    }
  } catch {
    showToast("Failed to fetch race details");
  }
}

function clearCurrentRaceView() {
  raceSelection++;
  closeActiveStream();
  stopElapsedLoop();
  state.currentRace = null;
  state.activeDiffLaneId = null;
  els.diffSection.hidden = true;
  els.raceErrorBanner.hidden = true;
  els.raceErrorBanner.textContent = "";
  els.raceFallbackBanner.hidden = true;
  els.raceFallbackBanner.textContent = "";
  els.pitRaceTitle.textContent = "";
  els.btnExportMd.disabled = true;
  els.btnExportJson.disabled = true;
  els.btnTimingDrawer.hidden = true;
  els.btnHistoryTiming.hidden = true;
  els.kpiBootMs.innerHTML = `--<span class="kpi-unit"> ms</span>`;
  els.kpiForkMs.innerHTML = `--<span class="kpi-unit"> ms</span>`;
  els.kpiForkSub.textContent = "Copy-on-write clone";
  els.kpiWinnerName.textContent = "Standby";
  els.kpiWinnerSub.textContent = "Fastest passing lane wins";
  els.kpiPassRate.textContent = "--";
  els.kpiCleanupSub.textContent = "Automatic teardown";
  els.raceStatusBanner.dataset.tone = "live";
  els.raceStatusBanner.innerHTML = `<span id="race-status-text">Ready</span>`;
  syncRuntimePill();
  updateForkCountUI();
}

async function deleteRaceById(raceId) {
  const confirmed = await B3UI.confirm({
    title: "Delete this race?",
    description: "Its results and patches will be permanently removed from history.",
    confirmLabel: "Delete race",
    cancelLabel: "Cancel",
    destructive: true,
  });
  if (!confirmed) return;
  try {
    const res = await fetch(`./api/races/${encodeURIComponent(raceId)}`, { method: "DELETE" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.detail || "Could not delete race");
      return;
    }
    if (state.currentRace?.id === raceId) {
      clearCurrentRaceView();
    }
    showToast("Race deleted");
    await loadHistory();
  } catch {
    showToast("Delete failed");
  }
}

// ---------------- Export Helpers ----------------
function exportRaceMarkdown() {
  closeMenus();
  const race = state.currentRace;
  if (!race) return;
  const winLane = race.lanes.find((l) => l.id === race.winner_lane_id);
  const sandboxCounts = resolveSandboxCounts(race);
  const lines = [
    `# B3IQ Fork Arena Report — ${race.title}`,
    "",
    `> ${race.solver === "harness" ? "Managed harnesses" : "Strategies"} · ${executionLabel(race)}`,
    `> ${testSummary(race)}`,
    "",
    `- Race ID: \`${race.id}\``,
    `- Model: \`${race.model}\``,
    `- Runtime: \`${race.language}\``,
    `- Base MicroVM Boot: **${formatMs(race.boot_ms)}**`,
    `- Lane setup (${race.fork_mode}): **${formatMs(race.fork_ms)}**`,
    ...(race.fork_fallback_reason ? [`- Fallback reason: ${race.fork_fallback_reason}`] : []),
    `- Teardown: ${sandboxCounts.cleaned}/${sandboxCounts.total} VMs cleaned in ${formatMs(race.cleanup_ms)}`,
    `- First pass: **${race.winner_strategy || "None"}** (${formatMs(race.winner_total_ms)})`,
    `- Lane results: ${testSummary(race)}`,
    "",
    "## Shared test results",
    "",
    "| Lane | Solver | First | Retry | Exit | Infer | Tests | Total | Delta |",
    "| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
    ...race.lanes.map(
      (l) =>
        `| L0${l.lane_index + 1} | ${l.strategy_label} | ${testAttempts(l).map(value => value || "—").join(" | ")} | ${l.exit_code ?? "—"} | ${formatMs(l.infer_ms)} | ${formatMs(l.exec_ms)} | ${formatMs(l.total_ms)} | +${l.diff_additions}/-${l.diff_deletions} |`,
    ),
  ];

  if (race.brief) appendCode("Repair brief", "text", race.brief);
  function appendCode(title, language, content) {
    const runs = content.match(/`+/g) || [];
    const fence = "`".repeat(runs.reduce((n, run) => Math.max(n, run.length + 1), 3));
    lines.push("", `## ${title}`, "", fence + language, content, fence);
  }
  if (race.test_code) {
    appendCode("Shared test suite", race.language, race.test_code);
  }
  if (winLane?.diff_text) {
    appendCode("Winning Unified Diff", "diff", winLane.diff_text.trimEnd());
  }
  downloadFile(`${race.id}-report.md`, `${lines.join("\n")}\n`, "text/markdown;charset=utf-8");
  showToast("Exported Markdown report");
}

function exportRaceJson() {
  closeMenus();
  const race = state.currentRace;
  if (!race) return;
  const report = {
    ...race,
    evidence: {
      simulated: simulated(race),
      execution: executionLabel(race),
      summary: testSummary(race),
      attempts: race.lanes.map(lane => ({ lane_id: lane.id, results: testAttempts(lane) })),
    },
  };
  downloadFile(`${race.id}-trace.json`, JSON.stringify(report, null, 2), "application/json;charset=utf-8");
  showToast("Exported JSON telemetry");
}

// ---------------- Event Bindings ----------------
function bindEvents() {
  document.getElementById("race-preview").addEventListener("click", () =>
    renderIdleLanes(state.demoMode || Boolean(els.laneGrid.querySelector(".start-grid"))));
  document.getElementById("btn-suite").addEventListener("click", event => {
    const source = document.getElementById("suite-source");
    source.hidden = !source.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!source.hidden));
    event.currentTarget.textContent = source.hidden ? "View shared tests" : "Hide shared tests";
  });
  document.getElementById("switch-strategies").addEventListener("click", () => {
    chooseSolver("strategy");
    els.brief.focus();
    document.querySelector(".deck-card").scrollIntoView({block:"start"});
  });
  els.btnThemeToggle.addEventListener("click", toggleColorScheme);

  els.btnHistoryJump.addEventListener("click", () => {
    document.getElementById("history-section")?.scrollIntoView({ behavior: "smooth" });
  });

  els.presetBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset-id]");
    if (btn) selectPreset(btn.dataset.presetId);
  });

  for (const btn of document.querySelectorAll("[data-solver]")) {
    btn.addEventListener("click", () => chooseSolver(btn.dataset.solver));
  }
  els.brief.addEventListener("input", updateBrief);
  els.inputTitle.addEventListener("input", updateBrief);
  els.selectLanguage.addEventListener("change", updateEditorMeta);
  els.inputSource.addEventListener("input", updateEditorMeta);
  els.inputTest.addEventListener("input", updateEditorMeta);

  els.forkCountSeg.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-fork-count]");
    if (btn) setForkCount(Number(btn.dataset.forkCount));
  });

  for (const editor of [els.inputSource, els.inputTest]) {
    editor.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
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
    setEditorsCollapsed(!els.editorDrawer.hidden);
  });

  els.btnResetPreset.addEventListener("click", () => {
    if (state.activePresetId) {
      selectPreset(state.activePresetId);
      showToast("Preset code restored");
    }
  });

  els.raceForm.addEventListener("submit", launchRace);
  els.btnNewRace?.addEventListener("click", () => {
    if (isRaceActive(state.currentRace)) return;
    clearCurrentRaceView();
    hideFormError();
    els.btnLaunch.focus();
  });
  els.btnTimingDrawer.addEventListener("click", () => {
    closeMenus();
    openTimingDialog();
  });
  els.btnHistoryTiming.addEventListener("click", openTimingDialog);
  els.btnExportMd.addEventListener("click", exportRaceMarkdown);
  els.btnExportJson.addEventListener("click", exportRaceJson);
  els.btnRefreshHistory.addEventListener("click", () => void loadHistory());

  document.addEventListener("click", (e) => {
    if (!e.target.closest("details.b3-menu")) {
      closeMenus();
    }
  });

  els.laneGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn || !state.currentRace) return;
    const laneId = btn.dataset.laneId;
    const lane = state.currentRace.lanes.find((l) => l.id === laneId);
    if (!lane) return;
    if (btn.dataset.action === "receipt" || (btn.dataset.action === "select-patch" && lane.candidate_code)) {
      state.selectedAttempt = btn.dataset.view || "latest";
      state.compareFirst = true;
      state.activeDiffLaneId = lane.id;
      renderDiffSection(state.currentRace);
    } else if (btn.dataset.action === "inspect-log") {
      state.modalDiffMode = "raw";
      syncModalDiffButtons("raw");
      openDiffDialog(lane.id);
    } else if (btn.dataset.action === "inspect-lane") {
      state.modalDiffMode = "split";
      syncModalDiffButtons("split");
      if (lane.candidate_code) {
        state.activeDiffLaneId = lane.id;
        state.selectedAttempt = "latest";
        renderDiffSection(state.currentRace);
      }
      openDiffDialog(lane.id);
    } else if (btn.dataset.action === "copy-lane" && lane.candidate_code) {
      void copyText(lane.candidate_code, `Copied ${lane.strategy_short} patch`);
    }
  });

  for (const btn of document.querySelectorAll("[data-diff-mode]")) {
    btn.addEventListener("click", () => {
      state.compareFirst = false;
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
      syncModalDiffButtons(state.modalDiffMode);
      renderModalDiffBody();
    });
  }

  document.getElementById("compare-first").addEventListener("click", () => {
    state.compareFirst = true;
    renderDiffSection(state.currentRace);
  });

  els.btnCopyPatch.addEventListener("click", () => {
    const lane = inspectedAttempt(state.currentRace?.lanes.find((l) => l.id === state.activeDiffLaneId), state.selectedAttempt);
    if (lane?.candidate_code) void copyText(lane.candidate_code, "Patched source copied");
  });

  els.btnOpenDiffModal.addEventListener("click", () => {
    state.modalDiffMode = state.diffMode;
    syncModalDiffButtons(state.diffMode);
    if (state.activeDiffLaneId) openDiffDialog(state.activeDiffLaneId, state.selectedAttempt);
  });

  els.attemptPicker.addEventListener("click", (e) => {
    const button = e.target.closest("[data-attempt]");
    if (!button || button.dataset.attempt === state.modalAttempt) return;
    state.modalAttempt = button.dataset.attempt;
    openDiffDialog(state.modalLaneId);
    els.diffDialogBody.scrollTop = 0;
  });

  els.btnModalCopy.addEventListener("click", () => {
    const lane = inspectedAttempt(state.currentRace?.lanes.find(l => l.id === state.modalLaneId));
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
    if (e.defaultPrevented || e.target.closest('[role="combobox"], [role="listbox"], [role="alertdialog"]')) return;
    if (e.key === "Escape") {
      closeMenus();
      return;
    }
    if (
      (e.metaKey || e.ctrlKey) &&
      e.key === "Enter" &&
      !els.btnLaunch.disabled &&
      !state.isLaunching &&
      !isRaceActive(state.currentRace)
    ) {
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
      tag !== "TEXTAREA"
    ) {
      document.getElementById("history-section")?.scrollIntoView({ behavior: "smooth" });
    }
  });
}

// ---------------- Bootstrap ----------------
installDialogFallbacks();
bindEvents();
setForkCount(2);
void fetchHealth();
void loadInitialData();
