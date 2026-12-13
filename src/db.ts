import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  ArenaStats,
  ForkMode,
  LaneLogEntry,
  LaneRecord,
  LaneStatus,
  RaceRecord,
  RaceStatus,
  RaceSummary,
  ServerTimingPhase,
  StrategyLeaderboardRow,
  SupportedLanguage,
} from "./types.ts";

export class ArenaDB {
  readonly dbPath: string;
  readonly recoveredInterruptedRaces: number;
  readonly #db: DatabaseSync;
  #closed = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.#db = new DatabaseSync(dbPath);
    this.#db.exec("PRAGMA journal_mode = WAL;");
    this.#db.exec("PRAGMA synchronous = NORMAL;");
    this.#db.exec("PRAGMA foreign_keys = ON;");
    this.#db.exec("PRAGMA busy_timeout = 5000;");
    this.#migrate();
    this.recoveredInterruptedRaces = this.markInterruptedRaces();
  }

  #migrate(): void {
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS races (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        preset_id TEXT,
        language TEXT NOT NULL,
        source_code TEXT NOT NULL,
        test_code TEXT NOT NULL,
        fork_count INTEGER NOT NULL,
        model TEXT NOT NULL,
        status TEXT NOT NULL,
        base_sandbox_id TEXT,
        boot_ms REAL,
        seed_ms REAL,
        fork_ms REAL,
        fork_mode TEXT NOT NULL DEFAULT 'pending',
        fork_timing_json TEXT NOT NULL DEFAULT '[]',
        fork_fallback_reason TEXT,
        cleanup_ms REAL,
        sandboxes_total INTEGER NOT NULL DEFAULT 0,
        sandboxes_cleaned INTEGER NOT NULL DEFAULT 0,
        winner_lane_id TEXT,
        winner_strategy TEXT,
        winner_total_ms REAL,
        winner_exec_ms REAL,
        error_message TEXT,
        demo_mode INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        finished_at TEXT
      );

      CREATE TABLE IF NOT EXISTS lanes (
        id TEXT PRIMARY KEY,
        race_id TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
        lane_index INTEGER NOT NULL,
        strategy_id TEXT NOT NULL,
        strategy_label TEXT NOT NULL,
        strategy_short TEXT NOT NULL,
        temperature REAL NOT NULL,
        sandbox_id TEXT,
        status TEXT NOT NULL,
        attempt INTEGER NOT NULL DEFAULT 1,
        max_attempts INTEGER NOT NULL DEFAULT 2,
        infer_ms REAL,
        exec_ms REAL,
        total_ms REAL,
        exit_code INTEGER,
        prompt_tokens INTEGER,
        completion_tokens INTEGER,
        candidate_code TEXT,
        diff_text TEXT,
        diff_additions INTEGER NOT NULL DEFAULT 0,
        diff_deletions INTEGER NOT NULL DEFAULT 0,
        stdout TEXT NOT NULL DEFAULT '',
        stderr TEXT NOT NULL DEFAULT '',
        logs_json TEXT NOT NULL DEFAULT '[]',
        first_attempt_json TEXT,
        error_message TEXT,
        is_winner INTEGER NOT NULL DEFAULT 0,
        started_at TEXT,
        finished_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_races_created_at ON races(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_lanes_race_id ON lanes(race_id, lane_index);
      CREATE INDEX IF NOT EXISTS idx_lanes_strategy ON lanes(strategy_id, status, is_winner);
    `);
    if (!this.#db.prepare("SELECT name FROM pragma_table_info('lanes') WHERE name='first_attempt_json'").get()) {
      this.#db.exec("ALTER TABLE lanes ADD COLUMN first_attempt_json TEXT");
    }
    if (!this.#db.prepare("SELECT name FROM pragma_table_info('races') WHERE name='brief'").get()) {
      this.#db.exec("ALTER TABLE races ADD COLUMN brief TEXT NOT NULL DEFAULT ''");
    }
  }

  ping(): boolean {
    if (this.#closed) return false;
    const row = this.#db.prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
    return row?.ok === 1;
  }

  countRaces(): number {
    const row = this.#db.prepare("SELECT COUNT(*) AS cnt FROM races").get() as { cnt: number };
    return row.cnt;
  }

  createRace(race: RaceRecord): void {
    const insertRace = this.#db.prepare(`
      INSERT INTO races (
        id, title, preset_id, language, source_code, test_code, fork_count, model, brief,
        status, base_sandbox_id, boot_ms, seed_ms, fork_ms, fork_mode, fork_timing_json,
        fork_fallback_reason, cleanup_ms, sandboxes_total, sandboxes_cleaned,
        winner_lane_id, winner_strategy, winner_total_ms, winner_exec_ms,
        error_message, demo_mode, created_at, finished_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?
      )
    `);

    const insertLane = this.#db.prepare(`
      INSERT INTO lanes (
        id, race_id, lane_index, strategy_id, strategy_label, strategy_short,
        temperature, sandbox_id, status, attempt, max_attempts,
        infer_ms, exec_ms, total_ms, exit_code, prompt_tokens, completion_tokens,
        candidate_code, diff_text, diff_additions, diff_deletions,
        stdout, stderr, logs_json, first_attempt_json, error_message, is_winner, started_at, finished_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?
      )
    `);

    this.#db.exec("BEGIN");
    try {
      insertRace.run(
        race.id,
        race.title,
        race.preset_id,
        race.language,
        race.source_code,
        race.test_code,
        race.fork_count,
        race.model,
        race.brief ?? "",
        race.status,
        race.base_sandbox_id,
        race.boot_ms,
        race.seed_ms,
        race.fork_ms,
        race.fork_mode,
        JSON.stringify(race.fork_timing),
        race.fork_fallback_reason,
        race.cleanup_ms,
        race.sandboxes_total,
        race.sandboxes_cleaned,
        race.winner_lane_id,
        race.winner_strategy,
        race.winner_total_ms,
        race.winner_exec_ms,
        race.error_message,
        race.demo_mode ? 1 : 0,
        race.created_at,
        race.finished_at,
      );

      for (const lane of race.lanes) {
        insertLane.run(
          lane.id,
          lane.race_id,
          lane.lane_index,
          lane.strategy_id,
          lane.strategy_label,
          lane.strategy_short,
          lane.temperature,
          lane.sandbox_id,
          lane.status,
          lane.attempt,
          lane.max_attempts,
          lane.infer_ms,
          lane.exec_ms,
          lane.total_ms,
          lane.exit_code,
          lane.prompt_tokens,
          lane.completion_tokens,
          lane.candidate_code,
          lane.diff_text,
          lane.diff_additions,
          lane.diff_deletions,
          lane.stdout,
          lane.stderr,
          JSON.stringify(lane.logs),
          lane.first_attempt ? JSON.stringify(lane.first_attempt) : null,
          lane.error_message,
          lane.is_winner ? 1 : 0,
          lane.started_at,
          lane.finished_at,
        );
      }
      this.#db.exec("COMMIT");
    } catch (err) {
      this.#db.exec("ROLLBACK");
      throw err;
    }
  }

  updateRace(raceId: string, patch: Partial<Omit<RaceRecord, "id" | "lanes">>): void {
    const sets: string[] = [];
    const values: Array<string | number | null> = [];

    const setField = (col: string, val: string | number | null) => {
      sets.push(`${col} = ?`);
      values.push(val);
    };

    if (patch.status !== undefined) setField("status", patch.status);
    if (patch.base_sandbox_id !== undefined) setField("base_sandbox_id", patch.base_sandbox_id);
    if (patch.boot_ms !== undefined) setField("boot_ms", patch.boot_ms);
    if (patch.seed_ms !== undefined) setField("seed_ms", patch.seed_ms);
    if (patch.fork_ms !== undefined) setField("fork_ms", patch.fork_ms);
    if (patch.fork_mode !== undefined) setField("fork_mode", patch.fork_mode);
    if (patch.fork_timing !== undefined) setField("fork_timing_json", JSON.stringify(patch.fork_timing));
    if (patch.fork_fallback_reason !== undefined) setField("fork_fallback_reason", patch.fork_fallback_reason);
    if (patch.cleanup_ms !== undefined) setField("cleanup_ms", patch.cleanup_ms);
    if (patch.sandboxes_total !== undefined) setField("sandboxes_total", patch.sandboxes_total);
    if (patch.sandboxes_cleaned !== undefined) setField("sandboxes_cleaned", patch.sandboxes_cleaned);
    if (patch.winner_lane_id !== undefined) setField("winner_lane_id", patch.winner_lane_id);
    if (patch.winner_strategy !== undefined) setField("winner_strategy", patch.winner_strategy);
    if (patch.winner_total_ms !== undefined) setField("winner_total_ms", patch.winner_total_ms);
    if (patch.winner_exec_ms !== undefined) setField("winner_exec_ms", patch.winner_exec_ms);
    if (patch.error_message !== undefined) setField("error_message", patch.error_message);
    if (patch.finished_at !== undefined) setField("finished_at", patch.finished_at);

    if (sets.length === 0) return;
    values.push(raceId);
    this.#db.prepare(`UPDATE races SET ${sets.join(", ")} WHERE id = ?`).run(...values);
  }

  updateLane(laneId: string, patch: Partial<Omit<LaneRecord, "id" | "race_id">>): void {
    const sets: string[] = [];
    const values: Array<string | number | null> = [];

    const setField = (col: string, val: string | number | null) => {
      sets.push(`${col} = ?`);
      values.push(val);
    };

    if (patch.sandbox_id !== undefined) setField("sandbox_id", patch.sandbox_id);
    if (patch.status !== undefined) setField("status", patch.status);
    if (patch.attempt !== undefined) setField("attempt", patch.attempt);
    if (patch.infer_ms !== undefined) setField("infer_ms", patch.infer_ms);
    if (patch.exec_ms !== undefined) setField("exec_ms", patch.exec_ms);
    if (patch.total_ms !== undefined) setField("total_ms", patch.total_ms);
    if (patch.exit_code !== undefined) setField("exit_code", patch.exit_code);
    if (patch.prompt_tokens !== undefined) setField("prompt_tokens", patch.prompt_tokens);
    if (patch.completion_tokens !== undefined) setField("completion_tokens", patch.completion_tokens);
    if (patch.candidate_code !== undefined) setField("candidate_code", patch.candidate_code);
    if (patch.diff_text !== undefined) setField("diff_text", patch.diff_text);
    if (patch.diff_additions !== undefined) setField("diff_additions", patch.diff_additions);
    if (patch.diff_deletions !== undefined) setField("diff_deletions", patch.diff_deletions);
    if (patch.stdout !== undefined) setField("stdout", patch.stdout);
    if (patch.stderr !== undefined) setField("stderr", patch.stderr);
    if (patch.logs !== undefined) setField("logs_json", JSON.stringify(patch.logs));
    if (patch.first_attempt) {
      sets.push("first_attempt_json = COALESCE(first_attempt_json, ?)");
      values.push(JSON.stringify(patch.first_attempt));
    }
    if (patch.error_message !== undefined) setField("error_message", patch.error_message);
    if (patch.is_winner !== undefined) setField("is_winner", patch.is_winner ? 1 : 0);
    if (patch.started_at !== undefined) setField("started_at", patch.started_at);
    if (patch.finished_at !== undefined) setField("finished_at", patch.finished_at);

    if (sets.length === 0) return;
    values.push(laneId);
    this.#db.prepare(`UPDATE lanes SET ${sets.join(", ")} WHERE id = ?`).run(...values);
  }

  getRace(raceId: string): RaceRecord | null {
    const row = this.#db.prepare("SELECT * FROM races WHERE id = ?").get(raceId) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;

    const laneRows = this.#db
      .prepare("SELECT * FROM lanes WHERE race_id = ? ORDER BY lane_index ASC")
      .all(raceId) as Array<Record<string, unknown>>;

    const lanes = laneRows.map(hydrateLane);
    const status = String(row.status) as RaceStatus;
    const forkMode = String(row.fork_mode) as ForkMode;
    const baseSandboxId = row.base_sandbox_id === null ? null : String(row.base_sandbox_id);

    // Reconcile historical races that only persisted the base VM count despite spawning per-lane forks.
    const observedSandboxes = new Set<string>();
    if (baseSandboxId) observedSandboxes.add(baseSandboxId);
    for (const lane of lanes) {
      if (lane.sandbox_id) observedSandboxes.add(lane.sandbox_id);
    }
    const minCompletedTotal =
      status === "completed" && forkMode !== "sequential_reuse" && lanes.length > 0 && !lanes.some(l => l.strategy_id.startsWith("harness:"))
        ? 1 + lanes.length
        : 0;
    const rawTotal = Number(row.sandboxes_total);
    const rawCleaned = Number(row.sandboxes_cleaned);
    const isTerminal = status === "completed" || status === "failed";
    const sandboxesTotal = Math.max(rawTotal, observedSandboxes.size, minCompletedTotal);
    const sandboxesCleaned =
      isTerminal && (rawTotal === 0 || rawCleaned >= rawTotal)
        ? Math.max(rawCleaned, sandboxesTotal)
        : Math.min(rawCleaned, sandboxesTotal);

    return {
      id: String(row.id),
      title: String(row.title),
      brief: String(row.brief ?? ""),
      solver: lanes.some(l => l.strategy_id.startsWith("harness:")) ? "harness" : "strategy",
      preset_id: row.preset_id === null ? null : String(row.preset_id),
      language: String(row.language) as SupportedLanguage,
      source_code: String(row.source_code),
      test_code: String(row.test_code),
      fork_count: Number(row.fork_count),
      model: String(row.model),
      status,
      base_sandbox_id: baseSandboxId,
      boot_ms: row.boot_ms === null ? null : Number(row.boot_ms),
      seed_ms: row.seed_ms === null ? null : Number(row.seed_ms),
      fork_ms: row.fork_ms === null ? null : Number(row.fork_ms),
      fork_mode: forkMode,
      fork_timing: parseJsonArray<ServerTimingPhase>(row.fork_timing_json),
      fork_fallback_reason: row.fork_fallback_reason === null ? null : String(row.fork_fallback_reason),
      cleanup_ms: row.cleanup_ms === null ? null : Number(row.cleanup_ms),
      sandboxes_total: sandboxesTotal,
      sandboxes_cleaned: sandboxesCleaned,
      winner_lane_id: row.winner_lane_id === null ? null : String(row.winner_lane_id),
      winner_strategy: row.winner_strategy === null ? null : String(row.winner_strategy),
      winner_total_ms: row.winner_total_ms === null ? null : Number(row.winner_total_ms),
      winner_exec_ms: row.winner_exec_ms === null ? null : Number(row.winner_exec_ms),
      error_message: row.error_message === null ? null : String(row.error_message),
      demo_mode: Boolean(row.demo_mode),
      created_at: String(row.created_at),
      finished_at: row.finished_at === null ? null : String(row.finished_at),
      lanes,
    };
  }

  listRaces(limit = 30): RaceSummary[] {
    const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
    const rows = this.#db
      .prepare(`
        SELECT
          r.id, r.title, r.preset_id, r.language, r.fork_count, r.status,
          r.boot_ms, r.fork_ms, r.fork_mode, r.winner_strategy,
          r.winner_total_ms, r.winner_exec_ms, r.demo_mode, r.created_at, r.finished_at,
          (SELECT COUNT(*) FROM lanes l WHERE l.race_id = r.id AND l.status = 'passed') AS passed_count
        FROM races r
        ORDER BY r.created_at DESC
        LIMIT ?
      `)
      .all(safeLimit) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      preset_id: row.preset_id === null ? null : String(row.preset_id),
      language: String(row.language) as SupportedLanguage,
      fork_count: Number(row.fork_count),
      status: String(row.status) as RaceStatus,
      boot_ms: row.boot_ms === null ? null : Number(row.boot_ms),
      fork_ms: row.fork_ms === null ? null : Number(row.fork_ms),
      fork_mode: String(row.fork_mode) as ForkMode,
      winner_strategy: row.winner_strategy === null ? null : String(row.winner_strategy),
      winner_total_ms: row.winner_total_ms === null ? null : Number(row.winner_total_ms),
      winner_exec_ms: row.winner_exec_ms === null ? null : Number(row.winner_exec_ms),
      passed_count: Number(row.passed_count),
      demo_mode: Boolean(row.demo_mode),
      created_at: String(row.created_at),
      finished_at: row.finished_at === null ? null : String(row.finished_at),
    }));
  }

  deleteRace(raceId: string): boolean {
    const res = this.#db.prepare("DELETE FROM races WHERE id = ?").run(raceId);
    return Number(res.changes) > 0;
  }

  getStats(): ArenaStats {
    const agg = this.#db
      .prepare(`
        SELECT
          COUNT(*) AS total_races,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_races,
          AVG(boot_ms) AS avg_boot_ms,
          AVG(fork_ms) AS avg_fork_ms,
          MIN(fork_ms) AS fastest_fork_ms,
          MIN(winner_total_ms) AS fastest_pass_ms
        FROM races
      `)
      .get() as Record<string, unknown>;

    const strategyRows = this.#db
      .prepare(`
        SELECT
          l.strategy_id,
          l.strategy_label,
          COUNT(*) AS races,
          SUM(CASE WHEN l.status = 'passed' THEN 1 ELSE 0 END) AS passes,
          SUM(CASE WHEN l.is_winner = 1 THEN 1 ELSE 0 END) AS wins,
          AVG(CASE WHEN l.status = 'passed' THEN l.total_ms END) AS avg_total_ms,
          AVG(CASE WHEN l.status = 'passed' THEN l.exec_ms END) AS avg_exec_ms
        FROM lanes l
        JOIN races r ON r.id = l.race_id
        WHERE l.status IN ('passed', 'failed')
          AND NOT (
            l.status = 'failed'
            AND (
              LOWER(COALESCE(l.error_message, '')) LIKE '%concurrency%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%429%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%503%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%node_unavailable%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%service_unavailable%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%rate_limit%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%interrupted by server restart%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%service restarted%'
              OR LOWER(COALESCE(l.error_message, '')) LIKE '%service shutting down%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%concurrency%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%429%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%503%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%node_unavailable%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%service_unavailable%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%rate_limit%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%interrupted by server restart%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%service restarted%'
              OR LOWER(COALESCE(r.error_message, '')) LIKE '%service shutting down%'
            )
          )
        GROUP BY l.strategy_id, l.strategy_label
        ORDER BY wins DESC, passes DESC, avg_total_ms ASC
      `)
      .all() as Array<Record<string, unknown>>;

    const strategies: StrategyLeaderboardRow[] = strategyRows.map((row) => {
      const races = Number(row.races);
      const passes = Number(row.passes);
      const wins = Number(row.wins);
      return {
        strategy_id: String(row.strategy_id),
        strategy_label: String(row.strategy_label),
        races,
        passes,
        wins,
        win_rate: races > 0 ? Math.round((wins / races) * 1000) / 10 : 0,
        pass_rate: races > 0 ? Math.round((passes / races) * 1000) / 10 : 0,
        avg_total_ms: toNullableRounded(row.avg_total_ms),
        avg_exec_ms: toNullableRounded(row.avg_exec_ms),
      };
    });

    return {
      total_races: Number(agg.total_races ?? 0),
      completed_races: Number(agg.completed_races ?? 0),
      avg_boot_ms: toNullableRounded(agg.avg_boot_ms),
      avg_fork_ms: toNullableRounded(agg.avg_fork_ms),
      fastest_fork_ms: toNullableRounded(agg.fastest_fork_ms),
      fastest_pass_ms: toNullableRounded(agg.fastest_pass_ms),
      strategies,
    };
  }

  /**
   * On restart, any races still marked queued/booting/forking/racing/running from a prior crashed process
   * are marked failed cleanly so the UI never spins forever.
   */
  markInterruptedRaces(): number {
    const now = new Date().toISOString();
    const reason = "Interrupted by server restart";
    this.#db.exec("BEGIN");
    try {
      this.#db
        .prepare(`
          UPDATE lanes
          SET status = 'failed',
              error_message = COALESCE(error_message, ?),
              finished_at = COALESCE(finished_at, ?)
          WHERE race_id IN (
            SELECT id FROM races WHERE status IN ('queued', 'booting', 'forking', 'racing', 'running')
          )
            AND status NOT IN ('passed', 'failed')
        `)
        .run(reason, now);

      const res = this.#db
        .prepare(`
          UPDATE races
          SET status = 'failed',
              error_message = COALESCE(error_message, ?),
              finished_at = COALESCE(finished_at, ?)
          WHERE status IN ('queued', 'booting', 'forking', 'racing', 'running')
        `)
        .run(reason, now);

      this.#db.exec("COMMIT");
      return Number(res.changes);
    } catch (err) {
      this.#db.exec("ROLLBACK");
      throw err;
    }
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    try {
      this.#db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // Best-effort checkpoint on shutdown.
    }
    this.#db.close();
  }
}

function hydrateLane(row: Record<string, unknown>): LaneRecord {
  return {
    id: String(row.id),
    race_id: String(row.race_id),
    lane_index: Number(row.lane_index),
    strategy_id: String(row.strategy_id),
    strategy_label: String(row.strategy_label),
    strategy_short: String(row.strategy_short),
    temperature: Number(row.temperature),
    sandbox_id: row.sandbox_id === null ? null : String(row.sandbox_id),
    status: String(row.status) as LaneStatus,
    attempt: Number(row.attempt),
    max_attempts: Number(row.max_attempts),
    infer_ms: row.infer_ms === null ? null : Number(row.infer_ms),
    exec_ms: row.exec_ms === null ? null : Number(row.exec_ms),
    total_ms: row.total_ms === null ? null : Number(row.total_ms),
    exit_code: row.exit_code === null ? null : Number(row.exit_code),
    prompt_tokens: row.prompt_tokens === null ? null : Number(row.prompt_tokens),
    completion_tokens: row.completion_tokens === null ? null : Number(row.completion_tokens),
    candidate_code: row.candidate_code === null ? null : String(row.candidate_code),
    diff_text: row.diff_text === null ? null : String(row.diff_text),
    diff_additions: Number(row.diff_additions ?? 0),
    diff_deletions: Number(row.diff_deletions ?? 0),
    stdout: String(row.stdout ?? ""),
    stderr: String(row.stderr ?? ""),
    logs: parseJsonArray<LaneLogEntry>(row.logs_json),
    first_attempt: parseFirstAttempt(row.first_attempt_json),
    error_message: row.error_message === null ? null : String(row.error_message),
    is_winner: Boolean(row.is_winner),
    started_at: row.started_at === null ? null : String(row.started_at),
    finished_at: row.finished_at === null ? null : String(row.finished_at),
  };
}

function parseFirstAttempt(raw: unknown): LaneRecord["first_attempt"] {
  if (typeof raw !== "string") return null;
  try {
    const data = JSON.parse(raw);
    return typeof data?.candidate_code === "string" && typeof data.diff_text === "string" ? data : null;
  } catch {
    return null;
  }
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function toNullableRounded(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}
