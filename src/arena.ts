import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { B3IQError, parseConcurrencySlots } from "./b3iq.ts";
import type { B3IQClient, SandboxInfo } from "./b3iq.ts";
import type { AppConfig } from "./config.ts";
import type { ArenaDB } from "./db.ts";
import { createUnifiedDiff } from "./diff.ts";
import { calendarContract, planRepair, type Repair } from "./repairs.ts";
import { HarnessExitedError, harnessStrategies, runHarness } from "./harness.ts";
import { findPresetById, runtimeSpecForLanguage } from "./presets.ts";
import {
  buildInitialMessages,
  buildRetryMessages,
  extractCodeFromCompletion,
  readSuiteResult,
  repairRegion,
  suiteSize,
  selectStrategies,
} from "./strategies.ts";
import type {
  CreateRaceInput,
  ForkMode,
  LaneLogEntry,
  LaneRecord,
  RaceEvent,
  RaceRecord,
  ServerTimingPhase,
} from "./types.ts";

const WORKSPACE_DIR = "/workspace/arena";
const MAX_ATTEMPTS = 2;

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

function errorMessage(err: unknown): string {
  if (err instanceof B3IQError) return `${err.code} (HTTP ${err.status}): ${err.detail}`;
  if (err instanceof Error) return err.message;
  return String(err);
}

export class RaceInProgressError extends Error {
  readonly activeRaceId: string;

  constructor(activeRaceId: string) {
    super(`A race (${activeRaceId}) is already in progress. Wait for it to finish before launching another.`);
    this.name = "RaceInProgressError";
    this.activeRaceId = activeRaceId;
  }
}

function shouldFallbackToParallelCreate(err: unknown): boolean {
  if (!(err instanceof B3IQError)) return false;
  if (err.status === 404 || err.status === 501) return true;
  if (err.status === 409 && err.code.includes("fork")) return true;
  return false;
}

class AsyncSemaphore {
  #permits: number;
  readonly #waiters: Array<() => void> = [];
  constructor(permits: number) {
    this.#permits = Math.max(1, permits);
  }
  async acquire(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    if (this.#permits > 0) {
      this.#permits -= 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const idx = this.#waiters.indexOf(wake);
        if (idx >= 0) this.#waiters.splice(idx, 1);
        reject(signal?.reason ?? new Error("Aborted"));
      };
      const wake = () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.#waiters.push(wake);
    });
  }
  release(): void {
    const next = this.#waiters.shift();
    if (next) next();
    else this.#permits += 1;
  }
}

export class ForkArenaEngine {
  // Don't send later turns back to a process host that just failed. This
  // preference lasts for this service process. Both keys are fixed and reused.
  #claudeRecovery = false;
  readonly #config: AppConfig;
  readonly #db: ArenaDB;
  readonly #b3iq: B3IQClient;
  readonly #bus = new EventEmitter();
  readonly #activeSandboxes = new Set<string>();
  readonly #runningControllers = new Map<string, AbortController>();
  readonly #inFlightPromises = new Map<string, Promise<RaceRecord>>();

  constructor(config: AppConfig, db: ArenaDB, b3iq: B3IQClient) {
    this.#config = config;
    this.#db = db;
    this.#b3iq = b3iq;
    this.#bus.setMaxListeners(200);
  }

  get activeSandboxCount(): number {
    return this.#activeSandboxes.size;
  }

  get runningRaceCount(): number {
    return this.#runningControllers.size;
  }

  get activeRaceId(): string | null {
    const first = this.#runningControllers.keys().next();
    return first.done ? null : first.value;
  }

  isRaceRunning(raceId: string): boolean {
    return this.#runningControllers.has(raceId);
  }

  subscribe(raceId: string, listener: (event: RaceEvent) => void): () => void {
    const channel = `race:${raceId}`;
    this.#bus.on(channel, listener);
    return () => {
      this.#bus.off(channel, listener);
    };
  }

  #emit(raceId: string, type: RaceEvent["type"], payload: Record<string, unknown>): void {
    const event: RaceEvent = {
      type,
      race_id: raceId,
      ts: new Date().toISOString(),
      payload,
    };
    this.#bus.emit(`race:${raceId}`, event);
  }

  /**
   * Creates a race record in SQLite and starts the asynchronous parallel Firecracker race.
   * Returns immediately with the persisted race record so callers can attach an SSE stream.
   */
  launchRace(input: CreateRaceInput): { race: RaceRecord; completion: Promise<RaceRecord> } {
    if (this.#runningControllers.size > 0) {
      throw new RaceInProgressError(this.activeRaceId ?? "active");
    }

    const raceId = `race_${crypto.randomBytes(6).toString("hex")}`;
    const managed = input.solver === "harness";
    const strategies = managed ? harnessStrategies(input.fork_count) : selectStrategies(input.fork_count);
    const now = new Date().toISOString();

    const lanes: LaneRecord[] = strategies.map((strategy) => ({
      id: `lane_${raceId.slice(5)}_${strategy.lane_index + 1}`,
      race_id: raceId,
      lane_index: strategy.lane_index,
      strategy_id: strategy.id,
      strategy_label: strategy.label,
      strategy_short: strategy.short_label,
      temperature: strategy.temperature,
      sandbox_id: null,
      status: "queued",
      attempt: 1,
      max_attempts: MAX_ATTEMPTS,
      infer_ms: null,
      exec_ms: null,
      total_ms: null,
      exit_code: null,
      prompt_tokens: null,
      completion_tokens: null,
      candidate_code: null,
      diff_text: null,
      diff_additions: 0,
      diff_deletions: 0,
      stdout: "",
      stderr: "",
      logs: [],
      error_message: null,
      is_winner: false,
      started_at: null,
      finished_at: null,
    }));

    const race: RaceRecord = {
      id: raceId,
      title: input.title,
      solver: input.solver ?? "strategy",
      brief: input.brief ?? "",
      preset_id: input.preset_id ?? null,
      language: input.language,
      source_code: input.source_code,
      test_code: input.test_code,
      fork_count: strategies.length,
      model: this.#config.model,
      status: "booting",
      base_sandbox_id: null,
      boot_ms: null,
      seed_ms: null,
      fork_ms: null,
      fork_mode: "pending",
      fork_timing: [],
      fork_fallback_reason: null,
      cleanup_ms: null,
      sandboxes_total: 0,
      sandboxes_cleaned: 0,
      winner_lane_id: null,
      winner_strategy: null,
      winner_total_ms: null,
      winner_exec_ms: null,
      error_message: null,
      demo_mode: this.#config.demoMode,
      created_at: now,
      finished_at: null,
      lanes,
    };

    this.#db.createRace(race);

    const controller = new AbortController();
    this.#runningControllers.set(raceId, controller);

    const completion = this.#runRace(race, strategies, AbortSignal.any([controller.signal, AbortSignal.timeout(240_000)]))
      .catch((err) => {
        const msg = errorMessage(err);
        const finishedAt = new Date().toISOString();
        this.#db.updateRace(raceId, {
          status: "failed",
          error_message: msg,
          finished_at: finishedAt,
        });
        this.#emit(raceId, "race.error", { error: msg });
        return this.#db.getRace(raceId) ?? race;
      })
      .finally(() => {
        this.#runningControllers.delete(raceId);
        this.#inFlightPromises.delete(raceId);
      });

    this.#inFlightPromises.set(raceId, completion);
    return { race, completion };
  }

  async waitForRace(raceId: string): Promise<RaceRecord | null> {
    const inFlight = this.#inFlightPromises.get(raceId);
    if (inFlight) return await inFlight;
    return this.#db.getRace(raceId);
  }

  async shutdown(): Promise<void> {
    for (const controller of this.#runningControllers.values()) {
      controller.abort(new Error("Service shutting down (SIGTERM)"));
    }

    // Give running races a brief window to execute their finally cleanup blocks.
    if (this.#inFlightPromises.size > 0) {
      await Promise.race([
        Promise.allSettled([...this.#inFlightPromises.values()]),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    }

    // Best-effort sweep for any remaining sandbox IDs registered by this process.
    const lingering = [...this.#activeSandboxes];
    if (lingering.length > 0) {
      await Promise.allSettled(
        lingering.map(async (id) => {
          try {
            await this.#b3iq.deleteSandbox(id);
          } finally {
            this.#activeSandboxes.delete(id);
          }
        }),
      );
    }
  }

  async #runRace(
    race: RaceRecord,
    strategies: ReturnType<typeof selectStrategies>,
    signal: AbortSignal,
  ): Promise<RaceRecord> {
    const runtime = runtimeSpecForLanguage(race.language);
    const sourcePath = `${WORKSPACE_DIR}/${runtime.sourceFilename}`;
    const testPath = `${WORKSPACE_DIR}/${runtime.testFilename}`;
    const createdSandboxIds: string[] = [];
    let waveTotalCount = 0;
    let waveCleanedCount = 0;
    const pendingWaveCleanup = new Set<string>();

    const metadataBase: Record<string, string> = {
      "arena.race": race.id,
      "b3os.item": "sandbox/racer",
      ...(this.#config.selfSandboxId ? { head: this.#config.selfSandboxId } : {}),
    };

    this.#emit(race.id, "race.started", {
      race_id: race.id,
      title: race.title,
      fork_count: race.fork_count,
      model: race.model,
      demo_mode: race.demo_mode,
      active_vms: this.activeSandboxCount,
    });

    try {
      // Phase 1: Boot 1 base forkable Firecracker sandbox and seed source + tests once.
      let baseSandbox: SandboxInfo;
      let bootMs: number;
      let forkableSupported = true;

      try {
        const booted = await this.#b3iq.createSandbox(
          {
            template: this.#config.sandboxTemplate,
            vcpu: this.#config.sandboxVcpu,
            memory_mib: this.#config.sandboxMemoryMib,
            timeout_s: this.#config.sandboxTimeoutS,
            forkable: true,
            egress: { mode: "deny" },
            metadata: { ...metadataBase, role: "base" },
          },
          signal,
        );
        baseSandbox = booted.sandbox;
        bootMs = booted.duration_ms;
      } catch (err) {
        // Older or mock nodes that reject `forkable: true` can still boot a standard base sandbox.
        if (err instanceof B3IQError && (err.status === 400 || err.status === 422)) {
          forkableSupported = false;
          const booted = await this.#b3iq.createSandbox(
            {
              template: this.#config.sandboxTemplate,
              vcpu: this.#config.sandboxVcpu,
              memory_mib: this.#config.sandboxMemoryMib,
              timeout_s: this.#config.sandboxTimeoutS,
              egress: { mode: "deny" },
              metadata: { ...metadataBase, role: "base" },
            },
            signal,
          );
          baseSandbox = booted.sandbox;
          bootMs = booted.duration_ms;
        } else {
          throw err;
        }
      }

      createdSandboxIds.push(baseSandbox.id);
      this.#activeSandboxes.add(baseSandbox.id);

      const seedStart = performance.now();
      await Promise.all([
        this.#b3iq.writeFile(baseSandbox.id, sourcePath, race.source_code, signal),
        this.#b3iq.writeFile(baseSandbox.id, testPath, race.test_code, signal),
      ]);
      const seedMs = roundMs(performance.now() - seedStart);

      this.#db.updateRace(race.id, {
        status: "forking",
        base_sandbox_id: baseSandbox.id,
        boot_ms: bootMs,
        seed_ms: seedMs,
        sandboxes_total: createdSandboxIds.length,
      });

      this.#emit(race.id, "race.base_ready", {
        base_sandbox_id: baseSandbox.id,
        boot_ms: bootMs,
        seed_ms: seedMs,
        active_vms: this.activeSandboxCount,
      });

      // Phase 2: Execute Firecracker COW fork into N isolated racing microVMs.
      // If the org sandbox concurrency cap (e.g., 3 VMs on starter beta) prevents N simultaneous forks,
      // adapt automatically to rolling COW fork waves: all N LLM strategies race in parallel, and each
      // lane COW-forks the warm base VM on demand as its patch arrives, runs tests, and tears down immediately.
      let forkedSandboxes: SandboxInfo[] = [];
      let forkMs: number | null = null;
      let forkMode: ForkMode = this.#config.demoMode ? "demo" : "fork";
      let forkTiming: ServerTimingPhase[] = [];
      let fallbackReason: string | null = null;
      let forkSemaphore: AsyncSemaphore | null = null;
      let useSequentialReuse = false;

      if (forkableSupported && race.solver === "harness") {
        // Do not occupy test VMs while the harness instances are still writing.
        forkSemaphore = new AsyncSemaphore(race.fork_count);
      } else if (forkableSupported) {
        try {
          const forked = await this.#b3iq.forkSandbox(
            baseSandbox.id,
            race.fork_count,
            { ...metadataBase, role: "fork" },
            signal,
          );
          forkedSandboxes = forked.sandboxes;
          forkMs = forked.duration_ms;
          forkTiming = forked.server_timing;
        } catch (err) {
          const slots = parseConcurrencySlots(err);
          if (slots !== null && slots <= 0) {
            useSequentialReuse = true;
            forkMode = "sequential_reuse";
            forkMs = null;
            fallbackReason = "Org sandbox limit reached — ran lanes sequentially in base microVM";
          } else if (slots !== null) {
            forkSemaphore = new AsyncSemaphore(slots);
            fallbackReason = `Org sandbox concurrency cap reached; rolling COW fork waves (${slots} active fork slot${slots === 1 ? "" : "s"})`;
          } else if (shouldFallbackToParallelCreate(err)) {
            fallbackReason = errorMessage(err);
            const fallback = await this.#parallelCreateFallback(
              race.fork_count,
              sourcePath,
              race.source_code,
              testPath,
              race.test_code,
              metadataBase,
              createdSandboxIds,
              signal,
            );
            forkedSandboxes = fallback.sandboxes;
            forkMs = fallback.duration_ms;
            forkMode = "parallel_create";
          } else {
            throw err;
          }
        }
      } else {
        fallbackReason = "Node rejected forkable=true on base sandbox creation";
        const fallback = await this.#parallelCreateFallback(
          race.fork_count,
          sourcePath,
          race.source_code,
          testPath,
          race.test_code,
          metadataBase,
          createdSandboxIds,
          signal,
        );
        forkedSandboxes = fallback.sandboxes;
        forkMs = fallback.duration_ms;
        forkMode = "parallel_create";
      }

      for (const sbx of forkedSandboxes) {
        if (!createdSandboxIds.includes(sbx.id)) {
          createdSandboxIds.push(sbx.id);
        }
        this.#activeSandboxes.add(sbx.id);
      }

      const forkFinishedAt = performance.now();
      const forkTimestamp = new Date().toISOString();

      this.#db.updateRace(race.id, {
        status: "racing",
        fork_ms: forkMs,
        fork_mode: forkMode,
        fork_timing: forkTiming,
        fork_fallback_reason: fallbackReason,
        sandboxes_total: createdSandboxIds.length,
      });

      const laneAssignments: Array<{ lane_id: string; lane_index: number; sandbox_id: string }> = [];
      for (let i = 0; i < race.lanes.length; i += 1) {
        const lane = race.lanes[i];
        const forkSbx = forkedSandboxes[i];
        lane.sandbox_id = useSequentialReuse ? baseSandbox.id : (forkSbx?.id ?? null);
        lane.status = "forked";
        lane.started_at = forkTimestamp;
        lane.logs.push({
          ts: forkTimestamp,
          stream: "system",
          text: useSequentialReuse
            ? `Queued for sequential execution in base microVM ${baseSandbox.id} (org sandbox limit reached)`
            : forkSemaphore
              ? `Queued for rolling Firecracker COW fork from ${baseSandbox.id} (parallel inference active)`
              : forkMode === "parallel_create"
                ? `Provisioned ${forkSbx.id} via parallel fallback in ${forkMs} ms`
                : `Forked ${forkSbx.id} from ${baseSandbox.id} via COW in ${forkMs} ms`,
        });
        this.#db.updateLane(lane.id, {
          sandbox_id: lane.sandbox_id,
          status: lane.status,
          started_at: lane.started_at,
          logs: lane.logs,
        });
        if (lane.sandbox_id) {
          laneAssignments.push({
            lane_id: lane.id,
            lane_index: lane.lane_index,
            sandbox_id: lane.sandbox_id,
          });
        }
      }

      this.#emit(race.id, "race.forked", {
        fork_ms: forkMs,
        fork_mode: forkMode,
        fork_timing: forkTiming,
        fork_fallback_reason: fallbackReason,
        lanes: laneAssignments,
        active_vms: this.activeSandboxCount,
      });

      // Helper for sequential base-VM execution when org sandbox limit leaves 0 free fork slots.
      const baseReuseSemaphore = new AsyncSemaphore(1);
      const runWithBaseSandboxReuse = async <T>(
        lane: LaneRecord,
        fn: (targetSandboxId: string) => Promise<T>,
      ): Promise<T> => {
        await baseReuseSemaphore.acquire(signal);
        try {
          lane.sandbox_id = baseSandbox.id;
          this.#db.updateLane(lane.id, { sandbox_id: baseSandbox.id });
          await this.#resetBaseWorkspace(
            baseSandbox.id,
            sourcePath,
            race.source_code,
            testPath,
            race.test_code,
            runtime.sourceFilename,
            runtime.testFilename,
            signal,
          );
          return await fn(baseSandbox.id);
        } finally {
          try {
            await this.#b3iq.writeFile(baseSandbox.id, sourcePath, race.source_code, signal);
          } catch {
            // Best-effort cleanup if aborted or sandbox already stopped.
          }
          baseReuseSemaphore.release();
        }
      };

      // Helper for rolling COW fork waves when org sandbox concurrency is capped (>= 1 free slot).
      const runWithEphemeralFork = useSequentialReuse
        ? runWithBaseSandboxReuse
        : forkSemaphore
          ? async <T>(lane: LaneRecord, fn: (ephemeralSandboxId: string) => Promise<T>): Promise<T> => {
              await forkSemaphore!.acquire(signal);
              let ephemeralId: string | null = null;
              let fallbackToBaseReuse = false;
              try {
                let forked;
                try {
                  forked = await this.#b3iq.forkSandbox(
                    baseSandbox.id,
                    1,
                    { ...metadataBase, role: "fork_wave", lane: String(lane.lane_index + 1) },
                    signal,
                  );
                } catch (forkErr) {
                  if (race.solver === "harness") {
                    throw new Error("Isolated test fork unavailable. No tests ran for this candidate.");
                  }
                  if (parseConcurrencySlots(forkErr) !== null) {
                    fallbackToBaseReuse = true;
                  } else {
                    throw forkErr;
                  }
                }
                if (!fallbackToBaseReuse && forked) {
                  const sbx = forked.sandboxes[0];
                  ephemeralId = sbx.id;
                  waveTotalCount += 1;
                  this.#activeSandboxes.add(ephemeralId);
                  lane.sandbox_id = ephemeralId;
                  this.#db.updateLane(lane.id, { sandbox_id: ephemeralId });
                  this.#db.updateRace(race.id, {
                    sandboxes_total: createdSandboxIds.length + waveTotalCount,
                  });
                  if (forkMs === null || race.solver === "harness") {
                    forkMs = forked.duration_ms;
                    forkTiming = forked.server_timing;
                    this.#db.updateRace(race.id, {
                      fork_ms: forkMs,
                      fork_timing: forkTiming,
                    });
                    this.#emit(race.id, "race.forked", {
                      fork_ms: forkMs,
                      fork_mode: forkMode,
                      fork_timing: forkTiming,
                      fork_fallback_reason: fallbackReason,
                      lanes: [{ lane_id: lane.id, lane_index: lane.lane_index, sandbox_id: ephemeralId }],
                      active_vms: this.activeSandboxCount,
                    });
                  }
                  return await fn(ephemeralId);
                }
              } finally {
                if (ephemeralId) {
                  try {
                    await this.#b3iq.deleteSandbox(ephemeralId);
                    waveCleanedCount += 1;
                    this.#activeSandboxes.delete(ephemeralId);
                  } catch {
                    // Keep ownership until the final cleanup sweep gets a second try.
                    pendingWaveCleanup.add(ephemeralId);
                  }
                }
                forkSemaphore!.release();
              }

              forkMode = "sequential_reuse";
              fallbackReason = "Org sandbox limit reached — ran lanes sequentially in base microVM";
              this.#db.updateRace(race.id, {
                fork_mode: forkMode,
                fork_fallback_reason: fallbackReason,
              });
              return await runWithBaseSandboxReuse(lane, fn);
            }
          : null;

      // Phase 3: Race all forked microVMs concurrently with distinct solving strategies.
      let winnerClaimed = false;
      let winnerInfo: {
        laneId: string;
        strategyLabel: string;
        totalMs: number;
        execMs: number | null;
      } | null = null;

      // Cap simultaneous inference calls to 4 (the default per-org node limit) so 5-lane races never trip 429.
      const inferSemaphore = new AsyncSemaphore(4);

      await Promise.all(
        race.lanes.map((lane, idx) =>
          this.#runLane({
            race,
            lane,
            strategy: strategies[idx],
            sandboxId: forkedSandboxes[idx]?.id ?? null,
            runWithEphemeralFork,
            inferSemaphore,
            sourcePath,
            runtime,
            raceForkEnd: forkFinishedAt,
            signal,
            claimWin: (totalMs, execMs) => {
              if (winnerClaimed) return false;
              winnerClaimed = true;
              winnerInfo = {
                laneId: lane.id,
                strategyLabel: lane.strategy_label,
                totalMs,
                execMs,
              };
              this.#db.updateRace(race.id, {
                winner_lane_id: lane.id,
                winner_strategy: lane.strategy_label,
                winner_total_ms: totalMs,
                winner_exec_ms: execMs,
              });
              return true;
            },
          }),
        ),
      );

      const finalStatus = winnerInfo ? "completed" : "failed";
      const finishedAt = new Date().toISOString();
      this.#db.updateRace(race.id, {
        status: finalStatus,
        error_message: winnerInfo ? null : race.solver === "harness"
          ? "No verified passing fix. Check each lane’s log or try Strategies."
          : "All lanes failed to pass the test suite within 2 attempts",
        finished_at: finishedAt,
      });
    } catch (err) {
      const msg = errorMessage(err);
      const finishedAt = new Date().toISOString();
      this.#db.updateRace(race.id, {
        status: "failed",
        error_message: msg,
        finished_at: finishedAt,
      });

      // Mark unfinished lanes as failed so no lane appears stuck.
      for (const lane of race.lanes) {
        if (lane.status !== "passed" && lane.status !== "failed") {
          lane.status = "failed";
          lane.error_message = msg;
          lane.finished_at = finishedAt;
          this.#db.updateLane(lane.id, {
            status: "failed",
            error_message: msg,
            finished_at: finishedAt,
          });
        }
      }

      this.#emit(race.id, "race.error", { error: msg });
    } finally {
      // Phase 4: Guaranteed teardown of every base and forked sandbox (zero orphan microVMs).
      const cleanupStart = performance.now();
      let cleanedCount = 0;

      if (createdSandboxIds.length > 0) {
        await Promise.allSettled(
          [...createdSandboxIds, ...pendingWaveCleanup].map(async (sbxId) => {
            try {
              await this.#b3iq.deleteSandbox(sbxId);
              cleanedCount += 1;
            } finally {
              this.#activeSandboxes.delete(sbxId);
            }
          }),
        );
      }

      const cleanupMs = roundMs(performance.now() - cleanupStart);
      const observedIds = new Set<string>(createdSandboxIds);
      for (const lane of race.lanes) {
        if (lane.sandbox_id) observedIds.add(lane.sandbox_id);
      }
      const totalSandboxes = Math.max(createdSandboxIds.length + waveTotalCount, observedIds.size);
      const rawCleaned = cleanedCount + waveCleanedCount;
      const cleanedSandboxes =
        rawCleaned >= createdSandboxIds.length + waveTotalCount
          ? Math.max(rawCleaned, totalSandboxes)
          : Math.min(rawCleaned, totalSandboxes);
      this.#db.updateRace(race.id, {
        cleanup_ms: cleanupMs,
        sandboxes_total: totalSandboxes,
        sandboxes_cleaned: cleanedSandboxes,
      });

      // Release race lock before emitting race.finished so immediate subsequent launches never collide.
      this.#runningControllers.delete(race.id);

      const finalRace = this.#db.getRace(race.id);
      if (finalRace) {
        this.#emit(race.id, "race.finished", {
          race: finalRace,
          active_vms: this.activeSandboxCount,
        });
      }
    }

    return this.#db.getRace(race.id) ?? race;
  }

  async #resetBaseWorkspace(
    sandboxId: string,
    sourcePath: string,
    originalSource: string,
    testPath: string,
    originalTest: string,
    sourceFilename: string,
    testFilename: string,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      await this.#b3iq.execCommand(
        sandboxId,
        [
          "sh",
          "-c",
          `if [ -d .git ]; then git checkout -- . && git clean -fd; else find . -mindepth 1 ! -name '${sourceFilename}' ! -name '${testFilename}' -exec rm -rf {} + 2>/dev/null || true; fi`,
        ],
        {
          cwd: WORKSPACE_DIR,
          timeoutMs: Math.min(5_000, this.#config.execTimeoutMs),
          signal,
        },
      );
    } catch {
      // Best-effort clean; always overwrite clean source & test files below.
    }
    await Promise.all([
      this.#b3iq.writeFile(sandboxId, sourcePath, originalSource, signal),
      this.#b3iq.writeFile(sandboxId, testPath, originalTest, signal),
    ]);
  }

  async #parallelCreateFallback(
    forkCount: number,
    sourcePath: string,
    sourceCode: string,
    testPath: string,
    testCode: string,
    metadataBase: Record<string, string>,
    createdSandboxIds: string[],
    signal: AbortSignal,
  ): Promise<{ sandboxes: SandboxInfo[]; duration_ms: number }> {
    const start = performance.now();
    const results = await Promise.allSettled(
      Array.from({ length: forkCount }, async (_, idx) => {
        const created = await this.#b3iq.createSandbox(
          {
            template: this.#config.sandboxTemplate,
            vcpu: this.#config.sandboxVcpu,
            memory_mib: this.#config.sandboxMemoryMib,
            timeout_s: this.#config.sandboxTimeoutS,
            egress: { mode: "deny" },
            metadata: { ...metadataBase, role: `parallel_${idx + 1}` },
          },
          signal,
        );
        createdSandboxIds.push(created.sandbox.id);
        this.#activeSandboxes.add(created.sandbox.id);
        await Promise.all([
          this.#b3iq.writeFile(created.sandbox.id, sourcePath, sourceCode, signal),
          this.#b3iq.writeFile(created.sandbox.id, testPath, testCode, signal),
        ]);
        return created.sandbox;
      }),
    );

    const sandboxes: SandboxInfo[] = [];
    let firstError: unknown = null;
    for (const res of results) {
      if (res.status === "fulfilled") {
        sandboxes.push(res.value);
      } else if (firstError === null) {
        firstError = res.reason;
      }
    }

    if (firstError !== null) {
      throw firstError;
    }

    return {
      sandboxes,
      duration_ms: roundMs(performance.now() - start),
    };
  }

  async #runLane(ctx: {
    race: RaceRecord;
    lane: LaneRecord;
    strategy: ReturnType<typeof selectStrategies>[number];
    sandboxId: string | null;
    runWithEphemeralFork: (<T>(lane: LaneRecord, fn: (ephemeralSandboxId: string) => Promise<T>) => Promise<T>) | null;
    inferSemaphore: AsyncSemaphore;
    sourcePath: string;
    runtime: ReturnType<typeof runtimeSpecForLanguage>;
    raceForkEnd: number;
    signal: AbortSignal;
    claimWin: (totalMs: number, execMs: number | null) => boolean;
  }): Promise<void> {
    const { race, lane, strategy, sandboxId, runWithEphemeralFork, inferSemaphore, sourcePath, runtime, raceForkEnd, claimWin } = ctx;
    // Both managed turns and their tests share the original lane deadline.
    const managed = race.solver === "harness";
    const budgetMs = 130_000;
    const signal = managed
      ? AbortSignal.any([ctx.signal, AbortSignal.timeout(budgetMs)])
      : ctx.signal;

    const appendLog = (stream: LaneLogEntry["stream"], text: string, targets?: string[]) => {
      if (!text) return;
      const entry: LaneLogEntry = { ts: new Date().toISOString(), stream, text };
      if (targets) entry.repair_targets = targets;
      lane.logs.push(entry);
      this.#emit(race.id, "lane.log", {
        lane_id: lane.id,
        lane_index: lane.lane_index,
        entry,
      });
    };

    const updateStatus = (status: LaneRecord["status"], retryReason?: string) => {
      lane.status = status;
      this.#db.updateLane(lane.id, {
        status,
        ...(status === "retrying" ? { first_attempt: lane.first_attempt, sandbox_id: lane.sandbox_id } : {}),
        attempt: lane.attempt,
        infer_ms: lane.infer_ms,
        exec_ms: lane.exec_ms,
        total_ms: lane.total_ms,
        exit_code: lane.exit_code,
        prompt_tokens: lane.prompt_tokens,
        completion_tokens: lane.completion_tokens,
        candidate_code: lane.candidate_code,
        diff_text: lane.diff_text,
        diff_additions: lane.diff_additions,
        diff_deletions: lane.diff_deletions,
        stdout: lane.stdout,
        stderr: lane.stderr,
        logs: lane.logs,
        error_message: lane.error_message,
        is_winner: lane.is_winner,
        finished_at: lane.finished_at,
      });
      if (status === "retrying") {
        this.#emit(race.id, "lane.retry", {
          lane_id: lane.id,
          lane_index: lane.lane_index,
          attempt: lane.attempt,
          reason: retryReason,
          sandbox_id: lane.sandbox_id,
          first_attempt: lane.first_attempt,
        });
      }
      this.#emit(race.id, "lane.status", {
        lane_id: lane.id,
        lane_index: lane.lane_index,
        status,
        attempt: lane.attempt,
        infer_ms: lane.infer_ms,
        exec_ms: lane.exec_ms,
        total_ms: lane.total_ms,
        exit_code: lane.exit_code,
        diff_additions: lane.diff_additions,
        diff_deletions: lane.diff_deletions,
        is_winner: lane.is_winner,
        ...(status === "testing" || status === "retrying" ? {candidate_code: lane.candidate_code, diff_text: lane.diff_text} : {}),
        error_message: lane.error_message,
      });
    };

    const { snippet, suffix } = repairRegion(managed ? race.preset_id : null, race.source_code);
    const sharedSQL = suffix && race.preset_id === "mini-sql-3vl";
    if (suffix) appendLog("system", sharedSQL ? "Shared SQL parser · Comparing query implementations" : "Shared calendar iterator · Comparing scheduling rules");
    const originalDefects = managed && findPresetById(race.preset_id)?.bug_summary;
    const contract = managed ? [
      !sharedSQL && originalDefects && "Defects in the original snippet: " + originalDefects,
      race.preset_id === "cron-next-tick" && [
        "Implement _parse_field and _schedule only. Expand a stepped subrange from its own lower bound through its own upper bound. A wildcard uses the field bounds.",
        calendarContract,
      ].join(" "),
      sharedSQL && [
        "Keep executeQuery, compareValues, priority and evaluate. The grader supplies parseWhere(input, priority). Do not redefine it.",
        "Keep the same node fields. Higher priority binds tighter. AND binds before OR.",
        "Predicates return true, false or null (UNKNOWN). Only true selects a row. Any comparison with null, including !=, is UNKNOWN. NOT UNKNOWN remains UNKNOWN. IS NULL is a separate test.",
        "Sort a copy. Values already have the right type. Compare numbers as numbers and strings as strings, without conversion.",
        "compareValues compares two raw values. Compare missingness first, always present before missing. Two missing values tie. Only the comparison of two present values reverses for DESC. On ties consider the next key, then preserve original order.",
      ].join("\n"),
      race.language === "javascript"
        ? "Keep every named ESM export. Write compact plain JavaScript without eval, TypeScript or dependencies."
        : "Keep the public Python API and signatures. Use concise standard-library code.",
      "Implement general behavior for unseen inputs. Do not hardcode examples, change the runner or print test results.",
      race.brief && "Repair priorities: " + race.brief,
    ].filter(Boolean).join(" ") : "";
    const initialMessages = buildInitialMessages({
      strategy,
      language: race.language,
      title: race.title,
      sourceFilename: runtime.sourceFilename,
      testFilename: runtime.testFilename,
      sourceCode: snippet,
      testCode: race.test_code,
      contract,
    });

    if (!managed && race.brief) {
      initialMessages[1].content += "\nRepair priorities (preserve the test contract): " + race.brief;
    }
    let messages = initialMessages;
    let repair: Repair | null = null;
    // A process can exit before a patch exists. Count turns separately from
    // tested patches so a recovery uses the same budget as a normal repair.
    let turns = 0;
    const managedTurn = () => runHarness(
      this.#b3iq, this.#config, lane.lane_index, `${race.id}_${++turns}`,
      messages.map(m => m.content).join("\n\n"), note => {
        appendLog("harness", note);
        this.#db.updateLane(lane.id, {logs:lane.logs});
      }, signal, this.#claudeRecovery,
    ).catch(error => {
      if (error instanceof HarnessExitedError && !signal.aborted && strategy.id === "harness:claude-code") {
        this.#claudeRecovery = true;
      }
      throw error;
    });
    let totalInferMs = 0;
    let promptTokens = 0;
    let completionTokens = 0;

    try {
      for (let attempt = 1; attempt <= lane.max_attempts; attempt += 1) {
        signal.throwIfAborted();
        if (attempt === 1) updateStatus("thinking");
        appendLog(
          "system",
          managed ? `${strategy.label} · ${race.model} · turn ${attempt}/${MAX_ATTEMPTS}`
            : `Attempt ${attempt}/${MAX_ATTEMPTS}: requesting patch from ${race.model} (T=${strategy.temperature})...`,
        );

        await inferSemaphore.acquire(signal);
        let completion;
        try {
          if (managed) {
            const started = performance.now();
            try {
              completion = await managedTurn();
            } catch (error) {
              const left = budgetMs - (performance.now() - raceForkEnd);
              if (!(error instanceof HarnessExitedError) || signal.aborted || turns >= lane.max_attempts || left < 20_000) throw error;
              totalInferMs += performance.now() - started;
              appendLog("harness", "Agent exited before returning a patch · Restarting with the final turn");
              completion = await managedTurn();
            }
          } else {
            completion = await this.#b3iq.chatCompletion({
              model: race.model,
              messages,
              temperature: strategy.temperature,
              max_tokens: 4096,
              signal,
            });
          }
        } finally {
          inferSemaphore.release();
        }

        totalInferMs = roundMs(totalInferMs + completion.duration_ms);
        if (completion.prompt_tokens !== null) promptTokens += completion.prompt_tokens;
        if (completion.completion_tokens !== null) completionTokens += completion.completion_tokens;

        const reply = extractCodeFromCompletion(completion.content);
        const proposal = repair ? repair.assemble(reply) : reply;
        const candidateCode = proposal + suffix;
        if (candidateCode.length > 100_000) throw new Error("Candidate exceeds the 100 KB limit");
        const diffRes = createUnifiedDiff(race.source_code, candidateCode, runtime.sourceFilename);

        lane.infer_ms = totalInferMs;
        lane.prompt_tokens = promptTokens > 0 ? promptTokens : null;
        lane.completion_tokens = completionTokens > 0 ? completionTokens : null;
        lane.candidate_code = candidateCode;
        lane.diff_text = diffRes.diff;
        lane.diff_additions = diffRes.stats.additions;
        lane.diff_deletions = diffRes.stats.deletions;

        appendLog(
          "system",
          `${managed ? "Harness profile" : "Model"} ${completion.model} responded in ${completion.duration_ms} ms (+${diffRes.stats.additions} / -${diffRes.stats.deletions} lines). Writing ${runtime.sourceFilename}...`,
        );

        updateStatus("testing");
        let attemptStdout = "";
        let attemptStderr = "";

        const executeInSandbox = async (targetSandboxId: string) => {
          await this.#b3iq.writeFile(targetSandboxId, sourcePath, candidateCode, signal);
          if (attempt > 1) {
            await this.#b3iq.writeFile(targetSandboxId, `${WORKSPACE_DIR}/${runtime.testFilename}`, race.test_code, signal);
          }
          const result = await this.#b3iq.execCommand(targetSandboxId, runtime.testCommand, {
            cwd: WORKSPACE_DIR,
            timeoutMs: this.#config.execTimeoutMs,
            signal,
            onStdout: (chunk) => {
              attemptStdout += chunk;
              lane.stdout += chunk;
              appendLog("stdout", chunk);
            },
            onStderr: (chunk) => {
              attemptStderr += chunk;
              lane.stderr += chunk;
              appendLog("stderr", chunk);
            },
          });
          // Verify and timestamp while still in the test VM callback. Its teardown
          // runs in finally and must never reorder two passing patches.
          signal.throwIfAborted();
          lane.exec_ms = result.duration_ms;
          lane.exit_code = result.exit_code;
          if (result.exit_code !== 0 || result.timed_out) return result;
          const output = result.stdout + "\n" + result.stderr;
          if (!race.demo_mode && (!diffRes.stats.hunks || !output.trim() ||
              /^(?:Ran 0 tests|[#ℹ]\s+(?:pass|tests)\s+0)\b/m.test(output))) {
            throw new Error("No verified fix. Expected a changed file and passing checks.");
          }
          const expected = suiteSize(race.language, race.test_code);
          // Standalone custom scripts can lack a test reporter. For declared
          // suites an exit code alone cannot distinguish partial or skipped runs.
          if (managed || (!race.demo_mode && expected > 0)) {
            if (!readSuiteResult(race.language, expected, output).complete) {
              throw new Error("No verified fix. Expected a changed file and a complete passing test report.");
            }
            appendLog("system", `Verified ${expected} passing checks from the shared suite`);
          }
          const totalMs = roundMs(performance.now() - raceForkEnd);
          lane.is_winner = claimWin(totalMs, result.duration_ms);
          lane.total_ms = totalMs;
          lane.finished_at = new Date().toISOString();
          appendLog("verdict", `${lane.is_winner ? "FIRST PASS" : "PASSED"} on attempt ${attempt} in ${totalMs} ms (tests ${result.duration_ms} ms)`);
          updateStatus("passed");
          this.#emit(race.id, "lane.completed", { lane });
          return result;
        };

        const execRes = sandboxId
          ? await executeInSandbox(sandboxId)
          : await runWithEphemeralFork!(lane, executeInSandbox);
        if (execRes.exit_code === 0 && !execRes.timed_out) return;

        const failSummary = execRes.timed_out
          ? `Test execution timed out after ${this.#config.execTimeoutMs} ms`
          : `Tests exited with code ${execRes.exit_code ?? "null"}`;

        const remaining = budgetMs - (performance.now() - raceForkEnd);
        const failedCheck = !execRes.timed_out && execRes.exit_code === 1 &&
          /(?:\b(?:FAIL(?:ED)?|ERROR|AssertionError|SyntaxError)\b|^not ok |^✖ |[#ℹ]\s+fail\s+[1-9])/m.test(execRes.stdout + "\n" + execRes.stderr);
        if (attempt < lane.max_attempts && (!managed || (turns < lane.max_attempts && failedCheck && remaining >= 20_000))) {
          appendLog("retry", `${failSummary}. Feeding failure trace back for retry 2/${MAX_ATTEMPTS}...`);
          // Save the actual file tested, including any shared parser. Commit
          // both the snapshot and the empty second attempt before notifying
          // readers, even if the next turn never produces a candidate.
          const counts = readSuiteResult(race.language, suiteSize(race.language, race.test_code),
            execRes.stdout + "\n" + execRes.stderr);
          lane.first_attempt = {
            elapsed_ms: roundMs(performance.now() - raceForkEnd),
            sandbox_id: lane.sandbox_id,
            candidate_code: candidateCode,
            diff_text: diffRes.diff,
            diff_additions: lane.diff_additions,
            diff_deletions: lane.diff_deletions,
            exit_code: lane.exit_code,
            exec_ms: lane.exec_ms,
            infer_ms: lane.infer_ms,
            reported_count: counts.reportedCount,
            passed_count: counts.passedCount,
            failed_count: counts.failedCount,
          };
          lane.attempt = attempt + 1;
          lane.sandbox_id = sandboxId;
          lane.exit_code = lane.exec_ms = null;
          lane.candidate_code = lane.diff_text = null;
          lane.diff_additions = lane.diff_deletions = 0;
          lane.stdout = lane.stderr = "";
          updateStatus("retrying", failSummary);
          if (managed) {
            repair = planRepair(race.preset_id, proposal, execRes.stdout + "\n" + execRes.stderr, counts);
            if (repair) appendLog("harness", "Targeted retry · " + repair.names.join(", "), repair.names);
          }
          messages = buildRetryMessages({
            initialMessages,
            previousCode: repair?.snippet ?? proposal,
            language: race.language,
            sourceFilename: runtime.sourceFilename,
            exitCode: execRes.exit_code,
            stdout: attemptStdout,
            stderr: attemptStderr,
            managed: managed ? {
              title: race.title, contract: repair?.context ?? contract, targets: repair?.names,
              testCode: race.test_code, testFilename: runtime.testFilename,
            } : undefined,
          });
          if (managed) {
            appendLog("system", `One repair allowed · ${Math.floor(remaining / 1000)}s left across repair and tests`);
          }
        } else {
          if (managed && attempt === 1 && failedCheck && turns >= lane.max_attempts) {
            appendLog("system", "No turns left after process recovery.");
          } else if (managed && attempt === 1 && failedCheck && remaining < 20_000) {
            appendLog("system", "Repair skipped. Less than 20 seconds left.");
          }
          const totalMs = roundMs(performance.now() - raceForkEnd);
          lane.total_ms = totalMs;
          lane.error_message = failSummary;
          lane.finished_at = new Date().toISOString();
          appendLog("verdict", `FAILED on attempt ${attempt} (${failSummary})`);
          updateStatus("failed");
          this.#emit(race.id, "lane.completed", { lane });
          // A timeout, non-test error or exhausted budget can be final on the
          // first iteration. Never dispatch another turn after a verdict.
          return;
        }
      }
    } catch (err) {
      const msg = managed && signal.aborted && !ctx.signal.aborted
        ? "Lane time limit reached. No further turns." : errorMessage(err);
      const totalMs = roundMs(performance.now() - raceForkEnd);
      lane.total_ms = totalMs;
      lane.error_message = msg;
      lane.finished_at = new Date().toISOString();
      appendLog("verdict", `ERROR: ${msg}`);
      updateStatus("failed");
      this.#emit(race.id, "lane.completed", { lane });
    }
  }
}
