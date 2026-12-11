import type { SolverStrategy, SupportedLanguage } from "./types.ts";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export const SOLVER_STRATEGIES: readonly SolverStrategy[] = [
  {
    id: "direct-minimal",
    lane_index: 0,
    label: "Direct Minimal Fix",
    short_label: "Minimal",
    temperature: 0.15,
    summary: "Pinpoint the exact defect and patch the smallest surface area without altering public signatures.",
    system_prompt: [
      "You are Strategy 1: Direct Minimal Fix.",
      "Find the exact root causes of the failing tests and apply the cleanest, smallest surgical patch.",
      "Preserve existing exports, class/function names, and overall structure wherever possible.",
      "Return ONLY the complete corrected source file inside a single fenced code block with no commentary.",
    ].join("\n"),
  },
  {
    id: "tdd-decomposition",
    lane_index: 1,
    label: "Test-Driven Decomposition",
    short_label: "TDD",
    temperature: 0.25,
    summary: "Map every failing test assertion to an explicit invariant and decompose cleanly into small pure helpers.",
    system_prompt: [
      "You are Strategy 2: Test-Driven Decomposition.",
      "Read every test assertion carefully, extract each required invariant, and break complex logic into small, verifiable helper functions.",
      "Keep all required public symbols and return shapes exact.",
      "Return ONLY the complete corrected source file inside a single fenced code block with no commentary.",
    ].join("\n"),
  },
  {
    id: "edge-case-first",
    lane_index: 2,
    label: "Edge-Case First",
    short_label: "Edge-First",
    temperature: 0.32,
    summary: "Audit boundary conditions first: nulls, empty collections, clock skew, rollover, races, and cycles.",
    system_prompt: [
      "You are Strategy 3: Edge-Case First.",
      "Prioritize every corner case before writing the happy path: concurrency locks, null/three-valued logic, empty inputs, cycles, boundary rollovers, and invalid arguments.",
      "Return ONLY the complete corrected source file inside a single fenced code block with no commentary.",
    ].join("\n"),
  },
  {
    id: "algorithmic-rewrite",
    lane_index: 3,
    label: "Algorithmic Rewrite",
    short_label: "Algorithmic",
    temperature: 0.38,
    summary: "Replace naive loops with asymptotically optimal data structures and algorithms for fastest test execution.",
    system_prompt: [
      "You are Strategy 4: Algorithmic Rewrite.",
      "Eliminate exponential or quadratic bottlenecks using optimal data structures (binary search, DP tables, topological queues, O(1) synchronization) so tests pass with minimal execution latency.",
      "Keep all exported function/class signatures compatible with the test suite.",
      "Return ONLY the complete corrected source file inside a single fenced code block with no commentary.",
    ].join("\n"),
  },
  {
    id: "defensive-refactor",
    lane_index: 4,
    label: "Defensive Refactor",
    short_label: "Defensive",
    temperature: 0.28,
    summary: "Enforce strict preconditions, immutability, deterministic error types, and clean state transitions.",
    system_prompt: [
      "You are Strategy 5: Defensive Refactor.",
      "Rewrite the implementation with strict input validation, zero mutation of caller inputs, deterministic state transitions, and explicit typed error handling.",
      "Return ONLY the complete corrected source file inside a single fenced code block with no commentary.",
    ].join("\n"),
  },
];

export function selectStrategies(forkCount: number): SolverStrategy[] {
  const clamped = Math.max(2, Math.min(SOLVER_STRATEGIES.length, Math.trunc(forkCount)));
  return SOLVER_STRATEGIES.slice(0, clamped);
}

export function buildInitialMessages(params: {
  strategy: SolverStrategy;
  language: SupportedLanguage;
  title: string;
  sourceFilename: string;
  testFilename: string;
  sourceCode: string;
  testCode: string;
}): ChatMessage[] {
  const langFence = params.language === "python" ? "python" : "javascript";
  const runtimeHint =
    params.language === "python"
      ? "Runtime: Python 3.12 standard library only (no network, no third-party pip packages)."
      : "Runtime: Node.js 24 ESM (.mjs) standard library only (no network, no npm packages).";

  return [
    {
      role: "system",
      content: `${params.strategy.system_prompt}\n${runtimeHint}`,
    },
    {
      role: "user",
      content: [
        `Challenge: ${params.title}`,
        "",
        `Current buggy \`${params.sourceFilename}\`:`,
        `\`\`\`${langFence}`,
        params.sourceCode.trimEnd(),
        "```",
        "",
        `Test suite \`${params.testFilename}\` (must pass completely with exit code 0):`,
        `\`\`\`${langFence}`,
        params.testCode.trimEnd(),
        "```",
        "",
        `Output the full fixed \`${params.sourceFilename}\` inside a single \`\`\`${langFence} block.`,
      ].join("\n"),
    },
  ];
}

export function buildRetryMessages(params: {
  initialMessages: ChatMessage[];
  previousCode: string;
  language: SupportedLanguage;
  sourceFilename: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
}): ChatMessage[] {
  const langFence = params.language === "python" ? "python" : "javascript";
  const combinedOutput = [
    params.stdout.trim() ? `STDOUT:\n${params.stdout.trim()}` : "",
    params.stderr.trim() ? `STDERR:\n${params.stderr.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 6000);

  return [
    ...params.initialMessages,
    {
      role: "assistant",
      content: `\`\`\`${langFence}\n${params.previousCode.trimEnd()}\n\`\`\``,
    },
    {
      role: "user",
      content: [
        `Your first patch failed the test suite (exit code ${params.exitCode ?? "unknown"}).`,
        "",
        combinedOutput || "(no output captured)",
        "",
        `Fix every remaining failure and return ONLY the complete corrected \`${params.sourceFilename}\` inside a single \`\`\`${langFence} block.`,
      ].join("\n"),
    },
  ];
}

/**
 * Extracts raw source code from a model completion, tolerating fenced markdown blocks
 * with optional prose around them as well as raw unfenced source code.
 */
export function extractCodeFromCompletion(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Model returned an empty completion");
  }

  // Prefer fenced code blocks; pick the largest block in case the model emitted a short snippet first.
  const fenceRegex = /```(?:[a-zA-Z0-9_+-]*)?\r?\n([\s\S]*?)```/g;
  let bestBlock = "";
  let match: RegExpExecArray | null = fenceRegex.exec(trimmed);
  while (match !== null) {
    const candidate = match[1].trimEnd();
    if (candidate.length > bestBlock.length) {
      bestBlock = candidate;
    }
    match = fenceRegex.exec(trimmed);
  }

  if (bestBlock.trim().length > 0) {
    return `${bestBlock.trimEnd()}\n`;
  }

  // Unfenced code fallback: strip accidental leading/trailing backticks if partial fence occurred.
  const cleaned = trimmed.replace(/^```[a-zA-Z0-9_+-]*\r?\n?/, "").replace(/\r?\n?```$/, "").trimEnd();
  if (!cleaned) {
    throw new Error("Model completion contained no usable source code");
  }
  return `${cleaned}\n`;
}
