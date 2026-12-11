# B3IQ Fork Arena

[![Deploy on B3IQ](https://b3iq.org/button.svg)](https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-fork-arena)

Fork Arena races five isolated Firecracker microVMs against the same failing code and unit test suite at once. One base sandbox boots, receives the source and tests a single time, and splits into up to five copy-on-write forks via `POST /v1/sandboxes/{id}/fork`. Each fork runs a different solving strategy against `b3iq/default`, executes the test suite inside its own network-denied VM, retries once on failure, and streams terminal output over Server-Sent Events until the fastest passing patch takes P1.

No OpenAI key. No sandbox provider key. Every call stays inside the B3IQ node over `http://127.0.0.1:7700`.

## Deploy on B3IQ

Click the button above or run one command from your terminal:

```bash
npx b3iq deploy https://github.com/b3-fun/b3-fork-arena
```

`b3iq.yaml` provisions the `arena` service on port `8000` with a 1 GiB persistent SQLite volume mounted at `/data`, a `$25` spend cap on the public port grant, and `egress: deny` at runtime.

## What runs on B3IQ with zero external keys

| Component | B3IQ primitive | Endpoint / resource | External keys |
| :--- | :--- | :--- | :--- |
| Patch generation | Managed inference (`b3iq/default`) | `POST /v1/infer/chat/completions` | None |
| Base microVM boot | Forkable sandbox (`code-interpreter`) | `POST /v1/sandboxes` (`forkable: true`, `egress: deny`) | None |
| Source + test seeding | Guest file write | `PUT /v1/sandboxes/{id}/files?path=...&mkdir=1` | None |
| 5x parallel branching | Copy-on-write Firecracker fork | `POST /v1/sandboxes/{id}/fork` (`{ count: 5 }`) | None |
| Live test execution | Streamed sandbox exec | `POST /v1/sandboxes/{id}/exec?stream=true` | None |
| Guaranteed cleanup | Sandbox teardown in `finally` | `DELETE /v1/sandboxes/{id}` | None |
| Race history & leaderboard | SQLite (WAL) on B3IQ Volume | `volumes.arena` -> `/data/arena.db` | None |

If a target node does not support `POST /v1/sandboxes/{id}/fork` yet (HTTP `404`, `501`, or `409 fork_unavailable`), Fork Arena falls back to parallel `POST /v1/sandboxes` calls and labels the run `PARALLEL FALLBACK` in both the API payload and the pit wall header.

## How a race executes

1. **Base boot and seed.** Fork Arena creates one forkable `code-interpreter` microVM (`1 vCPU`, `512 MiB`, `egress: deny`, zero secrets), measures `boot_ms`, and writes `solution.{py|mjs}` plus `test_solution.{py|mjs}` under `/workspace/arena`.
2. **Copy-on-write fork.** A single `POST /v1/sandboxes/{base}/fork` call clones memory and disk into `2..5` isolated VMs. Fork Arena records wall-clock `fork_ms` alongside raw HTTP `Server-Timing` phases (`pause`, `snapshot`, `resume`, `restore`, `bind`, `total`).
3. **Parallel speculative solving.** All forked lanes run concurrently with distinct temperatures and system prompts:

| Lane | Strategy | Temp | Focus |
| :--- | :--- | ---: | :--- |
| 1 | Direct Minimal Fix | `0.15` | Surgical root-cause patch keeping signatures intact |
| 2 | Test-Driven Decomposition | `0.25` | Maps each assertion to pure helper invariants |
| 3 | Edge-Case First | `0.32` | Locks down concurrency races, nulls, and boundary rollovers |
| 4 | Algorithmic Rewrite | `0.38` | Optimizes asymptotic complexity for test runtime budgets |
| 5 | Defensive Refactor | `0.28` | Strict preconditions and non-mutating state transitions |

4. **Live streaming and one retry.** Each lane writes its candidate patch into its own fork and runs `python3 -m unittest -v test_solution.py` or `node --test test_solution.mjs` with `?stream=true`. If attempt 1 exits non-zero, stdout and stderr go straight back to the model for attempt 2.
5. **Winner and teardown.** The first lane to exit `0` claims P1. Once all lanes settle (or fail, or receive `SIGTERM`), `finally` deletes the base sandbox and every fork so zero orphan microVMs remain.

## Built-in benchmark presets

Five failing challenges ship ready to race in one click:

| Preset | Runtime | Category | Failure modes tested |
| :--- | :--- | :--- | :--- |
| Token Bucket Race Condition | Python 3.12 | Concurrency | 16-thread contention oversubscription, uncapped refill, negative/NaN cost |
| Cron Expression Next-Tick Bug | Python 3.12 | Parser | Strictly-after boundaries, `10-30/5` stepped sub-ranges, Sunday `0`/`7`, Feb 29 rollover |
| Weighted Job Scheduler O(n log n) | Python 3.12 | DP Optimization | Touching intervals (`end == start`), 3,000-job test under 250 ms budget |
| Mini SQL Query Engine (3VL + ORDER BY) | Node 24 | Query Engine | `NOT > AND > OR` precedence, SQL `NULL` three-valued logic, numeric `NULLS LAST` sort |
| Async DAG Scheduler Concurrency & Cycle Guard | Node 24 | Async Scheduler | Strict concurrency cap, `CycleError` rejection, per-task retry recovery |

## Local development

Requires Node 24 or newer (TypeScript runs directly via built-in type stripping, and SQLite uses built-in `node:sqlite`).

```bash
npm install
```

Run against a live B3IQ API endpoint:

```bash
B3IQ_API_URL=https://api.b3iq.org B3IQ_API_KEY=<your-project-key> npm start
```

Run an offline UI preview without a B3IQ node using the explicit demo simulator:

```bash
DEMO_MODE=1 npm start
```

Open `http://127.0.0.1:8000`. Press `Cmd+Enter` (or `Ctrl+Enter`) to launch a race, click `Server-Timing` on the fork KPI tile to inspect Firecracker clone phases, or switch between side-by-side and unified diff views for any lane.

## Testing and evals

Run the unit and integration test suite (spawns an in-process mock B3IQ server and verifies real Python/Node preset failures and fixes, 5x fork timing, retry-on-failure, fallback behavior, SSE streaming, SQLite persistence, and guaranteed sandbox teardown on both success and failure):

```bash
npm test
```

`b3iq.yaml` also declares the `arena-smoke` eval suite using [evals/cases.jsonl](evals/cases.jsonl) against `POST /api/eval`.

## API reference

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/healthz` | Readiness probe (`ok`, `db`, `model`, `active_vms`, `demo_mode`) |
| `GET` | `/api/presets` | Built-in Python and JavaScript benchmark challenges |
| `GET` | `/api/strategies` | The 5 parallel solver strategies and temperatures |
| `POST` | `/api/races` | Create and start a race (`{ title, language, source_code, test_code, fork_count }`) |
| `GET` | `/api/races` | Recent persisted races and aggregated strategy win-rate stats |
| `GET` | `/api/races/:id` | Full race telemetry, lane logs, candidate code, and unified diffs |
| `GET` | `/api/races/:id/stream` | SSE stream (`snapshot`, `race.base_ready`, `race.forked`, `lane.status`, `lane.log`, `lane.retry`, `lane.completed`, `race.finished`) |
| `DELETE` | `/api/races/:id` | Remove a finished race from SQLite (`409` while running) |
| `POST` | `/api/eval` | Deterministic smoke checks and optional `live_race` eval target |

## License

Apache-2.0. See [LICENSE](LICENSE).
