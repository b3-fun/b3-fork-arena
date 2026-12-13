# Fork Arena browser benchmark

Cases 1–3 send repair briefs for built-in challenges to OpenCode and Claude Code. Cases 4–20 use two direct-inference strategies on 17 different Python and JavaScript regressions. Each custom case has at least three checks and fails at least one before repair. The runner submits through the UI in a fresh browser context for each case.

Use Node.js 24+, installed Google Chrome and `npm ci --prefix ui` from the repository root. Alternatively set `NODE_PATH` to a directory containing `playwright-core`.

**Live runs cost credits** and create public race history on the default deployment. Use a service you're authorized to test. First try a single case with `--limit 1`.

```sh
node benchmarks/run.mjs --url http://127.0.0.1:8000 --out /tmp/fork-arena --start 1 --limit 20
```

The runner saves a numbered PNG per case and appends receipts to `results.jsonl`. Start numbers are 1-based. Resume with the next case number, or use a new output directory to repeat the run. A failed harness stays failed. The subsequent strategy cases still run. Two consecutive rate limits, an active race conflict or a missing completion receipt pause the runner with exit code 2.

## Reading a receipt

- `fixScore` awards a point for a live race with the requested inputs, one recorded first pass, changed source, zero exit status and a complete passing report for that patch.
- `comparisonScore` awards a point when both requested lanes submit changes and complete the expected suite, including a legitimate failing result. A timeout, missing report or failure before the full suite runs leaves the comparison incomplete. `submitted` counts changed patches that reached a test exit.
- `score` and `pass` require both conditions, confirmed cleanup, the same first pass in the browser and no browser errors. Simulations have null scores. A verified fix can still be useful when the other lane times out.

Check `reportedCount`, `passedCount` and `failedCount` separately. A missing test count is null. The benchmark scores the final attempt. For new retries it also opens both attempts in the browser and checks their source, diff, VM identity and log separation against the receipt. The lane’s `first` field records the first test result and inspector check. These counts apply to the supplied suites only.

Compare like execution modes using `mode` and `fallback`. `elapsedMs` includes polling and cleanup. `winnerMs` measures the first verified pass from the start of the lanes, before that test VM is released.
