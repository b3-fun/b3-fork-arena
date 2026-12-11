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
  activeVms: 0,
  forkClientStartMs: null,
  timerRaf: null,
  demoMode: false,
};

const els = {
  runtimePill: document.getElementById("runtime-pill"),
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
  forkCountOutput: document.getElementById("fork-count-output"),
  btnLaunch: document.getElementById("btn-launch"),
  btnLaunchLabel: document.getElementById("btn-launch-label"),
  formError: document.getElementById("form-error"),
  editorGrid: document.getElementById("editor-grid"),
  btnToggleEditors: document.getElementById("btn-toggle-editors"),
  btnResetPreset: document.getElementById("btn-reset-preset"),
  sourceFilenameLabel: document.getElementById("source-filename-label"),
  testFilenameLabel: document.getElementById("test-filename-label"),
  sourceLinesLabel: document.getElementById("source-lines-label"),
  testLinesLabel: document.getElementById("test-lines-label"),
  inputSource: document.getElementById("input-source"),
  inputTest: document.getElementById("input-test"),

  pitHeading: document.getElementById("pit-heading"),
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

// ---------------- Theme Toggle (Modern Web Guidance) ----------------
function getSystemScheme() {
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function getStoredScheme() {
  try {
    const v = localStorage.getItem("color-scheme");
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
}

function applySchemeMeta(scheme) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", scheme ?? "dark light");
  }
}

function toggleColorScheme() {
  const stored = getStoredScheme();
  const sys = getSystemScheme();
  const rendered = stored ?? sys;
  const target = rendered === "dark" ? "light" : "dark";

  try {
    if (target === sys) {
      localStorage.removeItem("color-scheme");
      applySchemeMeta(null);
    } else {
      localStorage.setItem("color-scheme", target);
      applySchemeMeta(target);
    }
  } catch {
    applySchemeMeta(target);
  }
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
  if (num < 10_000) return `${Math.round(num)} ms`;
  return `${(num / 1000).toFixed(2)} s`;
}

function formatShortSandbox(id) {
  if (!id) return "pending";
  return id.length > 18 ? `${id.slice(0, 12)}...${id.slice(-4)}` : id;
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
      els.runtimePill.className = "status-pill status-warn";
      els.runtimeLabel.textContent = `DEMO MODE · ${data.model}`;
    } else if (data.ok) {
      const host = String(data.api_url || "").replace(/^https?:\/\//, "");
      els.runtimePill.className = "status-pill status-pass";
      els.runtimeLabel.textContent = `B3IQ ${host} · ${data.model}`;
    } else {
      els.runtimePill.className = "status-pill status-fail";
      els.runtimeLabel.textContent = "Database unavailable";
    }
  } catch {
    els.runtimePill.className = "status-pill status-fail";
    els.runtimeLabel.textContent = "Server unreachable";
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
    .map(
      (p) => `
      <button
        type="button"
        role="tab"
        class="preset-pill"
        data-preset-id="${escapeHtml(p.id)}"
        aria-selected="${p.id === state.activePresetId ? "true" : "false"}"
      >
        <span>${escapeHtml(p.title)}</span>
        <span class="lang-chip">${p.language === "python" ? "PY" : "JS"}</span>
      </button>
    `,
    )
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

function updateForkSliderUI() {
  const count = Number(els.inputForkCount.value);
  els.forkCountOutput.textContent = `${count} VMs`;
  els.btnLaunchLabel.textContent = `Launch ${count}x Fork Race`;
  els.kpiForkHeading.textContent = `${count}x FIRECRACKER FORK`;
  els.pitHeading.textContent = `${count}-Lane Racing Pit Wall`;
  if (!CSS.supports("accent-color", "auto")) {
    const pct = ((count - 2) / 3) * 100;
    els.inputForkCount.style.setProperty("--progress", `${pct}%`);
  }
  if (!state.currentRace) {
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
  els.btnToggleEditors.textContent = collapsed ? "Show editors" : "Collapse editors";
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
        <div class="lane-rail"><div class="lane-rail-fill"></div></div>
        <div class="lane-head">
          <div class="lane-head-top">
            <span class="lane-num">LANE 0${i + 1} · T=${s.temperature}</span>
            <span class="status-pill status-neutral"><span class="status-dot"></span>STANDBY</span>
          </div>
          <div class="lane-title">${escapeHtml(s.label)}</div>
          <div class="lane-sbx">
            <span class="lane-sbx-id">awaiting fork</span>
            <span>attempt 0/2</span>
          </div>
        </div>
        <div class="lane-metrics tabular-nums">
          <div class="lane-metric"><span class="lane-metric-k">Elapsed</span><span class="lane-metric-v">--</span></div>
          <div class="lane-metric"><span class="lane-metric-k">Infer</span><span class="lane-metric-v">--</span></div>
          <div class="lane-metric"><span class="lane-metric-k">Tests</span><span class="lane-metric-v">--</span></div>
        </div>
        <div class="lane-terminal"><span class="term-line term-system">${escapeHtml(s.summary)}</span></div>
        <div class="lane-footer">
          <span class="mono-subtle">ready</span>
          <div class="lane-actions">
            <button type="button" class="btn btn-ghost btn-xs" disabled>Diff</button>
          </div>
        </div>
      </article>
    `,
    )
    .join("");
}

function statusPillMeta(lane) {
  switch (lane.status) {
    case "queued":
      return { cls: "status-neutral", label: "QUEUED" };
    case "forked":
      return { cls: "status-run", label: "FORKED" };
    case "thinking":
      return { cls: "status-run", label: "THINKING" };
    case "retrying":
      return { cls: "status-warn", label: `RETRY ${lane.attempt}/${lane.max_attempts}` };
    case "testing":
      return { cls: "status-run", label: "TESTING" };
    case "passed":
      return { cls: "status-pass", label: lane.is_winner ? "P1 PASSED" : "PASSED" };
    case "failed":
      return { cls: "status-fail", label: "FAILED" };
    default:
      return { cls: "status-neutral", label: String(lane.status).toUpperCase() };
  }
}

function renderRace(race) {
  state.currentRace = race;
  els.laneGrid.style.setProperty("--lanes", String(race.fork_count));
  els.pitHeading.textContent = `${race.fork_count}-Lane Racing Pit Wall · ${race.title}`;

  // Top KPI updates
  els.kpiBootMs.innerHTML =
    race.boot_ms !== null
      ? `${Math.round(race.boot_ms)}<span class="kpi-unit">ms</span>`
      : `--<span class="kpi-unit">ms</span>`;
  els.kpiBaseId.textContent = race.base_sandbox_id ? formatShortSandbox(race.base_sandbox_id) : "booting...";
  els.kpiSeedSub.textContent =
    race.seed_ms !== null
      ? `Seeded source + tests in ${formatMs(race.seed_ms)} · egress deny`
      : "1 base VM · egress deny · 0 secrets";

  els.kpiForkHeading.textContent = `${race.fork_count}x FIRECRACKER FORK`;
  els.kpiForkMs.innerHTML =
    race.fork_ms !== null
      ? `${race.fork_ms < 100 ? race.fork_ms.toFixed(1) : Math.round(race.fork_ms)}<span class="kpi-unit">ms</span>`
      : `--<span class="kpi-unit">ms</span>`;

  if (race.fork_mode === "parallel_create") {
    els.kpiForkMode.textContent = "PARALLEL FALLBACK";
    els.kpiForkMode.className = "mode-tag mode-tag-warn";
    els.kpiForkSub.textContent = race.fork_fallback_reason || "Node fell back to parallel sandbox create";
  } else if (race.fork_mode === "demo") {
    els.kpiForkMode.textContent = "DEMO COW FORK";
    els.kpiForkMode.className = "mode-tag";
    els.kpiForkSub.textContent = "Simulated COW fork (DEMO_MODE=1)";
  } else {
    els.kpiForkMode.textContent = "COW FORK";
    els.kpiForkMode.className = "mode-tag";
    const coldSpeedup =
      race.boot_ms && race.fork_ms && race.fork_ms > 0 && race.boot_ms >= 200
        ? (race.boot_ms * race.fork_count) / race.fork_ms
        : null;
    els.kpiForkSub.textContent =
      coldSpeedup && coldSpeedup >= 1.5
        ? `${coldSpeedup.toFixed(1)}x faster than ${race.fork_count} cold boots`
        : "Copy-on-write memory + disk clone · 0s install";
  }

  els.btnTimingDrawer.hidden = !(Array.isArray(race.fork_timing) && race.fork_timing.length > 0);

  const isRunning = race.status === "booting" || race.status === "forking" || race.status === "racing";
  els.kpiActiveVms.textContent = String(isRunning ? state.activeVms : 0);
  if (isRunning) {
    els.kpiVmBadge.textContent = `${race.sandboxes_total || state.activeVms} live`;
    els.kpiCleanupSub.textContent = "Isolated microVMs running · zero egress";
  } else if (race.sandboxes_total > 0) {
    els.kpiVmBadge.textContent = `${race.sandboxes_cleaned}/${race.sandboxes_total} torn down`;
    els.kpiCleanupSub.textContent = `Cleaned in ${formatMs(race.cleanup_ms)} · 0 orphan VMs`;
  } else {
    els.kpiVmBadge.textContent = "idle";
    els.kpiCleanupSub.textContent = "Guaranteed automatic teardown";
  }

  if (race.winner_strategy) {
    els.kpiWinnerName.textContent = race.winner_strategy;
    const winLane = race.lanes.find((l) => l.id === race.winner_lane_id);
    els.kpiWinAttempt.textContent = winLane ? `attempt ${winLane.attempt}/${winLane.max_attempts}` : "P1";
    els.kpiWinnerSub.textContent = `Solved in ${formatMs(race.winner_total_ms)} · tests ${formatMs(race.winner_exec_ms)}`;
  } else if (isRunning) {
    els.kpiWinnerName.textContent = "Racing...";
    els.kpiWinAttempt.textContent = "live";
    els.kpiWinnerSub.textContent = "First lane with exit code 0 takes P1";
  } else {
    els.kpiWinnerName.textContent = "No Passing Patch";
    els.kpiWinAttempt.textContent = "0 passed";
    els.kpiWinnerSub.textContent = "Inspect lane logs below to see failure traces";
  }

  // Status banner
  if (race.status === "completed") {
    els.raceStatusBanner.className = "status-pill status-pass";
    const passed = race.lanes.filter((l) => l.status === "passed").length;
    els.raceStatusText.textContent = `Finished · ${passed}/${race.fork_count} passed`;
  } else if (race.status === "failed") {
    els.raceStatusBanner.className = "status-pill status-fail";
    els.raceStatusText.textContent = "Race failed";
  } else {
    els.raceStatusBanner.className = "status-pill status-run";
    els.raceStatusText.textContent =
      race.status === "booting"
        ? "Booting base Firecracker VM..."
        : race.status === "forking"
          ? `Forking ${race.fork_count} microVMs...`
          : `Racing ${race.fork_count} parallel strategies...`;
  }

  if (race.error_message) {
    els.raceErrorBanner.textContent = race.error_message;
    els.raceErrorBanner.hidden = false;
  } else {
    els.raceErrorBanner.hidden = true;
  }

  els.btnExportMd.disabled = false;
  els.btnExportJson.disabled = false;

  // Render lane columns
  els.laneGrid.innerHTML = race.lanes.map((lane) => renderLaneCardHtml(lane)).join("");
  scrollActiveTerminals();

  // Show diff workbench if any lane has candidate code
  const lanesWithCode = race.lanes.filter((l) => Boolean(l.candidate_code));
  if (lanesWithCode.length > 0) {
    if (
      !state.activeDiffLaneId ||
      !lanesWithCode.some((l) => l.id === state.activeDiffLaneId)
    ) {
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
  const pill = statusPillMeta(lane);
  const isActive = ["forked", "thinking", "retrying", "testing"].includes(lane.status);
  const classes = [
    "lane-col",
    isActive ? "is-active" : "",
    lane.status === "passed" ? "is-passed" : "",
    lane.status === "failed" ? "is-failed" : "",
    lane.is_winner ? "is-winner" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const logsHtml =
    lane.logs && lane.logs.length > 0
      ? lane.logs
          .map(
            (entry) =>
              `<span class="term-line term-${escapeHtml(entry.stream)}">${escapeHtml(entry.text)}</span>`,
          )
          .join("\n")
      : `<span class="term-line term-system">Waiting for microVM fork...</span>`;

  const elapsedVal =
    lane.total_ms !== null
      ? formatMs(lane.total_ms)
      : lane.started_at
        ? formatMs(Math.max(0, Date.now() - Date.parse(lane.started_at)))
        : "--";

  const hasPatch = Boolean(lane.candidate_code);

  return `
    <article class="${classes}" data-lane-id="${escapeHtml(lane.id)}">
      <div class="lane-rail"><div class="lane-rail-fill"></div></div>
      ${
        lane.is_winner
          ? `<div class="lane-winner-banner"><span>P1 · FASTEST PASS</span><span>${escapeHtml(formatMs(lane.total_ms))}</span></div>`
          : ""
      }
      <div class="lane-head">
        <div class="lane-head-top">
          <span class="lane-num">LANE 0${lane.lane_index + 1} · T=${lane.temperature}</span>
          <span class="status-pill ${pill.cls}"><span class="status-dot"></span>${escapeHtml(pill.label)}</span>
        </div>
        <div class="lane-title">${escapeHtml(lane.strategy_label)}</div>
        <div class="lane-sbx">
          <span class="lane-sbx-id" title="${escapeHtml(lane.sandbox_id || "")}">${escapeHtml(formatShortSandbox(lane.sandbox_id))}</span>
          <span class="tabular-nums">att ${lane.attempt}/${lane.max_attempts}</span>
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

      <div class="lane-terminal" data-lane-terminal="${escapeHtml(lane.id)}">${logsHtml}</div>

      <div class="lane-footer">
        <span class="diff-stat-chip tabular-nums">
          ${
            hasPatch
              ? `<span class="stat-add">+${lane.diff_additions}</span><span class="stat-del">-${lane.diff_deletions}</span>`
              : `<span class="mono-subtle">no patch yet</span>`
          }
        </span>
        <div class="lane-actions">
          <button type="button" class="btn btn-ghost btn-xs" data-action="inspect-lane" data-lane-id="${escapeHtml(lane.id)}" ${hasPatch ? "" : "disabled"}>
            Diff
          </button>
          <button type="button" class="btn btn-ghost btn-xs" data-action="copy-lane" data-lane-id="${escapeHtml(lane.id)}" ${hasPatch ? "" : "disabled"}>
            Copy
          </button>
        </div>
      </div>
    </article>
  `;
}

function appendLogDomOnly(laneId, entry) {
  const term = els.laneGrid.querySelector(`[data-lane-terminal="${CSS.escape(laneId)}"]`);
  if (!term) return;
  const nearBottom = term.scrollHeight - term.scrollTop - term.clientHeight < 48;
  const span = document.createElement("span");
  span.className = `term-line term-${entry.stream}`;
  span.textContent = entry.text;
  if (term.childNodes.length > 0) {
    term.appendChild(document.createTextNode("\n"));
  }
  term.appendChild(span);
  if (nearBottom) {
    term.scrollTop = term.scrollHeight;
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

// ---------------- Diff Rendering (Unified & Side-by-Side) ----------------
function renderDiffSection(race) {
  els.diffSection.hidden = false;
  const lanesWithCode = race.lanes.filter((l) => Boolean(l.candidate_code));
  els.diffLaneTabs.innerHTML = lanesWithCode
    .map((lane) => {
      const selected = lane.id === state.activeDiffLaneId;
      const badge = lane.is_winner ? "P1" : lane.status === "passed" ? "PASS" : "FAIL";
      return `
        <button
          type="button"
          role="tab"
          class="diff-tab"
          data-diff-lane-id="${escapeHtml(lane.id)}"
          aria-selected="${selected ? "true" : "false"}"
        >
          <span>L0${lane.lane_index + 1} ${escapeHtml(lane.strategy_short)}</span>
          <span class="mono-badge">${badge}</span>
        </button>
      `;
    })
    .join("");

  const activeLane = lanesWithCode.find((l) => l.id === state.activeDiffLaneId) || lanesWithCode[0];
  if (!activeLane) return;

  els.diffMetaStrip.innerHTML = `
    <span><strong>${escapeHtml(activeLane.strategy_label)}</strong></span>
    <span>Exit code: <strong>${activeLane.exit_code ?? "--"}</strong></span>
    <span>Total: <strong>${formatMs(activeLane.total_ms)}</strong></span>
    <span>Tests: <strong>${formatMs(activeLane.exec_ms)}</strong></span>
    <span>Delta: <strong class="stat-add">+${activeLane.diff_additions}</strong> / <strong class="stat-del">-${activeLane.diff_deletions}</strong></span>
  `;

  els.diffViewport.innerHTML = buildDiffMarkup(race.source_code, activeLane, state.diffMode);
}

function buildDiffMarkup(originalSource, lane, mode) {
  if (mode === "source") {
    const lines = String(lane.candidate_code || "").split("\n");
    const rows = lines
      .map(
        (line, idx) =>
          `<tr><td class="diff-lineno">${idx + 1}</td><td>${escapeHtml(line)}</td></tr>`,
      )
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

  // Side-by-side view comparing original buggy source against candidate patch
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
        <div class="split-pane-head">Original buggy source (${beforeLines.length} lines)</div>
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
  els.diffDialogEyebrow.textContent = `LANE 0${lane.lane_index + 1} · ${lane.is_winner ? "P1 WINNER" : lane.status.toUpperCase()}`;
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
      Raw HTTP <code>Server-Timing</code> phases reported by B3IQ during <code>POST /v1/sandboxes/${escapeHtml(
        formatShortSandbox(race.base_sandbox_id),
      )}/fork</code> (${race.fork_count}x microVMs).
    </p>
    <div class="timing-list tabular-nums">
      ${race.fork_timing
        .map((phase) => {
          const pct = Math.max(2, Math.min(100, (phase.dur_ms / maxDur) * 100));
          return `
            <div class="timing-row">
              <div class="timing-row-top">
                <span>${escapeHtml(phase.name)}</span>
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
  els.btnLaunchLabel.textContent = "Launching...";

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
    renderRace(data.race);
    attachRaceStream(data.race.id);
    document.getElementById("pit-wall")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    showFormError(err instanceof Error ? err.message : "Failed to launch race");
  } finally {
    els.btnLaunch.disabled = false;
    updateForkSliderUI();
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

  // Lightweight polling fallback guarantees real-time pit-wall updates even through SSE-buffering proxies.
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
      // ignore transient poll failures while SSE is active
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
    // Keep existing UI state on transient refresh errors.
    return [];
  }
}

function renderStats(stats) {
  els.statsStrip.innerHTML = `
    <div class="stat-mini">
      <span class="eyebrow">AVG BASE BOOT</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.avg_boot_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="eyebrow">AVG 5x FORK</span>
      <span class="stat-mini-val" style="color:var(--b3-blue)">${escapeHtml(formatMs(stats.avg_fork_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="eyebrow">FASTEST FORK</span>
      <span class="stat-mini-val">${escapeHtml(formatMs(stats.fastest_fork_ms))}</span>
    </div>
    <div class="stat-mini">
      <span class="eyebrow">FASTEST WIN</span>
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
            <span class="mono-subtle tabular-nums">
              ${row.wins}W / ${row.passes}P of ${row.races} (${winPct}% win · avg ${escapeHtml(formatMs(row.avg_total_ms))})
            </span>
          </div>
          <svg class="chart-bar-svg" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(row.strategy_label)} win rate ${winPct} percent">
            <rect x="0" y="0" width="100" height="6" rx="2" fill="var(--bg-elevated)" />
            <rect x="0" y="0" width="${passPct}" height="6" rx="2" fill="var(--status-pass)" opacity="0.35" />
            <rect x="0" y="0" width="${winPct}" height="6" rx="2" fill="var(--b3-blue)" />
          </svg>
        </div>
      `;
    })
    .join("");
}

function renderHistoryTable(races) {
  if (!races.length) {
    els.racesTbody.innerHTML =
      '<tr><td colspan="7" class="empty-cell">No races recorded yet. Launch a 5x fork race above.</td></tr>';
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
          <td class="mono-subtle">${r.language === "python" ? "PY" : "JS"}</td>
          <td class="tabular-nums mono-subtle">${escapeHtml(formatMs(r.boot_ms))}</td>
          <td class="tabular-nums" style="font-family:var(--font-mono);color:var(--b3-blue);font-weight:600">${escapeHtml(formatMs(r.fork_ms))}</td>
          <td>${escapeHtml(winnerLabel)}</td>
          <td class="tabular-nums mono-subtle">${r.passed_count}/${r.fork_count}</td>
          <td>
            <button type="button" class="btn btn-ghost btn-xs" data-action="load-race" data-race-id="${escapeHtml(r.id)}">Replay</button>
            <button type="button" class="btn btn-danger-soft btn-xs" data-action="delete-race" data-race-id="${escapeHtml(r.id)}">Delete</button>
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
      renderIdleLanes();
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
  const lines = [
    `# B3IQ Fork Arena Report — ${race.title}`,
    "",
    `- Race ID: \`${race.id}\``,
    `- Model: \`${race.model}\``,
    `- Runtime: \`${race.language}\``,
    `- Base MicroVM Boot: **${formatMs(race.boot_ms)}**`,
    `- ${race.fork_count}x Firecracker Fork (${race.fork_mode}): **${formatMs(race.fork_ms)}**`,
    `- Teardown: ${race.sandboxes_cleaned}/${race.sandboxes_total} VMs cleaned in ${formatMs(race.cleanup_ms)}`,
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
  els.inputForkCount.addEventListener("input", updateForkSliderUI);

  // Support Tab indentation in code editors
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
        b.classList.toggle("is-active", b === btn);
      }
      if (state.currentRace) renderDiffSection(state.currentRace);
    });
  }

  for (const btn of document.querySelectorAll("[data-modal-diff-mode]")) {
    btn.addEventListener("click", () => {
      state.modalDiffMode = btn.dataset.modalDiffMode;
      for (const b of document.querySelectorAll("[data-modal-diff-mode]")) {
        b.classList.toggle("is-active", b === btn);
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

  // Keyboard shortcuts: Cmd/Ctrl + Enter launches a race; H jumps to history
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
updateForkSliderUI();
void fetchHealth();
void loadInitialData();
