# Fork Arena browser benchmark

Cases 1–3 send repair briefs for built-in challenges to OpenCode and Claude Code. Cases 4–20 use two direct-inference strategies on 17 different Python and JavaScript regressions. Each custom case has at least three checks and fails at least one before repair. The runner submits through the UI in a fresh browser context for each case.

Use Node.js 24+, installed Google Chrome and `npm ci --prefix ui` from the repository root. Alternatively set `NODE_PATH` to a directory containing `playwright-core`.

**Live runs cost credits** and create public race history on the default deployment. Use a service you're authorized to test. First try a single case with `--limit 1`.

```sh
node benchmarks/run.mjs --url http://127.0.0.1:8000 --out /tmp/fork-arena --start 1 --limit 20
```

The runner saves a numbered PNG per case and appends receipts to `results.jsonl`. Start numbers are 1-based. Resume with the next case number, or use a new output directory to repeat the run. A failed harness stays failed. The subsequent strategy cases still run. Two consecutive rate limits, an active race conflict or a missing completion receipt pause the runner with exit code 2.

A point requires a live race with the requested solver, matching challenge, one winner, changed source, zero exit status, the expected passing test count and the same winner in the browser. For managed races, both expected agents must submit changes that reach the test runner. Inspect `errors`, `feedback`, `lanes` and the screenshot for failures. Simulations are unscored. `mode` and `fallback` distinguish forked VMs, new VMs and sequential reuse. Compare like modes only. `elapsedMs` includes polling and cleanup. `winnerMs` measures the winner's lane from race start. The score covers only the supplied suite.
