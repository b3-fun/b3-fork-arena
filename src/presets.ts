import type { PresetChallenge, SupportedLanguage } from "./types.ts";

export function runtimeSpecForLanguage(language: SupportedLanguage): {
  sourceFilename: string;
  testFilename: string;
  testCommand: string[];
} {
  if (language === "javascript") {
    return {
      sourceFilename: "solution.mjs",
      testFilename: "test_solution.mjs",
      testCommand: ["node", "--test", "test_solution.mjs"],
    };
  }
  return {
    sourceFilename: "solution.py",
    testFilename: "test_solution.py",
    testCommand: ["python3", "-m", "unittest", "-v", "test_solution.py"],
  };
}

export const PRESET_CHALLENGES: readonly PresetChallenge[] = [
  {
    id: "token-bucket-race",
    title: "Token Bucket Race Condition",
    category: "Concurrency",
    difficulty: "Medium",
    language: "python",
    description:
      "A concurrent rate limiter oversubscribes past capacity under 16 racing threads, lets idle refills exceed capacity, and allows invalid token costs.",
    bug_summary:
      "Missing lock around refill/check/deduct, missing capacity clamp on refill, and non-atomic state updates.",
    source_filename: "solution.py",
    test_filename: "test_solution.py",
    test_command: ["python3", "-m", "unittest", "-v", "test_solution.py"],
    source_code: `import time
from typing import Callable


class TokenBucket:
    """Rate limiter supporting burst capacity and steady refill_rate tokens/sec."""

    def __init__(
        self,
        capacity: float,
        refill_rate: float,
        clock: Callable[[], float] | None = None,
    ) -> None:
        if capacity <= 0 or refill_rate < 0:
            raise ValueError("capacity must be > 0 and refill_rate >= 0")
        self.capacity = float(capacity)
        self.refill_rate = float(refill_rate)
        self._clock = clock or time.monotonic
        self.tokens = float(capacity)
        self._last_refill = self._clock()

    def _refill(self) -> None:
        now = self._clock()
        elapsed = now - self._last_refill
        if elapsed > 0:
            # BUG: never caps tokens at capacity and races with concurrent threads
            self.tokens += elapsed * self.refill_rate
            self._last_refill = now

    def allow(self, cost: float = 1.0) -> bool:
        # BUG: no validation on negative/NaN cost, no lock around check + deduct
        self._refill()
        if self.tokens >= cost:
            # Yield briefly to expose race conditions under contention
            time.sleep(0.0002)
            self.tokens -= cost
            return True
        return False

    def available(self) -> float:
        self._refill()
        return self.tokens
`,
    test_code: `import math
import threading
import unittest
from solution import TokenBucket


class FakeClock:
    def __init__(self, start: float = 100.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class TestTokenBucket(unittest.TestCase):
    def test_concurrent_burst_never_oversubscribes(self) -> None:
        clock = FakeClock()
        bucket = TokenBucket(capacity=20, refill_rate=0.0, clock=clock)
        barrier = threading.Barrier(16)
        allowed_count = 0
        count_lock = threading.Lock()

        def worker() -> None:
            nonlocal allowed_count
            barrier.wait()
            local_ok = 0
            for _ in range(3):
                if bucket.allow(1.0):
                    local_ok += 1
            with count_lock:
                allowed_count += local_ok

        threads = [threading.Thread(target=worker) for _ in range(16)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(allowed_count, 20)
        self.assertGreaterEqual(bucket.available(), 0.0)
        self.assertAlmostEqual(bucket.available(), 0.0, places=6)

    def test_refill_is_clamped_to_capacity(self) -> None:
        clock = FakeClock()
        bucket = TokenBucket(capacity=10, refill_rate=5.0, clock=clock)
        self.assertTrue(bucket.allow(6.0))
        self.assertAlmostEqual(bucket.available(), 4.0, places=6)
        clock.advance(100.0)
        self.assertAlmostEqual(bucket.available(), 10.0, places=6)
        self.assertFalse(bucket.allow(11.0))

    def test_clock_rewind_does_not_subtract_tokens(self) -> None:
        clock = FakeClock(50.0)
        bucket = TokenBucket(capacity=5, refill_rate=2.0, clock=clock)
        self.assertTrue(bucket.allow(2.0))
        clock.advance(-10.0)
        self.assertAlmostEqual(bucket.available(), 3.0, places=6)

    def test_invalid_cost_raises_value_error(self) -> None:
        bucket = TokenBucket(capacity=5, refill_rate=1.0)
        for bad in (-1.0, math.nan, math.inf):
            with self.assertRaises(ValueError):
                bucket.allow(bad)
        self.assertTrue(bucket.allow(0.0))


if __name__ == "__main__":
    unittest.main()
`,
  },
  {
    id: "cron-next-tick",
    title: "Cron Expression Next-Tick Bug",
    category: "Parser",
    difficulty: "Hard",
    language: "python",
    description:
      "A 5-field cron scheduler mishandles strictly-after boundaries, stepped sub-ranges like 10-30/5, Sunday=7 aliases, and leap-year Feb 29 rollovers.",
    bug_summary:
      "Includes after_dt instead of advancing +1m, ignores range bounds on stepped expressions, rejects Sunday=7, and fails calendar rollover.",
    source_filename: "solution.py",
    test_filename: "test_solution.py",
    test_command: ["python3", "-m", "unittest", "-v", "test_solution.py"],
    source_code: `from datetime import datetime, timedelta


def _parse_field(expr: str, low: int, high: int) -> set[int]:
    values: set[int] = set()
    for part in expr.split(","):
        if "/" in part:
            base, step_str = part.split("/", 1)
            step = int(step_str)
            # BUG: ignores sub-ranges like 10-30/5 and skips step <= 0 check
            values.update(range(low, high + 1, step))
        elif "-" in part:
            start_str, end_str = part.split("-", 1)
            values.update(range(int(start_str), int(end_str) + 1))
        elif part == "*":
            values.update(range(low, high + 1))
        else:
            values.add(int(part))
    return values


def _schedule(cron_expr: str, after: datetime):
    """Compile five fields for next_run. Return the first eligible whole minute,
    the search horizon in days and five sets. The iterator uses datetime.weekday().
    """
    fields = cron_expr.strip().split()
    if len(fields) != 5:
        raise ValueError("cron expression must have exactly 5 fields")

    minutes = _parse_field(fields[0], 0, 59)
    hours = _parse_field(fields[1], 0, 23)
    doms = _parse_field(fields[2], 1, 31)
    months = _parse_field(fields[3], 1, 12)
    dows = _parse_field(fields[4], 0, 6)  # BUG: cron aliases and Python weekday numbering

    start = after.replace(second=0, microsecond=0)  # BUG: includes the current minute
    days = 367  # BUG: can stop before the next leap day
    return start, days, minutes, hours, doms, months, dows

# --- Provided calendar iterator (unchanged) ---
def next_run(cron_expr: str, after: datetime) -> datetime:
    """Search from the inclusive lower bound, in calendar order."""
    start, days, minutes, hours, doms, months, dows = _schedule(cron_expr, after)
    for offset in range(min(days, (datetime.max.date() - start.date()).days + 1)):
        day = start + timedelta(days=offset)
        if day.month not in months or day.day not in doms:
            continue
        if day.weekday() not in dows:
            continue
        for hour in sorted(hours):
            for minute in sorted(minutes):
                candidate = day.replace(hour=hour, minute=minute)
                if candidate >= start:
                    return candidate

    raise ValueError("no matching schedule found")
`,
    test_code: `from datetime import datetime
import unittest
from solution import next_run


class TestCronNextRun(unittest.TestCase):
    def test_strictly_after_exact_match(self) -> None:
        dt = datetime(2026, 3, 15, 10, 30, 0)
        self.assertEqual(next_run("30 10 * * *", dt), datetime(2026, 3, 16, 10, 30))

    def test_stepped_subrange_bounds(self) -> None:
        dt = datetime(2026, 3, 15, 10, 25, 45)
        self.assertEqual(next_run("10-30/5 * * * *", dt), datetime(2026, 3, 15, 10, 30))
        dt2 = datetime(2026, 3, 15, 10, 30, 0)
        self.assertEqual(next_run("10-30/5 * * * *", dt2), datetime(2026, 3, 15, 11, 10))

    def test_sunday_zero_and_seven_aliases(self) -> None:
        # 2026-03-14 is Saturday, 2026-03-15 is Sunday
        sat = datetime(2026, 3, 14, 23, 59, 0)
        self.assertEqual(next_run("0 0 * * 0", sat), datetime(2026, 3, 15, 0, 0))
        self.assertEqual(next_run("0 0 * * 7", sat), datetime(2026, 3, 15, 0, 0))

    def test_year_rollover_and_leap_day(self) -> None:
        nye = datetime(2026, 12, 31, 23, 59, 0)
        self.assertEqual(next_run("0 0 1 1 *", nye), datetime(2027, 1, 1, 0, 0))

        after_leap = datetime(2025, 3, 1, 0, 0, 0)
        self.assertEqual(next_run("15 6 29 2 *", after_leap), datetime(2028, 2, 29, 6, 15))

    def test_validation_rejects_bad_expressions(self) -> None:
        dt = datetime(2026, 1, 1, 0, 0)
        for bad in ("* * *", "60 * * * *", "*/0 * * * *", "20-10 * * * *", "* * * 13 *"):
            with self.assertRaises(ValueError):
                next_run(bad, dt)


if __name__ == "__main__":
    unittest.main()
`,
  },
  {
    id: "weighted-job-dp",
    title: "Weighted Job Scheduler O(n log n)",
    category: "DP Optimization",
    difficulty: "Hard",
    language: "python",
    description:
      "Naive exponential recursion blows past the 250 ms budget on 3,000 jobs and mishandles touching intervals (end == start) and deterministic tie-breaking.",
    bug_summary:
      "O(2^n) backtracking times out on large schedules, rejects touching endpoints, and skips job-ID reconstruction.",
    source_filename: "solution.py",
    test_filename: "test_solution.py",
    test_command: ["python3", "-m", "unittest", "-v", "test_solution.py"],
    source_code: `from typing import Sequence


def max_profit_schedule(jobs: Sequence[tuple[str, int, int, int]]) -> tuple[int, list[str]]:
    """Select non-overlapping jobs maximizing total profit.

    Each job is (job_id, start, end, profit) with start < end and profit >= 0.
    Touching intervals (job_a.end == job_b.start) are compatible and do NOT overlap.
    Returns (max_profit, selected_job_ids) sorted chronologically by (start, end, job_id).
    """
    if not jobs:
        return 0, []

    ordered = sorted(jobs, key=lambda j: (j[1], j[2], j[0]))

    def backtrack(idx: int, last_end: int) -> tuple[int, list[str]]:
        if idx == len(ordered):
            return 0, []
        best_p, best_ids = backtrack(idx + 1, last_end)
        jid, start, end, profit = ordered[idx]
        # BUG 1: strict > rejects touching intervals (start == last_end)
        # BUG 2: O(2^n) exponential recursion fails 3,000-job performance benchmark
        if start > last_end and profit > 0:
            take_p, take_ids = backtrack(idx + 1, end)
            if take_p + profit > best_p:
                best_p = take_p + profit
                best_ids = [jid] + take_ids
        return best_p, best_ids

    return backtrack(0, -10**18)
`,
    test_code: `import random
import time
import unittest
from solution import max_profit_schedule


class TestWeightedJobScheduler(unittest.TestCase):
    def test_empty_and_touching_intervals(self) -> None:
        self.assertEqual(max_profit_schedule([]), (0, []))
        jobs = [
            ("a", 0, 3, 5),
            ("b", 3, 6, 7),
            ("c", 2, 5, 10),
            ("d", 6, 9, 4),
        ]
        profit, selected = max_profit_schedule(jobs)
        self.assertEqual(profit, 16)
        self.assertEqual(selected, ["a", "b", "d"])

    def test_overlapping_optimality_and_validity(self) -> None:
        jobs = [
            ("j1", 1, 4, 5),
            ("j2", 3, 5, 6),
            ("j3", 0, 6, 5),
            ("j4", 4, 7, 4),
            ("j5", 3, 8, 11),
            ("j6", 5, 9, 2),
            ("j7", 6, 10, 12),
            ("j8", 8, 11, 4),
        ]
        profit, selected = max_profit_schedule(jobs)
        self.assertEqual(profit, 18)
        by_id = {j[0]: j for j in jobs}
        chosen = [by_id[jid] for jid in selected]
        self.assertEqual(sum(j[3] for j in chosen), profit)
        for prev, nxt in zip(chosen, chosen[1:]):
            self.assertLessEqual(prev[2], nxt[1])

    def test_large_3000_jobs_within_250ms(self) -> None:
        rng = random.Random(42)
        jobs = []
        for i in range(3000):
            s = rng.randint(0, 5000)
            e = s + rng.randint(1, 120)
            p = rng.randint(1, 500)
            jobs.append((f"job-{i:04d}", s, e, p))

        t0 = time.perf_counter()
        profit, selected = max_profit_schedule(jobs)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0

        self.assertLess(elapsed_ms, 250.0, f"Too slow: {elapsed_ms:.1f}ms (budget 250ms)")
        by_id = {j[0]: j for j in jobs}
        chosen = [by_id[jid] for jid in selected]
        self.assertEqual(sum(j[3] for j in chosen), profit)
        self.assertGreater(profit, 25000)
        for prev, nxt in zip(chosen, chosen[1:]):
            self.assertLessEqual(prev[2], nxt[1])


if __name__ == "__main__":
    unittest.main()
`,
  },
  {
    id: "mini-sql-3vl",
    title: "Mini SQL Query Engine (3VL + ORDER BY)",
    category: "Query Engine",
    difficulty: "Hard",
    language: "javascript",
    description:
      "An in-memory SQL filter/sorter gives AND and OR equal precedence, breaks SQL NULL three-valued logic, mutates caller rows, and sorts numbers as strings.",
    bug_summary:
      "AND and OR share a priority, null != x returns true, sorting changes the input array and numbers compare as strings.",
    source_filename: "solution.mjs",
    test_filename: "test_solution.mjs",
    test_command: ["node", "--test", "test_solution.mjs"],
    source_code: String.raw`/**
 * Execute a structured mini-SQL query against an array of row objects without mutating rows.
 *
 * query shape:
 * {
 *   where?: string, // Supports =, !=, >, <, >=, <=, IS NULL, IS NOT NULL, IN (...), AND, OR, NOT, parentheses
 *   orderBy?: Array<{ column: string, direction?: "ASC" | "DESC" }>, // NULLS LAST
 *   limit?: number,
 *   offset?: number,
 * }
 */
export function executeQuery(rows, query = {}) {
  let result = rows; // BUG: mutates caller array on sort

  if (query.where && query.where.trim()) {
    const tree = parseWhere(query.where, priority);
    result = result.filter((row) => evaluate(tree, row));
  }

  if (Array.isArray(query.orderBy) && query.orderBy.length > 0) {
    result.sort((a, b) => {
      for (const spec of query.orderBy) {
        const cmp = compareValues(a[spec.column], b[spec.column], spec.direction);
        if (cmp !== 0) return cmp;
      }
      return 0;
    });
  }

  const offset = query.offset ?? 0;
  const end = query.limit !== undefined ? offset + query.limit : undefined;
  return result.slice(offset, end);
}

// Compare a single key. Zero lets the caller try the next key.
function compareValues(left, right, direction = "ASC") {
  // BUG: string coercion sorts 10 before 2 and treats null like "".
  const a = String(left ?? "");
  const b = String(right ?? "");
  const ascending = a < b ? -1 : a > b ? 1 : 0;
  return direction === "DESC" ? -ascending : ascending;
}

// parseWhere calls this for AND and OR. Larger numbers bind tighter.
function priority(op) {
  return 1; // BUG: equal priorities group the expression left to right.
}

function evaluate(node, row) {
  // BUG: JavaScript booleans and comparisons lose SQL UNKNOWN.
  if (node.type === "NOT") return !evaluate(node.expr, row);
  if (node.type === "AND") return evaluate(node.left, row) && evaluate(node.right, row);
  if (node.type === "OR") return evaluate(node.left, row) || evaluate(node.right, row);
  const lhs = row[node.col];
  if (node.type === "IS_NULL") return node.negated ? lhs != null : lhs == null;
  if (node.type === "IN") return node.values.includes(lhs);
  const { op, value: rhs } = node;
  if (op === "=") return lhs === rhs;
  if (op === "!=") return lhs !== rhs;
  if (op === ">") return lhs > rhs;
  if (op === "<") return lhs < rhs;
  if (op === ">=") return lhs >= rhs;
  if (op === "<=") return lhs <= rhs;
  return false;
}

// --- Provided SQL parser (unchanged) ---
// Parse syntax only. The caller supplies binary precedence and evaluates the tree.
function parseWhere(input, priority) {
  const sql = input.trim();
  const lexeme = /\s*('(?:''|[^'])*'|"(?:""|[^"])*"|[a-z_]\w*|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|!=|>=|<=|[=><(),])/iy;
  const tokens = [];
  while (lexeme.lastIndex < sql.length) {
    const start = lexeme.lastIndex;
    const match = lexeme.exec(sql);
    if (!match) throw new SyntaxError("Invalid WHERE token at " + start);
    tokens.push(match[1]);
  }
  let cursor = 0;
  const peek = () => tokens[cursor]?.toUpperCase();
  function take(expected) {
    if (cursor >= tokens.length || (expected && peek() !== expected)) {
      throw new SyntaxError("Expected " + (expected || "token") + " at token " + cursor);
    }
    return tokens[cursor++];
  }
  function literal() {
    const raw = take();
    if (raw[0] === "'") return raw.slice(1, -1).replaceAll("''", "'");
    if (raw[0] === '"') return raw.slice(1, -1).replaceAll('""', '"');
    if (raw.toUpperCase() === "NULL") return null;
    if (Number.isFinite(Number(raw))) return Number(raw);
    throw new SyntaxError("Expected a quoted string, number or NULL");
  }
  function primary() {
    if (peek() === "NOT") {
      take();
      return { type: "NOT", expr: primary() };
    }
    if (peek() === "(") {
      take();
      const node = expression();
      take(")");
      return node;
    }
    const col = take();
    if (!/^[a-z_]\w*$/i.test(col)) throw new SyntaxError("Expected column");
    if (peek() === "IS") {
      take();
      const negated = peek() === "NOT";
      if (negated) take();
      take("NULL");
      return { type: "IS_NULL", col, negated };
    }
    if (peek() === "IN" || peek() === "NOT") {
      const negated = peek() === "NOT";
      if (negated) take();
      take("IN");
      take("(");
      const values = [literal()];
      while (peek() === ",") {
        take();
        values.push(literal());
      }
      take(")");
      const node = { type: "IN", col, values };
      return negated ? { type: "NOT", expr: node } : node;
    }
    const op = take();
    if (!["=", "!=", ">", "<", ">=", "<="].includes(op)) throw new SyntaxError("Expected comparison");
    return { type: "CMP", col, op, value: literal() };
  }
  function expression(minimum = -Infinity) {
    let left = primary();
    while (peek() === "AND" || peek() === "OR") {
      const type = peek();
      const rank = priority(type);
      if (rank <= minimum) break;
      take();
      left = { type, left, right: expression(rank) };
    }
    return left;
  }
  const root = expression();
  if (cursor !== tokens.length) throw new SyntaxError("Unexpected trailing WHERE tokens");
  return root;
}
`,
    test_code: `import test from "node:test";
import assert from "node:assert/strict";
import { executeQuery } from "./solution.mjs";

const ROWS = [
  { id: 1, team: "core", score: 100, tier: "pro" },
  { id: 2, team: "core", score: 20, tier: "free" },
  { id: 3, team: "infra", score: 9, tier: "pro" },
  { id: 4, team: "infra", score: null, tier: "pro" },
  { id: 5, team: "ml", score: 50, tier: null },
  { id: 6, team: "ml", score: 20, tier: "enterprise" },
];

// Check each query against fresh rows so mutations cannot leak into later checks.
function checkedQuery(query) {
  const rows = structuredClone(ROWS);
  const result = executeQuery(rows, query);
  assert.deepEqual(rows, ROWS, "Sorting must leave the original row order unchanged.");
  return result;
}

test("AND binds tighter than OR, parentheses and NOT work", () => {
  const res = checkedQuery({
    where: "team = 'core' OR team = 'infra' AND score > 5",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(
    res.map((r) => r.id),
    [1, 2, 3],
    "The right side of OR can still match when the left side is false. Check both predicates.",
  );

  // A left-to-right evaluator would discard the second core row here.
  const precedence = checkedQuery({
    where: "team = 'core' OR team = 'infra' AND score > 50",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(precedence.map((r) => r.id), [1, 2],
    "The score condition belongs to the infra branch. AND binds more tightly than OR.");

  const grouped = checkedQuery({
    where: "(team = 'core' OR team = 'ml') AND NOT (score = 20)",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(
    grouped.map((r) => r.id),
    [1, 5],
  );
});

test("SQL three-valued NULL semantics for !=, =, NOT, IS NULL, and IN", () => {
  // In SQL, score != 20 yields UNKNOWN for score=null (row 4 must NOT match).
  // NOT (score = 20) also yields UNKNOWN for score=null (row 4 must NOT match).
  const neq = checkedQuery({
    where: "score != 20",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(
    neq.map((r) => r.id),
    [1, 3, 5],
    "A missing score cannot satisfy !=. Check for null before comparing.",
  );

  const notEq = checkedQuery({
    where: "NOT (score = 20)",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(
    notEq.map((r) => r.id),
    [1, 3, 5],
    "NOT preserves UNKNOWN. Check equality first. NULL = a value must be UNKNOWN, never false.",
  );

  const nulls = checkedQuery({
    where: "score IS NULL OR tier IS NULL",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(
    nulls.map((r) => r.id),
    [4, 5],
    "Each IS NULL test returns a boolean. Either side of OR can match independently.",
  );

  const inList = checkedQuery({
    where: "tier IN ('pro', 'enterprise') AND score IS NOT NULL",
    orderBy: [{ column: "id", direction: "ASC" }],
  });
  assert.deepEqual(
    inList.map((r) => r.id),
    [1, 3, 6],
  );
});

test("numeric ORDER BY with NULLS LAST, LIMIT/OFFSET, and non-mutation", () => {
  const sorted = checkedQuery({
    orderBy: [
      { column: "score", direction: "ASC" },
      { column: "id", direction: "DESC" },
    ],
  });
  assert.deepEqual(
    sorted.map((r) => r.id),
    [3, 6, 2, 5, 1, 4],
    "Sort scores numerically from lowest to highest. Break ties by descending id and place nulls last.",
  );

  // Isolate sorting from pagination so a misplaced row cannot look like an offset bug.
  const descending = checkedQuery({
    orderBy: [{ column: "score", direction: "DESC" }],
  });
  assert.deepEqual(
    descending.map((r) => r.score),
    [100, 50, 20, 20, 9, null],
    "ASC, secondary keys and non-mutation passed. Check DESC with nulls last before pagination.",
  );

  const paged = checkedQuery({
    orderBy: [{ column: "score", direction: "DESC" }],
    offset: 1,
    limit: 2,
  });
  assert.deepEqual(
    paged.map((r) => r.id),
    [5, 2],
    "Full ASC and DESC orders passed. Check stable ties and pagination.",
  );
});
`,
  },
  {
    id: "dag-async-scheduler",
    title: "Async DAG Scheduler Concurrency & Cycle Guard",
    category: "Async Scheduler",
    difficulty: "Medium",
    language: "javascript",
    description:
      "An async DAG runner hangs indefinitely on dependency cycles, exceeds the concurrency limit when multiple dependents unblock together, and fails to retry transient errors.",
    bug_summary:
      "No topological cycle check, unbounded wave dispatch violates concurrency cap, and retries option is ignored.",
    source_filename: "solution.mjs",
    test_filename: "test_solution.mjs",
    test_command: ["node", "--test", "test_solution.mjs"],
    source_code: `export class CycleError extends Error {
  constructor(message = "Dependency cycle detected") {
    super(message);
    this.name = "CycleError";
  }
}

/**
 * Execute a DAG of async tasks with bounded concurrency and per-task retries.
 *
 * Each task: { id: string, deps?: string[], retries?: number, run: (depResults: Record<string, any>) => Promise<any> }
 * Returns: { results: Record<string, any>, order: string[] }
 */
export async function runDag(tasks, options = {}) {
  const concurrency = options.concurrency ?? Infinity;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const results = {};
  const order = [];
  const completed = new Set();

  // BUG 1: does not validate unknown dependencies or detect cycles (infinite loop!)
  // BUG 2: launches all ready tasks at once, ignoring concurrency limit
  // BUG 3: never retries transient failures
  while (completed.size < tasks.length) {
    const ready = tasks.filter(
      (t) => !completed.has(t.id) && (t.deps || []).every((d) => completed.has(d)),
    );
    await Promise.all(
      ready.map(async (task) => {
        const depResults = {};
        for (const dep of task.deps || []) depResults[dep] = results[dep];
        const value = await task.run(depResults);
        results[task.id] = value;
        completed.add(task.id);
        order.push(task.id);
      }),
    );
    void concurrency;
    void byId;
  }

  return { results, order };
}
`,
    test_code: `import test from "node:test";
import assert from "node:assert/strict";
import { CycleError, runDag } from "./solution.mjs";

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

test("enforces dependency order and strict concurrency cap", async () => {
  let active = 0;
  let maxActive = 0;

  const makeTask = (id, deps, ms, value) => ({
    id,
    deps,
    async run(depResults) {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await delay(ms);
      active -= 1;
      return value(depResults);
    },
  });

  const tasks = [
    makeTask("root", [], 10, () => 10),
    makeTask("b1", ["root"], 20, (d) => d.root + 1),
    makeTask("b2", ["root"], 20, (d) => d.root + 2),
    makeTask("b3", ["root"], 20, (d) => d.root + 3),
    makeTask("b4", ["root"], 20, (d) => d.root + 4),
    makeTask("join", ["b1", "b2", "b3", "b4"], 5, (d) => d.b1 + d.b2 + d.b3 + d.b4),
  ];

  const { results, order } = await runDag(tasks, { concurrency: 2 });
  assert.equal(maxActive, 2, \`Expected max concurrency 2, observed \${maxActive}\`);
  assert.equal(results.join, 50);
  assert.equal(order[0], "root");
  assert.equal(order[order.length - 1], "join");
});

test("retries transient errors up to task.retries", async () => {
  let attempts = 0;
  const { results } = await runDag(
    [
      {
        id: "flaky",
        retries: 2,
        async run() {
          attempts += 1;
          if (attempts < 3) throw new Error("transient network blip");
          return "recovered";
        },
      },
      {
        id: "after",
        deps: ["flaky"],
        async run(d) {
          return \`\${d.flaky}!\`;
        },
      },
    ],
    { concurrency: 2 },
  );

  assert.equal(attempts, 3);
  assert.equal(results.after, "recovered!");
});

test("rejects cycles fast with CycleError and rejects unknown deps", async () => {
  await assert.rejects(
    runDag([
      { id: "a", deps: ["b"], run: async () => 1 },
      { id: "b", deps: ["a"], run: async () => 2 },
    ]),
    (err) => err instanceof CycleError || err.name === "CycleError",
  );

  await assert.rejects(
    runDag([{ id: "a", deps: ["missing"], run: async () => 1 }]),
    /missing/,
  );
});
`,
  },
];

export function findPresetById(id: string | null | undefined): PresetChallenge | undefined {
  if (!id) return undefined;
  return PRESET_CHALLENGES.find((p) => p.id === id);
}

/**
 * Reference solutions used ONLY when DEMO_MODE=1 is explicitly enabled for offline UI previews.
 * Never exposed to real B3IQ inference prompts.
 */
export const DEMO_REFERENCE_SOLUTIONS: Record<string, string> = {
  "token-bucket-race": `import math
import threading
import time
from typing import Callable


class TokenBucket:
    """Thread-safe rate limiter supporting burst capacity and steady refill_rate tokens/sec."""

    def __init__(
        self,
        capacity: float,
        refill_rate: float,
        clock: Callable[[], float] | None = None,
    ) -> None:
        if not math.isfinite(capacity) or capacity <= 0:
            raise ValueError("capacity must be finite and > 0")
        if not math.isfinite(refill_rate) or refill_rate < 0:
            raise ValueError("refill_rate must be finite and >= 0")
        self.capacity = float(capacity)
        self.refill_rate = float(refill_rate)
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self.tokens = float(capacity)
        self._last_refill = self._clock()

    def _refill_locked(self) -> None:
        now = self._clock()
        elapsed = now - self._last_refill
        if elapsed > 0:
            self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_rate)
            self._last_refill = now
        elif elapsed < 0:
            self._last_refill = now

    def allow(self, cost: float = 1.0) -> bool:
        if not isinstance(cost, (int, float)) or not math.isfinite(cost) or cost < 0:
            raise ValueError("cost must be a finite number >= 0")
        with self._lock:
            self._refill_locked()
            if self.tokens >= cost:
                self.tokens -= cost
                return True
            return False

    def available(self) -> float:
        with self._lock:
            self._refill_locked()
            return self.tokens
`,
  "cron-next-tick": `import calendar
from datetime import datetime, timedelta


def _parse_field(expr: str, low: int, high: int, *, sunday_alias: bool = False) -> set[int]:
    if not expr:
        raise ValueError("empty cron field")
    values: set[int] = set()
    for part in expr.split(","):
        if not part:
            raise ValueError(f"empty segment in {expr!r}")
        step = 1
        range_part = part
        if "/" in part:
            pieces = part.split("/")
            if len(pieces) != 2 or not pieces[1].isdigit():
                raise ValueError(f"invalid step in {part!r}")
            range_part = pieces[0]
            step = int(pieces[1])
            if step <= 0:
                raise ValueError("step must be positive")

        if range_part == "*":
            start, end = low, high
        elif "-" in range_part:
            bounds = range_part.split("-")
            if len(bounds) != 2:
                raise ValueError(f"invalid range {range_part!r}")
            start, end = int(bounds[0]), int(bounds[1])
            if start > end:
                raise ValueError(f"descending range {range_part!r}")
        else:
            val = int(range_part)
            start = val
            end = high if "/" in part else val

        if start < low or end > high:
            raise ValueError(f"value out of bounds [{low}, {high}]: {part!r}")

        for v in range(start, end + 1, step):
            values.add(0 if (sunday_alias and v == 7) else v)

    if not values:
        raise ValueError(f"field {expr!r} matched no values")
    return values


def next_run(cron_expr: str, after: datetime) -> datetime:
    fields = cron_expr.strip().split()
    if len(fields) != 5:
        raise ValueError("cron expression must have exactly 5 fields")

    minutes = sorted(_parse_field(fields[0], 0, 59))
    hours = sorted(_parse_field(fields[1], 0, 23))
    doms = _parse_field(fields[2], 1, 31)
    months = sorted(_parse_field(fields[3], 1, 12))
    dows = _parse_field(fields[4], 0, 7, sunday_alias=True)

    cur = after.replace(second=0, microsecond=0) + timedelta(minutes=1)
    max_year = cur.year + 8

    while cur.year <= max_year:
        if cur.month not in months:
            nxt_month = next((m for m in months if m > cur.month), None)
            if nxt_month is None:
                cur = datetime(cur.year + 1, months[0], 1, hours[0], minutes[0])
            else:
                cur = datetime(cur.year, nxt_month, 1, hours[0], minutes[0])
            continue

        cron_dow = (cur.weekday() + 1) % 7
        if cur.day not in doms or cron_dow not in dows:
            days_in_month = calendar.monthrange(cur.year, cur.month)[1]
            if cur.day < days_in_month:
                cur = datetime(cur.year, cur.month, cur.day + 1, hours[0], minutes[0])
            elif cur.month == 12:
                cur = datetime(cur.year + 1, 1, 1, hours[0], minutes[0])
            else:
                cur = datetime(cur.year, cur.month + 1, 1, hours[0], minutes[0])
            continue

        if cur.hour not in hours:
            nxt_hour = next((h for h in hours if h > cur.hour), None)
            if nxt_hour is None:
                cur = (cur + timedelta(days=1)).replace(hour=hours[0], minute=minutes[0])
            else:
                cur = cur.replace(hour=nxt_hour, minute=minutes[0])
            continue

        if cur.minute not in minutes:
            nxt_min = next((m for m in minutes if m > cur.minute), None)
            if nxt_min is None:
                cur = (cur + timedelta(hours=1)).replace(minute=minutes[0])
            else:
                cur = cur.replace(minute=nxt_min)
            continue

        return cur

    raise ValueError("no matching schedule found within 8 years")
`,
  "weighted-job-dp": `from bisect import bisect_right
from typing import Sequence


def max_profit_schedule(jobs: Sequence[tuple[str, int, int, int]]) -> tuple[int, list[str]]:
    if not jobs:
        return 0, []

    ordered = sorted(jobs, key=lambda j: (j[2], j[1], j[0]))
    n = len(ordered)
    ends = [j[2] for j in ordered]

    dp = [0] * (n + 1)
    prev_idx = [0] * n
    take = [False] * n

    for i, (_jid, start, _end, profit) in enumerate(ordered):
        p = bisect_right(ends, start, 0, i)
        prev_idx[i] = p
        with_job = dp[p] + profit
        without_job = dp[i]
        if with_job > without_job:
            dp[i + 1] = with_job
            take[i] = True
        else:
            dp[i + 1] = without_job

    selected: list[str] = []
    i = n
    while i > 0:
        if take[i - 1]:
            selected.append(ordered[i - 1][0])
            i = prev_idx[i - 1]
        else:
            i -= 1

    selected.reverse()
    return dp[n], selected
`,
  "mini-sql-3vl": `export function executeQuery(rows, query = {}) {
  let result = rows.slice();

  if (query.where && query.where.trim()) {
    const ast = parseWhere(query.where);
    result = result.filter((row) => evalAst(ast, row) === true);
  }

  if (Array.isArray(query.orderBy) && query.orderBy.length > 0) {
    result.sort((a, b) => {
      for (const spec of query.orderBy) {
        const dir = (spec.direction || "ASC").toUpperCase() === "DESC" ? -1 : 1;
        const av = a[spec.column];
        const bv = b[spec.column];
        const aNull = av === null || av === undefined;
        const bNull = bv === null || bv === undefined;
        if (aNull && bNull) continue;
        if (aNull) return 1;
        if (bNull) return -1;
        if (typeof av === "number" && typeof bv === "number") {
          if (av !== bv) return (av - bv) * dir;
        } else {
          const cmp = String(av).localeCompare(String(bv));
          if (cmp !== 0) return cmp * dir;
        }
      }
      return 0;
    });
  }

  const offset = Math.max(0, query.offset ?? 0);
  const end = query.limit !== undefined ? offset + query.limit : undefined;
  return result.slice(offset, end);
}

function tokenize(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    if (/\\s/.test(input[i])) {
      i += 1;
      continue;
    }
    if (input[i] === "(" || input[i] === ")" || input[i] === ",") {
      tokens.push({ type: input[i], value: input[i] });
      i += 1;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === "!=" || two === ">=" || two === "<=") {
      tokens.push({ type: "OP", value: two });
      i += 2;
      continue;
    }
    if (input[i] === "=" || input[i] === ">" || input[i] === "<") {
      tokens.push({ type: "OP", value: input[i] });
      i += 1;
      continue;
    }
    if (input[i] === "'" || input[i] === '"') {
      const quote = input[i];
      let j = i + 1;
      let buf = "";
      while (j < input.length && input[j] !== quote) {
        buf += input[j];
        j += 1;
      }
      tokens.push({ type: "STRING", value: buf });
      i = j + 1;
      continue;
    }
    if (/[-0-9]/.test(input[i]) && (input[i] !== "-" || /[0-9]/.test(input[i + 1] || ""))) {
      let j = i + 1;
      while (j < input.length && /[0-9.]/.test(input[j])) j += 1;
      tokens.push({ type: "NUMBER", value: Number(input.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(input[i])) {
      let j = i + 1;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j])) j += 1;
      const word = input.slice(i, j);
      const upper = word.toUpperCase();
      if (["AND", "OR", "NOT", "IS", "NULL", "IN"].includes(upper)) {
        tokens.push({ type: upper, value: upper });
      } else {
        tokens.push({ type: "IDENT", value: word });
      }
      i = j;
      continue;
    }
    throw new Error(\`Unexpected character in WHERE clause: \${input[i]}\`);
  }
  return tokens;
}

function parseWhere(input) {
  const tokens = tokenize(input);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = (expected) => {
    const tok = tokens[pos];
    if (!tok || (expected && tok.type !== expected)) {
      throw new Error(\`Expected \${expected}, got \${tok ? tok.type : "EOF"}\`);
    }
    pos += 1;
    return tok;
  };

  function parseOr() {
    let node = parseAnd();
    while (peek()?.type === "OR") {
      consume("OR");
      node = { type: "OR", left: node, right: parseAnd() };
    }
    return node;
  }

  function parseAnd() {
    let node = parseNot();
    while (peek()?.type === "AND") {
      consume("AND");
      node = { type: "AND", left: node, right: parseNot() };
    }
    return node;
  }

  function parseNot() {
    if (peek()?.type === "NOT") {
      consume("NOT");
      return { type: "NOT", expr: parseNot() };
    }
    return parsePrimary();
  }

  function parseLiteral() {
    const tok = consume();
    if (tok.type === "STRING" || tok.type === "NUMBER") return tok.value;
    if (tok.type === "NULL") return null;
    return tok.value;
  }

  function parsePrimary() {
    if (peek()?.type === "(") {
      consume("(");
      const inner = parseOr();
      consume(")");
      return inner;
    }
    const col = consume("IDENT").value;
    if (peek()?.type === "IS") {
      consume("IS");
      let negated = false;
      if (peek()?.type === "NOT") {
        consume("NOT");
        negated = true;
      }
      consume("NULL");
      return { type: "IS_NULL", col, negated };
    }
    if (peek()?.type === "IN") {
      consume("IN");
      consume("(");
      const values = [];
      if (peek()?.type !== ")") {
        values.push(parseLiteral());
        while (peek()?.type === ",") {
          consume(",");
          values.push(parseLiteral());
        }
      }
      consume(")");
      return { type: "IN", col, values };
    }
    const op = consume("OP").value;
    const value = parseLiteral();
    return { type: "CMP", col, op, value };
  }

  return parseOr();
}

function evalAst(node, row) {
  switch (node.type) {
    case "OR": {
      const l = evalAst(node.left, row);
      const r = evalAst(node.right, row);
      if (l === true || r === true) return true;
      if (l === false && r === false) return false;
      return null;
    }
    case "AND": {
      const l = evalAst(node.left, row);
      const r = evalAst(node.right, row);
      if (l === false || r === false) return false;
      if (l === true && r === true) return true;
      return null;
    }
    case "NOT": {
      const v = evalAst(node.expr, row);
      return v === null ? null : !v;
    }
    case "IS_NULL": {
      const isNull = row[node.col] === null || row[node.col] === undefined;
      return node.negated ? !isNull : isNull;
    }
    case "IN": {
      const lhs = row[node.col];
      if (lhs === null || lhs === undefined) return null;
      let sawNull = false;
      for (const candidate of node.values) {
        if (candidate === null) {
          sawNull = true;
        } else if (lhs === candidate) {
          return true;
        }
      }
      return sawNull ? null : false;
    }
    case "CMP": {
      const lhs = row[node.col];
      const rhs = node.value;
      if (lhs === null || lhs === undefined || rhs === null || rhs === undefined) {
        return null;
      }
      if (node.op === "=") return lhs === rhs;
      if (node.op === "!=") return lhs !== rhs;
      if (node.op === ">") return lhs > rhs;
      if (node.op === "<") return lhs < rhs;
      if (node.op === ">=") return lhs >= rhs;
      if (node.op === "<=") return lhs <= rhs;
      return false;
    }
    default:
      return false;
  }
}
`,
  "dag-async-scheduler": `export class CycleError extends Error {
  constructor(message = "Dependency cycle detected") {
    super(message);
    this.name = "CycleError";
  }
}

export async function runDag(tasks, options = {}) {
  const concurrency = Math.max(1, options.concurrency ?? Infinity);
  const byId = new Map();
  for (const task of tasks) {
    if (byId.has(task.id)) throw new Error(\`Duplicate task id: \${task.id}\`);
    byId.set(task.id, task);
  }

  const inDegree = new Map();
  const dependents = new Map();
  for (const task of tasks) {
    inDegree.set(task.id, 0);
    dependents.set(task.id, []);
  }

  for (const task of tasks) {
    for (const dep of task.deps || []) {
      if (!byId.has(dep)) {
        throw new Error(\`Unknown dependency "\${dep}" for task "\${task.id}"\`);
      }
      inDegree.set(task.id, inDegree.get(task.id) + 1);
      dependents.get(dep).push(task.id);
    }
  }

  // Kahn's algorithm cycle validation before dispatching any work
  const topoDegree = new Map(inDegree);
  const topoQueue = [];
  for (const [id, deg] of topoDegree.entries()) {
    if (deg === 0) topoQueue.push(id);
  }
  let visited = 0;
  while (topoQueue.length > 0) {
    const id = topoQueue.shift();
    visited += 1;
    for (const nextId of dependents.get(id)) {
      const nextDeg = topoDegree.get(nextId) - 1;
      topoDegree.set(nextId, nextDeg);
      if (nextDeg === 0) topoQueue.push(nextId);
    }
  }
  if (visited !== tasks.length) {
    throw new CycleError("Dependency cycle detected in DAG");
  }

  const results = {};
  const order = [];
  if (tasks.length === 0) return { results, order };

  const readyQueue = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) readyQueue.push(id);
  }

  return await new Promise((resolve, reject) => {
    let running = 0;
    let finished = 0;
    let failed = false;

    const runWithRetries = async (task, depResults) => {
      const maxRetries = Math.max(0, task.retries ?? 0);
      let attempt = 0;
      while (true) {
        try {
          return await task.run(depResults);
        } catch (err) {
          if (attempt >= maxRetries) throw err;
          attempt += 1;
        }
      }
    };

    const schedule = () => {
      if (failed) return;
      while (running < concurrency && readyQueue.length > 0) {
        const id = readyQueue.shift();
        const task = byId.get(id);
        running += 1;

        const depResults = {};
        for (const dep of task.deps || []) depResults[dep] = results[dep];

        runWithRetries(task, depResults).then(
          (value) => {
            running -= 1;
            if (failed) return;
            results[id] = value;
            order.push(id);
            finished += 1;
            for (const nextId of dependents.get(id)) {
              const deg = inDegree.get(nextId) - 1;
              inDegree.set(nextId, deg);
              if (deg === 0) readyQueue.push(nextId);
            }
            if (finished === tasks.length) {
              resolve({ results, order });
            } else {
              schedule();
            }
          },
          (err) => {
            running -= 1;
            if (!failed) {
              failed = true;
              reject(err);
            }
          },
        );
      }
    };

    schedule();
  });
}
`,
};
