# Fork Arena

**Which fix passes the same tests first?** Race up to five strategies on one bug. See which passed immediately, which needed a retry and which failed. Select a lane to inspect its patch and test output.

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
  <img src="./assets/preview.png" alt="Fork Arena's simulated five-lane example showing a winner, a retry and a failed fix" width="1040" />
</p>

## Compare fixes

1. Pick a challenge such as **Token Bucket** or **Mini SQL**. **Edit code** opens the source and tests together.
2. Choose **2**, **3** or **5 lanes** and start the race. **View shared tests** shows the suite every lane receives. The first passing solution wins. A failing lane can try once more.
3. Select a strategy for its diff, **Checks** for test results or **Log** for the execution record. Export the comparison as Markdown or JSON. Review the patch and run your full suite before adopting it.

The opening animation is a local example. **Replay example** creates no race or history entry. Use **New race** to return to it after viewing a saved run.

## Run locally

From the repository root with Node.js 24 or newer, run

```bash
npm ci
npm test
HOST=127.0.0.1 DATA_DIR=./data/demo npm run demo
```

Open [localhost:8000](http://127.0.0.1:8000). **Simulate** generates sample patches, timings and test outcomes. Demo mode does not execute the patches.

## Run live

Deploy [b3iq.yaml](./b3iq.yaml) with B3IQ inference and sandbox access. The service seeds a base microVM with the source and tests, then requests copy-on-write forks for the competing strategies. `B3IQ_MODEL` defaults to `b3os/default` and `SANDBOX_TEMPLATE` to `code-interpreter`.

Check the execution mode before comparing times. Sandbox availability can cause lanes to run in waves, in separately created VMs or sequentially in a shared VM. Waiting can affect results. History can include simulated runs and multiple execution modes.

Live races consume credits. The default public service shares race history, code, patches and logs in SQLite on `/data`. Restrict access and use non-sensitive inputs.

For a local live run, unset `DEMO_MODE`, configure `B3IQ_API_URL` and supply `B3IQ_API_KEY` as a secret if your gateway requires it. Use `HOST=127.0.0.1 DATA_DIR=./data/live npm start` to keep live history separate.

## Bring a test suite

| Language | Source | Test command |
| --- | --- | --- |
| Python | `solution.py` | `python3 -m unittest -v test_solution.py` |
| JavaScript | `solution.mjs` | `node --test test_solution.mjs` |

Fetch the built-in challenges and strategies with `GET /api/presets` and `GET /api/strategies`. Start a run with `POST /api/races` and follow `GET /api/races/:id/stream`.

---

[Apache 2.0](./LICENSE) · [B3IQ](https://b3iq.org) · [Browse templates](https://b3iq.org/platform/templates)
