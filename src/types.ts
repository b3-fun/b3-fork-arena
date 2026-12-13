export type SupportedLanguage = "python" | "javascript";

export type RaceStatus = "booting" | "forking" | "racing" | "completed" | "failed";

export type ForkMode = "pending" | "fork" | "parallel_create" | "sequential_reuse" | "demo";

export type LaneStatus =
  | "queued"
  | "forked"
  | "thinking"
  | "testing"
  | "retrying"
  | "passed"
  | "failed";

export interface PresetChallenge {
  id: string;
  title: string;
  category: string;
  difficulty: "Medium" | "Hard";
  language: SupportedLanguage;
  description: string;
  bug_summary: string;
  source_filename: string;
  test_filename: string;
  test_command: string[];
  source_code: string;
  test_code: string;
}

export interface SolverStrategy {
  id: string;
  lane_index: number;
  label: string;
  short_label: string;
  temperature: number;
  summary: string;
  system_prompt: string;
}

export interface ServerTimingPhase {
  name: string;
  dur_ms: number;
}

export interface LaneLogEntry {
  ts: string;
  stream: "system" | "harness" | "stdout" | "stderr" | "retry" | "verdict";
  text: string;
  repair_targets?: string[];
}

export interface DiffStats {
  additions: number;
  deletions: number;
  hunks: number;
}

// Immutable evidence from the first execution, present only when a repair
// was attempted. Both attempts share the chronological log on the lane.
export interface FirstAttempt {
  // Elapsed from the shared race origin. Absent in historical receipts.
  elapsed_ms?: number;
  sandbox_id: string | null;
  candidate_code: string;
  diff_text: string;
  diff_additions: number;
  diff_deletions: number;
  exit_code: number | null;
  exec_ms: number | null;
  infer_ms: number | null;
  passed_count: number | null;
  reported_count: number | null;
  failed_count: number | null;
}

export interface LaneRecord {
  first_attempt?: FirstAttempt | null;
  id: string;
  race_id: string;
  lane_index: number;
  strategy_id: string;
  strategy_label: string;
  strategy_short: string;
  temperature: number;
  sandbox_id: string | null;
  status: LaneStatus;
  attempt: number;
  max_attempts: number;
  infer_ms: number | null;
  exec_ms: number | null;
  total_ms: number | null;
  exit_code: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  candidate_code: string | null;
  diff_text: string | null;
  diff_additions: number;
  diff_deletions: number;
  stdout: string;
  stderr: string;
  logs: LaneLogEntry[];
  error_message: string | null;
  is_winner: boolean;
  started_at: string | null;
  finished_at: string | null;
}

export interface RaceRecord {
  solver?: "harness" | "strategy";
  brief?: string;
  id: string;
  title: string;
  preset_id: string | null;
  language: SupportedLanguage;
  source_code: string;
  test_code: string;
  fork_count: number;
  model: string;
  status: RaceStatus;
  base_sandbox_id: string | null;
  boot_ms: number | null;
  seed_ms: number | null;
  fork_ms: number | null;
  fork_mode: ForkMode;
  fork_timing: ServerTimingPhase[];
  fork_fallback_reason: string | null;
  cleanup_ms: number | null;
  sandboxes_total: number;
  sandboxes_cleaned: number;
  winner_lane_id: string | null;
  winner_strategy: string | null;
  winner_total_ms: number | null;
  winner_exec_ms: number | null;
  error_message: string | null;
  demo_mode: boolean;
  created_at: string;
  finished_at: string | null;
  lanes: LaneRecord[];
}

export interface RaceSummary {
  id: string;
  title: string;
  preset_id: string | null;
  language: SupportedLanguage;
  fork_count: number;
  status: RaceStatus;
  boot_ms: number | null;
  fork_ms: number | null;
  fork_mode: ForkMode;
  winner_strategy: string | null;
  winner_total_ms: number | null;
  winner_exec_ms: number | null;
  passed_count: number;
  demo_mode: boolean;
  created_at: string;
  finished_at: string | null;
}

export interface StrategyLeaderboardRow {
  strategy_id: string;
  strategy_label: string;
  races: number;
  passes: number;
  wins: number;
  win_rate: number;
  pass_rate: number;
  avg_total_ms: number | null;
  avg_exec_ms: number | null;
}

export interface ArenaStats {
  total_races: number;
  completed_races: number;
  avg_boot_ms: number | null;
  avg_fork_ms: number | null;
  fastest_fork_ms: number | null;
  fastest_pass_ms: number | null;
  strategies: StrategyLeaderboardRow[];
}

export interface CreateRaceInput {
  solver?: "harness" | "strategy";
  brief?: string;
  title: string;
  preset_id?: string | null;
  language: SupportedLanguage;
  source_code: string;
  test_code: string;
  fork_count: number;
}

export interface RaceEvent {
  type:
    | "snapshot"
    | "race.started"
    | "race.base_ready"
    | "race.forked"
    | "lane.status"
    | "lane.log"
    | "lane.retry"
    | "lane.completed"
    | "race.finished"
    | "race.error";
  race_id: string;
  ts: string;
  payload: Record<string, unknown>;
}
