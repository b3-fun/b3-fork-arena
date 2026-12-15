import {
  type AgentsAPI,
  B3IQ,
  B3IQError as SdkError,
  type ClientOptions,
  parseServerTiming as parseTimingHeader,
  type ServerTiming,
} from "@b3iq/sdk";
import { DEFAULT_MODEL, nodeModel } from "./config.ts";
import type { AppConfig } from "./config.ts";
import type { ChatMessage } from "./strategies.ts";
import type { ServerTimingPhase } from "./types.ts";

export interface B3IQLimitInfo {
  id: string;
  limit: number;
  unit: string;
  current: number;
}

export interface B3IQErrorOptions {
  limit?: B3IQLimitInfo | null;
}

/** A call the API refused, with the limit a 429 names. The arena reads it to pick a fork mode. */
export class B3IQError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly limit: B3IQLimitInfo | null;

  constructor(status: number, code: string, detail: string, options: B3IQErrorOptions = {}) {
    super(`${code} (HTTP ${status}): ${detail}`);
    this.name = "B3IQError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.limit = options.limit ?? null;
  }
}

export interface SandboxInfo {
  id: string;
  status: string;
  forkable?: boolean;
  metadata?: Record<string, string> | null;
}

export interface CreateSandboxParams {
  template: string;
  vcpu: number;
  memory_mib: number;
  timeout_s: number;
  forkable?: boolean;
  egress: { mode: "deny" | "public" | "allowlist"; allow?: string[] };
  metadata?: Record<string, string>;
}

export interface ForkSandboxResult {
  sandboxes: SandboxInfo[];
  server_timing: ServerTimingPhase[];
  duration_ms: number;
}

export interface ExecCommandOptions {
  cwd: string;
  timeoutMs: number;
  signal?: AbortSignal;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
}

export interface ExecCommandResult {
  exit_code: number | null;
  signal: string | null;
  timed_out: boolean;
  stdout: string;
  stderr: string;
  duration_ms: number;
}

export interface ChatCompletionParams {
  model: string;
  messages: ChatMessage[];
  temperature: number;
  max_tokens?: number;
  signal?: AbortSignal;
}

export interface ChatCompletionResult {
  content: string;
  duration_ms: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  model: string;
}

/** What the arena needs from B3IQ. `DemoB3IQClient` implements it offline; `HttpB3IQClient` with `@b3iq/sdk`. */
export interface B3IQClient {
  /** The SDK's agents namespace, which the managed harness lanes call. The offline demo has none. */
  readonly agents?: AgentsAPI;
  createSandbox(params: CreateSandboxParams, signal?: AbortSignal): Promise<{ sandbox: SandboxInfo; duration_ms: number }>;
  writeFile(sandboxId: string, filePath: string, content: string, signal?: AbortSignal): Promise<void>;
  forkSandbox(
    sandboxId: string,
    count: number,
    metadata?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<ForkSandboxResult>;
  execCommand(sandboxId: string, cmd: string[], options: ExecCommandOptions): Promise<ExecCommandResult>;
  deleteSandbox(sandboxId: string): Promise<void>;
  chatCompletion(params: ChatCompletionParams): Promise<ChatCompletionResult>;
}

/** Server-Timing phases in header order, `total` included, as the fork telemetry shows them. */
export function parseServerTiming(header: string | null): ServerTimingPhase[] {
  return timingPhases(parseTimingHeader(header));
}

function timingPhases(timing: ServerTiming): ServerTimingPhase[] {
  return timing.entries
    .filter((entry) => entry.name === "total" || entry.name in timing.phases)
    .map((entry) => ({ name: entry.name, dur_ms: roundMs(entry.dur) }));
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Extracts remaining free sandbox slots from a 429 concurrency-limit error.
 * Prefers the structured `limit: { id, limit, unit, current }` payload and falls back to regex parsing.
 * Returns `0` when the org is already at or above its sandbox cap, or `null` for non-concurrency errors.
 */
export function parseConcurrencySlots(err: unknown): number | null {
  if (!(err instanceof B3IQError) || err.status !== 429) return null;
  if (err.limit) {
    const isSandboxLimit =
      err.code.includes("concurrency") ||
      /sandbox|concurrency|vm/i.test(err.limit.id) ||
      /sandbox|vm/i.test(err.limit.unit);
    if (isSandboxLimit) {
      return Math.max(0, Math.trunc(err.limit.limit - err.limit.current));
    }
  }
  if (
    !err.code.includes("concurrency") &&
    !/limit of \d+/i.test(err.detail) &&
    !/\d+\s*\/\s*\d+\s*sandbox/i.test(err.detail)
  ) {
    return null;
  }
  const m = err.detail.match(/already has (\d+) sandboxes.*?limit of (\d+)/i);
  if (m) {
    const current = Number.parseInt(m[1], 10);
    const limit = Number.parseInt(m[2], 10);
    return Math.max(0, limit - current);
  }
  const m2 = err.detail.match(/(\d+)\s*\/\s*(\d+)\s*sandbox/i);
  if (m2) {
    const current = Number.parseInt(m2[1], 10);
    const limit = Number.parseInt(m2[2], 10);
    return Math.max(0, limit - current);
  }
  return 1;
}

/** One deadline for a whole call, retries included, joined with the caller's signal. */
function deadline(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** The limit a 429 names, when its numbers can be read. */
function limitInfo(limit: Record<string, unknown> | undefined): B3IQLimitInfo | null {
  if (!limit || !Number.isFinite(limit.limit) || !Number.isFinite(limit.current)) return null;
  return {
    id: typeof limit.id === "string" ? limit.id : "",
    limit: limit.limit as number,
    unit: typeof limit.unit === "string" ? limit.unit : "",
    current: limit.current as number,
  };
}

/**
 * What a failed SDK call throws here: the signal's own reason when the call was aborted, the app's `B3IQError`
 * when the API refused the call, and the SDK's error as it is when no refusal came (no answer, or one it could not read).
 */
function failure(err: unknown, signal?: AbortSignal): unknown {
  if (signal?.aborted) return signal.reason;
  if (!(err instanceof SdkError) || !err.status || err.status < 400) return err;
  return new B3IQError(err.status, err.code, err.detail, { limit: limitInfo(err.limit) });
}

async function call<T>(request: PromiseLike<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await request;
  } catch (err) {
    throw failure(err, signal);
  }
}

/** How often the SDK sends a call again after the API was busy, and the longest it waits before one retry. */
const MAX_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 5_000;

/** A model call ends at the app's own deadline (`INFER_TIMEOUT_MS`), so one attempt may take as long as the route allows. */
const CHAT_ATTEMPT_TIMEOUT_MS = 600_000;

const MAX_TEST_OUTPUT_BYTES = 262_144;

export class HttpB3IQClient implements B3IQClient {
  readonly #b3iq: B3IQ;
  readonly #inferTimeoutMs: number;

  /**
   * With no options the SDK finds its own way: the node's in-sandbox API when this runs as a deployed service
   * (no key; the service's `uses:` grant decides what it may call), else https://api.b3iq.org with `B3IQ_API_KEY`.
   */
  constructor(config: Pick<AppConfig, "inferTimeoutMs">, options: ClientOptions = {}) {
    this.#b3iq = new B3IQ({ maxRetries: MAX_RETRIES, maxRetryDelayMs: MAX_RETRY_DELAY_MS, ...options });
    this.#inferTimeoutMs = config.inferTimeoutMs;
  }

  get agents(): AgentsAPI {
    return this.#b3iq.agents;
  }

  async createSandbox(
    params: CreateSandboxParams,
    signal?: AbortSignal,
  ): Promise<{ sandbox: SandboxInfo; duration_ms: number }> {
    const started = performance.now();
    const sandbox = await call(
      this.#b3iq.sandboxes.createSandbox({ ...params, on_idle: "stop" }, { signal, timeoutMs: 60_000 }),
      signal,
    );
    return { sandbox, duration_ms: roundMs(performance.now() - started) };
  }

  async writeFile(sandboxId: string, filePath: string, content: string, signal?: AbortSignal): Promise<void> {
    await call(
      this.#b3iq.sandboxes.writeFile(sandboxId, { path: filePath, mkdir: true }, content, {
        signal,
        timeoutMs: 30_000,
      }),
      signal,
    );
  }

  async forkSandbox(
    sandboxId: string,
    count: number,
    metadata?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<ForkSandboxResult> {
    const started = performance.now();
    const { data: forks, response } = await call(
      this.#b3iq.sandboxes
        .forkSandbox(
          sandboxId,
          { count, metadata },
          // A batch the org's sandbox limit cannot hold is refused however often it is asked. It is asked once,
          // so the arena can switch to fork waves or one shared VM at once.
          { signal, timeoutMs: 30_000, ...(count > 1 ? { maxRetries: 0 } : {}) },
        )
        .withResponse(),
      signal,
    );
    if (forks.data.length !== count) {
      throw new B3IQError(
        502,
        "invalid_fork_response",
        `Expected ${count} forked sandboxes, received ${forks.data.length}`,
      );
    }
    return {
      sandboxes: forks.data,
      server_timing: timingPhases(response.timing),
      duration_ms: roundMs(performance.now() - started),
    };
  }

  async execCommand(sandboxId: string, cmd: string[], options: ExecCommandOptions): Promise<ExecCommandResult> {
    const started = performance.now();
    const signal = deadline(options.timeoutMs + 10_000, options.signal);
    const events = this.#b3iq.sandboxes.exec(
      sandboxId,
      { cmd, cwd: options.cwd, timeout_ms: options.timeoutMs },
      { stream: true, signal },
    );
    const result: ExecCommandResult = {
      exit_code: null,
      signal: null,
      timed_out: false,
      stdout: "",
      stderr: "",
      duration_ms: 0,
    };
    let durationMs: number | null = null;
    let bytes = 0;
    const read = async (): Promise<void> => {
      for await (const event of events) {
        if (event.type === "exec.stdout" || event.type === "exec.stderr") {
          const chunk = event.data ?? "";
          if (!chunk) continue;
          bytes += Buffer.byteLength(chunk);
          if (bytes > MAX_TEST_OUTPUT_BYTES) throw new Error("Test output exceeded 256 KiB");
          if (event.type === "exec.stdout") {
            result.stdout += chunk;
            options.onStdout?.(chunk);
          } else {
            result.stderr += chunk;
            options.onStderr?.(chunk);
          }
        } else if (event.type === "exec.exit") {
          result.exit_code = event.exit_code ?? null;
          result.signal = event.signal ?? null;
          result.timed_out = Boolean(event.timed_out);
          if (typeof event.duration_ms === "number") durationMs = roundMs(event.duration_ms);
        }
      }
    };
    await call(read(), signal);
    result.duration_ms = durationMs ?? roundMs(performance.now() - started);
    return result;
  }

  async deleteSandbox(sandboxId: string): Promise<void> {
    try {
      await call(this.#b3iq.sandboxes.deleteSandbox(sandboxId, { timeoutMs: 15_000 }));
    } catch (err) {
      if (!(err instanceof B3IQError && err.status === 404)) throw err;
    }
  }

  async chatCompletion(params: ChatCompletionParams): Promise<ChatCompletionResult> {
    const started = performance.now();
    const signal = deadline(this.#inferTimeoutMs, params.signal);
    const ask = (model: string) =>
      this.#b3iq.infer
        .createChatCompletion(
          {
            model,
            messages: params.messages,
            temperature: params.temperature,
            max_tokens: params.max_tokens ?? 2048,
          },
          { signal, timeoutMs: CHAT_ATTEMPT_TIMEOUT_MS },
        )
        .withResponse();

    let requested = params.model;
    let answer: Awaited<ReturnType<typeof ask>>;
    try {
      answer = await ask(requested);
    } catch (err) {
      // A node that predates the `b3iq/default` name knows the default model only by its old one. Only that
      // refusal is asked again, once: an accepted generation is never sent twice.
      const oldNode = requested === DEFAULT_MODEL && SdkError.is(err, "model_not_available") && err.status === 404;
      if (!oldNode || signal.aborted) throw failure(err, signal);
      requested = nodeModel(requested);
      answer = await call(ask(requested), signal);
    }

    const { data, response } = answer;
    const content = data.choices[0]?.message.content ?? "";
    if (!content.trim()) {
      throw new B3IQError(502, "empty_completion", "Inference endpoint returned an empty message content");
    }

    return {
      content,
      duration_ms: roundMs(performance.now() - started),
      prompt_tokens: data.usage?.prompt_tokens ?? null,
      completion_tokens: data.usage?.completion_tokens ?? null,
      model: response.headers.get("x-b3os-model") || data.model || requested,
    };
  }
}
