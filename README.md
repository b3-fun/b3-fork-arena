<p align="center">
  <img src="./assets/hero-banner.png" alt="Fork Arena on B3IQ" width="880" />
</p>

<p align="center">
  <a href="https://b3iq.org/deploy?repo=https://github.com/b3-fun/b3-fork-arena">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/deploy-on-b3iq-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/deploy-on-b3iq-light.svg">
      <img alt="Deploy on B3IQ" src="./assets/deploy-on-b3iq-dark.svg" height="38">
    </picture>
  </a>&nbsp;&nbsp;
  <a href="https://fork-arena.b3iq.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./assets/try-live-demo-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="./assets/try-live-demo-light.svg">
      <img alt="Try Live Demo" src="./assets/try-live-demo-dark.svg" height="38">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://fork-arena.b3iq.app"><b>Live App</b></a> &middot;
  <a href="#live-walkthrough">Demo</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#b3iq-vs-diy-stack">B3IQ vs. DIY</a> &middot;
  <a href="#quickstart">Quickstart</a> &middot;
  <a href="https://b3iq.org/platform/templates">All Templates</a>
</p>

Boots one warm Firecracker microVM in 7–30 ms, forks it via copy-on-write across five competing repair strategies, and runs your real unit test suite inside isolated `egress: deny` sandboxes. The first verified `exit 0` diff streams straight to the browser.

<p align="center">
  <img src="./assets/preview.png" alt="Fork Arena live on B3IQ — 5-lane Firecracker copy-on-write code repair" width="880" />
</p>

## Live Walkthrough

<p align="center">
  <img src="./assets/demo.gif" alt="Fork Arena animated walkthrough on fork-arena.b3iq.app" width="880" />
</p>

<p align="center"><em>Launching a 5-lane Firecracker copy-on-write race and streaming the first passing diff on fork-arena.b3iq.app.</em></p>

## Architecture

<p align="center">
  <img src="./assets/architecture.png" alt="Fork Arena B3IQ architecture" width="880" />
</p>

<p align="center"><em>Seeds the repo once, forks RAM and disk five ways via POST /v1/sandboxes/{id}/fork, and tears down every VM in finally.</em></p>

## B3IQ vs. DIY Stack

<p align="center">
  <img src="./assets/stack-comparison.png" alt="B3IQ vs. DIY Stack — Fork Arena" width="880" />
</p>

<p align="center"><em>Right-sized 512 MiB B3IQ service with Qwen 3.5 9B FP8 token parity (Dec 2026 list prices; solo hobby free tiers differ). Methodology and raw JSON in <a href="https://github.com/b3-fun/b3-platform-benchmarks">b3-fun/b3-platform-benchmarks</a>.</em></p>

<details>
<summary><strong>View full 3-tier cost breakdown (Solo / Team / Scale)</strong></summary>

<br/>

| Stack | Vendors | External Keys | Solo (100/mo) | Team (1,000/mo · 4 devs) | Scale (10,000/mo · 5 devs) |
| :--- | :---: | :---: | ---: | ---: | ---: |
| **B3IQ Platform** (`512 MiB` · `b3iq.yaml`) | **1** | **0** | `$5.93` | **`$9.18`** | `$41.76` |
| **Vercel + Turso + OpenRouter** | 3 | 2 | `$0.25` | `$111.50` | `$154.00` |
| **Railway + E2B + OpenRouter** | 3 | 2 | `$5.25` | `$174.72` | `$217.20` |

</details>

## Quickstart

```bash
# Deploy directly from GitHub on B3IQ (zero secrets required)
npx b3iq deploy https://github.com/b3-fun/b3-fork-arena

# Local tests & offline demo
npm install && npm test
DEMO_MODE=1 npm start   # http://localhost:8000
```

<details>
<summary><strong>Built-in benchmarks, API & CI evals</strong></summary>

<br/>

- **5 built-in suites:** Token Bucket Race Condition (PY), Cron Expression Next-Tick (PY), Weighted Job Scheduler (PY), Mini SQL Engine (JS), Async DAG Scheduler (JS), plus custom Python/JS paste.
- **Endpoints:** `GET /healthz`, `GET /api/presets`, `POST /api/races`, `GET /api/races/:id/stream` (SSE), `POST /api/eval`.
- **Concurrency safety:** Automatically adapts fork fan-out to org concurrency limits and cleans up all child VMs with zero leaks.
- **CI evals:** `b3iq.yaml` wires `evals/cases.jsonl` to `POST /api/eval` for PR regression checks.

</details>

---

Apache-2.0 · Built on [B3IQ](https://b3iq.org) · [Browse all templates](https://b3iq.org/platform/templates)
