# Fork Arena

**Speculative 5x Firecracker code solver on B3IQ.** Boots one warm microVM, forks it via copy-on-write across 5 competing repair strategies, executes the real unit test suite inside isolated `egress: deny` sandboxes, and streams the first verified `exit 0` diff live.

<p>
  <a href="https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-fork-arena">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/deploy-on-b3iq-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/deploy-on-b3iq-light.svg">
      <img alt="Deploy on B3IQ" src="./assets/deploy-on-b3iq-dark.svg" height="38">
    </picture>
  </a>&nbsp;
  <a href="https://fork-arena.b3iq.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/try-live-demo-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/try-live-demo-light.svg">
      <img alt="Try Live Demo" src="./assets/try-live-demo-dark.svg" height="38">
    </picture>
  </a>
</p>

> **Try it live:** [fork-arena.b3iq.app](https://fork-arena.b3iq.app) · **Browse all templates:** [b3iq.org/platform/templates](https://b3iq.org/platform/templates)

<br/>

![Fork Arena live on B3IQ — 7ms warm boot, 156ms COW fork, 5/5 passing lanes](./assets/preview.png)

### Live Walkthrough (Captured with B3IQ Render)

![Fork Arena animated demo — launching a 5-lane Firecracker race on fork-arena.b3iq.app](./assets/demo.gif)

---

### Architecture

![Fork Arena B3IQ Architecture](./assets/architecture.svg)

| B3IQ Primitive | Role in Fork Arena | Keys Needed |
| :--- | :--- | :--- |
| **Warm Firecracker Pool** | Claims 1 `code-interpreter` microVM (`1024 MiB`) in **7–30 ms** and seeds source + tests once | None |
| **COW Sandbox Fork** | `POST /v1/sandboxes/{id}/fork` clones memory + disk across 5 lanes (adapts automatically to org concurrency caps) | None |
| **Platform Inference** | `b3os/default` drives 5 distinct temperatures/prompts in parallel with auto-retry on test failure | None |
| **Egress Deny + Teardown** | Every microVM runs with `egress: deny` and guaranteed `finally` cleanup (`0` orphan VMs) | None |
| **Persistent Volume** | `1 GiB` SQLite volume at `/data/arena.db` stores race telemetry, strategy leaderboards, and diffs | None |

---

## B3IQ vs. DIY Stack

![B3IQ vs. DIY Stack — Fork Arena](./assets/stack-comparison.svg)

| Stack | Vendors | External Keys | Solo (100/mo) | Team (1,000/mo · 4 devs) | Scale (10,000/mo · 5 devs) |
| :--- | :---: | :---: | ---: | ---: | ---: |
| **B3IQ Platform** (`512 MiB` service · `b3iq.yaml`) | **1** | **0** | `$5.93` | **`$9.18`** | **`$41.76`** |
| **Vercel** + Turso + OpenRouter | 3 | 2 | `$0.25` | `$111.50` | `$154.00` |
| **Railway** + E2B + OpenRouter | 3 | 2 | `$5.25` | `$174.72` | `$217.20` |

<sub>Right-sized 512 MiB B3IQ service; Qwen 3.5 9B FP8 token parity across stacks; Dec 2026 list prices. Solo reflects hobby free tiers. Full methodology, raw latency JSON, and reproducible harnesses in [b3-fun/b3-platform-benchmarks](https://github.com/b3-fun/b3-platform-benchmarks).</sub>

---

### Quickstart

```bash
# Deploy directly from GitHub on B3IQ (zero secrets required)
npx b3iq deploy https://github.com/b3-fun/b3-fork-arena

# Or run locally with unit tests
npm install && npm test
DEMO_MODE=1 npm start   # http://localhost:8000
```

<details>
<summary><strong>API, Benchmarks & Evals</strong></summary>

- **5 built-in benchmarks:** Token Bucket Race Condition (`PY`), Cron Expression Next-Tick (`PY`), Weighted Job Scheduler (`PY`), Mini SQL Engine (`JS`), Async DAG Scheduler (`JS`) — or paste any Python/JS code + tests.
- **Endpoints:** `GET /healthz`, `GET /api/presets`, `POST /api/races`, `GET /api/races/:id/stream` (SSE), `POST /api/eval`.
- **CI Evals:** `b3iq.yaml` wires `evals/cases.jsonl` to `POST /api/eval` with automated PR regression checks.

</details>

Apache-2.0 · Built with [B3IQ](https://b3iq.org)
