import crypto from "node:crypto";
import type {
  B3IQClient,
  ChatCompletionParams,
  ChatCompletionResult,
  CreateSandboxParams,
  ExecCommandOptions,
  ExecCommandResult,
  ForkSandboxResult,
  SandboxInfo,
} from "./b3iq.ts";
import { DEMO_REFERENCE_SOLUTIONS, PRESET_CHALLENGES } from "./presets.ts";

interface VirtualSandbox {
  id: string;
  files: Map<string, string>;
  forkable: boolean;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Deterministic offline simulator used ONLY when DEMO_MODE=1 or --demo is explicitly enabled.
 * Never used in production when B3IQ_API_URL is active.
 */
export class DemoB3IQClient implements B3IQClient {
  readonly #sandboxes = new Map<string, VirtualSandbox>();
  readonly #laneCounterBySandbox = new Map<string, number>();

  async createSandbox(params: CreateSandboxParams): Promise<{ sandbox: SandboxInfo; duration_ms: number }> {
    const start = performance.now();
    await delay(110 + Math.floor(Math.random() * 45));
    const id = `sbx_demo_${crypto.randomBytes(6).toString("hex")}`;
    this.#sandboxes.set(id, {
      id,
      files: new Map(),
      forkable: Boolean(params.forkable),
    });
    return {
      sandbox: {
        id,
        status: "running",
        forkable: Boolean(params.forkable),
        metadata: params.metadata ?? null,
      },
      duration_ms: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  async writeFile(sandboxId: string, filePath: string, content: string): Promise<void> {
    const sbx = this.#sandboxes.get(sandboxId);
    if (!sbx) throw new Error(`Demo sandbox ${sandboxId} not found`);
    await delay(8);
    sbx.files.set(filePath, content);
  }

  async forkSandbox(
    sandboxId: string,
    count: number,
    metadata?: Record<string, string>,
  ): Promise<ForkSandboxResult> {
    const parent = this.#sandboxes.get(sandboxId);
    if (!parent) throw new Error(`Demo sandbox ${sandboxId} not found`);
    const start = performance.now();
    await delay(34 + Math.floor(Math.random() * 14));
    const sandboxes: SandboxInfo[] = [];
    for (let i = 0; i < count; i += 1) {
      const forkId = `sbx_fork_${i + 1}_${crypto.randomBytes(4).toString("hex")}`;
      this.#sandboxes.set(forkId, {
        id: forkId,
        files: new Map(parent.files),
        forkable: true,
      });
      this.#laneCounterBySandbox.set(forkId, i);
      sandboxes.push({
        id: forkId,
        status: "running",
        forkable: true,
        metadata: metadata ?? null,
      });
    }
    const elapsed = Math.round((performance.now() - start) * 100) / 100;
    return {
      sandboxes,
      duration_ms: elapsed,
      server_timing: [
        { name: "pause", dur_ms: 0.27 },
        { name: "snapshot", dur_ms: Math.round(elapsed * 0.36 * 100) / 100 },
        { name: "resume", dur_ms: 0.13 },
        { name: "restore", dur_ms: Math.round(elapsed * 0.52 * 100) / 100 },
        { name: "bind", dur_ms: Math.round(elapsed * 0.1 * 100) / 100 },
        { name: "total", dur_ms: elapsed },
      ],
    };
  }

  async chatCompletion(params: ChatCompletionParams): Promise<ChatCompletionResult> {
    const start = performance.now();
    const sys = params.messages[0]?.content ?? "";
    const userPrompt = params.messages[1]?.content ?? "";
    const isRetry = params.messages.length > 2;

    // Vary latency per strategy so the Pit Wall race looks genuinely staggered.
    const strategyOffset = sys.includes("Strategy 4")
      ? 220
      : sys.includes("Strategy 1")
        ? 360
        : sys.includes("Strategy 3")
          ? 520
          : sys.includes("Strategy 2")
            ? 680
            : 810;
    await delay(strategyOffset + Math.floor(Math.random() * 180));

    const matchedPreset = PRESET_CHALLENGES.find((p) => userPrompt.includes(p.title));
    const fence = matchedPreset?.language === "javascript" || userPrompt.includes(".mjs") ? "javascript" : "python";
    let code =
      (matchedPreset ? DEMO_REFERENCE_SOLUTIONS[matchedPreset.id] : null) ??
      extractOriginalCode(userPrompt);

    // The sample token bucket deliberately misses one guard on its first
    // attempt. Its two receipts show the exact line that changes on repair.
    if (matchedPreset?.id === "token-bucket-race") {
      if (!isRetry && sys.includes("Strategy 2")) {
        code = code.replace("min(self.capacity, self.tokens + elapsed * self.refill_rate)", "self.tokens + elapsed * self.refill_rate");
      }
    } else if (sys.includes("Strategy 3") && !isRetry) {
      code = `${fence === "python" ? "#" : "//"} DEMO_FAIL_ONCE\n${code}`;
    } else {
      const strategyBanner =
        fence === "python"
          ? `# Strategy: ${sys.split("\n")[0]}\n`
          : `// Strategy: ${sys.split("\n")[0]}\n`;
      code = `${strategyBanner}${code}`;
    }

    return {
      content: `\`\`\`${fence}\n${code.trimEnd()}\n\`\`\``,
      duration_ms: Math.round((performance.now() - start) * 100) / 100,
      prompt_tokens: 420 + Math.floor(Math.random() * 90),
      completion_tokens: 280 + Math.floor(Math.random() * 140),
      model: `${params.model} (demo)`,
    };
  }

  async execCommand(sandboxId: string, cmd: string[], options: ExecCommandOptions): Promise<ExecCommandResult> {
    const sbx = this.#sandboxes.get(sandboxId);
    if (!sbx) throw new Error(`Demo sandbox ${sandboxId} not found`);
    const start = performance.now();
    const laneIdx = this.#laneCounterBySandbox.get(sandboxId) ?? 0;

    const solutionEntry = [...sbx.files.entries()].find(([p]) => p.includes("solution."));
    const code = solutionEntry?.[1] ?? "";
    const tokenSuite = PRESET_CHALLENGES.find(p => p.id === "token-bucket-race")!;
    const token = [...sbx.files.values()].includes(tokenSuite.test_code) && code.includes("def _refill_locked");
    const shouldFail = token ? !code.includes("min(self.capacity, self.tokens + elapsed * self.refill_rate)") : code.includes("DEMO_FAIL_ONCE");
    const names = [...tokenSuite.test_code.matchAll(/def (test_\w+)\(/g)].map(m => m[1]);
    const lines = token ? [
      `$ ${cmd.join(" ")}\n`,
      ...names.map(name => `${name} ... ${shouldFail && name === "test_refill_is_clamped_to_capacity" ? "FAIL" : "ok"}\n`),
      ...(shouldFail ? ["AssertionError: 504.0 != 10.0 within 6 places\n"] : []),
      `Ran ${names.length} tests in 0.012s\n`,
      shouldFail ? "FAILED (failures=1)\n" : "OK\n",
    ] : shouldFail
      ? [
          `$ ${cmd.join(" ")}\n`,
          "Running test suite inside isolated Firecracker microVM...\n",
          "test_edge_boundary ... FAIL\n",
          "AssertionError: boundary condition failed on initial patch\n",
        ]
      : [
          `$ ${cmd.join(" ")}\n`,
          "test_core_invariants ... ok\n",
          "test_edge_cases ... ok\n",
          "test_performance_budget ... ok\n",
          `Ran 3 tests in ${(0.012 + laneIdx * 0.004).toFixed(3)}s\n`,
          "OK\n",
        ];

    let stdout = "";
    let stderr = "";
    for (const line of lines) {
      await delay(55 + Math.floor(Math.random() * 45));
      if (shouldFail && line.startsWith("AssertionError")) {
        stderr += line;
        options.onStderr?.(line);
      } else {
        stdout += line;
        options.onStdout?.(line);
      }
    }

    return {
      exit_code: shouldFail ? 1 : 0,
      signal: null,
      timed_out: false,
      stdout,
      stderr,
      duration_ms: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  async deleteSandbox(sandboxId: string): Promise<void> {
    await delay(10);
    this.#sandboxes.delete(sandboxId);
    this.#laneCounterBySandbox.delete(sandboxId);
  }
}

function extractOriginalCode(prompt: string): string {
  const match = /```(?:python|javascript)\n([\s\S]*?)```/.exec(prompt);
  return match ? match[1] : "# Demo patch\n";
}
