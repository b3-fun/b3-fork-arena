# Fork Arena

Race OpenCode and Claude Code on the same bug. Follow their turns, inspect both patches and see which fix passes the tests first.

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
  <a href="https://fork-arena.b3iq.app"><img src="./assets/preview.png" alt="A live SQL repair race with both agents passing and the winning patch open for inspection" width="1040" /></a>
</p>

## Compare fixes

1. Choose **Harnesses** for OpenCode vs Claude Code. Pick a built-in challenge and describe your repair goals. Review which goals matched before starting.
2. For your own Python or JavaScript regression, select **Strategies** and **Edit code**. Compare two, three or five approaches using one model. Each strategy can retry once.
3. Start the race. The timer records the first passing fix before its test VM is released. A partial race means a lane timed out or returned no result. Select a lane to inspect its diff, checks and log. Export the comparison as Markdown or JSON. Review the patch and run your full suite before adopting it.

When a lane retries, open **Log** and switch between **First** and **Retry** to compare its checks, patch, source and VM. The final attempt determines the result. Races saved before attempt history was added retain the latest patch and combined log.

Each managed lane starts with the same built-in challenge and recognized goals. An agent that reports two failed tools or three completed tools gets one in-session reminder to reply in chat. The reminder contains no user text, logs or proposed solution. On drivers that support it, Claude Code also gets `tools: []` to omit its built-in tools. The lane keeps read-only permissions even on older drivers. A failing check can trigger one repair with the current candidate, unchanged suite and bounded excerpts from both test output streams if at least 20 seconds remain in the 130-second lane budget. Each turn has its own conversation. A confirmed coding process exit before the first patch can use the second turn for recovery when at least 20 seconds remain. No third turn is allowed. After a confirmed Claude Code exit, subsequent Claude turns use a single reusable recovery instance for the lifetime of this server process. Both instances use the same agent definition and sleep policy. The original instance is left intact. Cancellations, missing receipts, authorization errors and rate limits never trigger recovery.

The cron agents implement field expansion, validation, weekday mapping, the search horizon and the first eligible minute. The same calendar iterator visits dates in both test VMs. In Mini SQL both harnesses repair the query logic and precedence rules. The same parser is appended to both snippets before tests. Every query gets fresh input and checks that the agent leaves the rows intact.

For Mini SQL and cron, a complete test report can narrow a retry to specific functions. Look for **Targeted retry** in the log to see which functions the agent can change. The server parses the answer as text and replaces only those declarations. If the first report or code structure is ambiguous, the retry uses the full snippet. The test VM always runs the entire suite against the assembled file. Select **First** or **Retry** to inspect the exact patch, VM and logs. Passing lanes and setup failures stop immediately. If setup fails, inspect the lane log and switch to Strategies to run a separate race.

## Run locally

From the repository root with Node.js 24 or newer, run

```bash
npm ci
npm test
HOST=127.0.0.1 DATA_DIR=./data/demo npm run demo
```

Open [localhost:8000](http://127.0.0.1:8000). **Simulate** generates sample patches, timings and test outcomes. Demo mode does not execute the patches.

## Run live

Deploy [b3iq.yaml](./b3iq.yaml) with B3IQ inference, sandbox and agent access. Live harnesses require `agents:read`, `agents:write`, `agents:run` and permission to grant `infer:run` on a tool-capable model. On nodes verified to accept Codex Responses requests including `client_metadata`, set `FORK_ARENA_CODEX=1` to offer the experimental third lane. Other nodes show only the pair and reject three-agent launches before allocating a VM. Each enabled harness uses a reusable managed agent and instance with a 120-second turn limit. Existing agents with mismatched settings are rejected. Test VMs are separate from these instances.

The service seeds a base microVM with the source and tests, then requests copy-on-write forks to test candidate patches. `B3IQ_MODEL` defaults to `b3iq/default` and `SANDBOX_TEMPLATE` to `code-interpreter`.

`/healthz` shows the configured model. Strategies request that name first. If an older node returns HTTP 404 with `model_not_available` for `b3iq/default`, the client tries `b3os/default` once within the same deadline. The lane log shows the model returned by the server. Managed harnesses use the existing node profile for the default so a retry never starts a second agent. Custom model names pass through unchanged.

CLI 0.3.4 checks the model grant against the node’s advertised ID. Keep `b3os/default` in `infer.models` and `uses` when deploying with that version. `B3IQ_MODEL` selects the name the app requests.

Check the execution mode before comparing times. Sandbox availability can cause lanes to run in waves, in separately created VMs or sequentially in a shared VM. Waiting can affect results. History can include simulated runs and multiple execution modes.

Live races consume credits. The default public service shares race history, code, patches and logs in SQLite on `/data`. Restrict access and use non-sensitive inputs.

For a local live run, unset `DEMO_MODE` and set `B3IQ_API_KEY` to a key from [b3iq.org/dashboard/keys](https://b3iq.org/dashboard/keys). Use `HOST=127.0.0.1 DATA_DIR=./data/live npm start` to keep live history separate.

## Bring a test suite

| Language | Source | Test command |
| --- | --- | --- |
| Python | `solution.py` | `python3 -m unittest -v test_solution.py` |
| JavaScript | `solution.mjs` | `node --test test_solution.mjs` |

Fetch the built-in challenges and strategies with `GET /api/presets` and `GET /api/strategies`. Start a run with `POST /api/races` and follow `GET /api/races/:id/stream`. Set `solver` to `harness` with `preset_id`, `fork_count` of 2 (or 3 when Codex is enabled) and an optional `brief`. Omitting `solver` keeps the strategy API.

[Run the 20-case browser benchmark](./benchmarks/README.md) to capture screenshots, test outcomes and timings.

---

[Apache 2.0](./LICENSE) · [B3IQ](https://b3iq.org) · [Browse templates](https://b3iq.org/platform/templates)
