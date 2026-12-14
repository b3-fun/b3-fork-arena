import { DEFAULT_MODEL, nodeModel, sanitizeApiKey } from "./config.ts";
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
  retryAfterMs?: number | null;
}

export class B3IQError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly limit: B3IQLimitInfo | null;
  readonly retryAfterMs: number | null;

  constructor(status: number, code: string, detail: string, options: B3IQErrorOptions = {}) {
    super(`${code} (HTTP ${status}): ${detail}`);
    this.name = "B3IQError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.limit = options.limit ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

export interface SandboxInfo {
  id: string;
  status: string;
  forkable?: boolean;
  metadata?: Record<string, string> | null;
  timing?: Record<string, number>;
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

export interface B3IQClient {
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

/**
 * Parses an HTTP Server-Timing header (e.g. `pause;dur=0.27, snapshot;dur=14.1, total;dur=38.0`)
 * into ordered numeric phase metrics.
 */
export function parseServerTiming(header: string | null): ServerTimingPhase[] {
  if (!header) return [];
  const phases: ServerTimingPhase[] = [];
  for (const rawPart of header.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const segments = part.split(";").map((s) => s.trim());
    const name = segments[0];
    if (!name) continue;
    let dur: number | null = null;
    for (const seg of segments.slice(1)) {
      const match = /^dur\s*=\s*([0-9]+(?:\.[0-9]+)?)$/i.exec(seg);
      if (match) {
        dur = Number.parseFloat(match[1]);
        break;
      }
    }
    if (dur !== null && Number.isFinite(dur)) {
      phases.push({ name, dur_ms: roundMs(dur) });
    }
  }
  return phases;
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseRetryAfterMs(header: string | null, nowMs = Date.now()): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const secs = Number.parseFloat(trimmed);
    return Number.isFinite(secs) ? Math.max(0, Math.round(secs * 1000)) : null;
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - nowMs);
  }
  return null;
}

export function computeRetryDelayMs(
  attempt: number,
  retryAfterMs: number | null,
  baseDelayMs = 400,
  maxDelayMs = 5_000,
): number {
  if (retryAfterMs !== null && Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
    return Math.min(maxDelayMs, retryAfterMs);
  }
  const exp = baseDelayMs * 2 ** Math.max(0, attempt);
  return Math.min(maxDelayMs, exp);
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

function extractOrgSandboxLimit(err: B3IQError): number | null {
  if (err.limit) {
    const isSandboxLimit =
      err.code.includes("concurrency") ||
      /sandbox|concurrency|vm/i.test(err.limit.id) ||
      /sandbox|vm/i.test(err.limit.unit);
    if (isSandboxLimit) return Math.trunc(err.limit.limit);
  }
  const m = err.detail.match(/limit of (\d+)/i) ?? err.detail.match(/\d+\s*\/\s*(\d+)\s*sandbox/i);
  if (m) {
    const parsed = Number.parseInt(m[1], 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 503;
}

async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    signal?.throwIfAborted();
    return;
  }
  signal?.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error("Aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface HttpB3IQClientOptions {
  maxRetries?: number;
  retryBaseDelayMs?: number;
  maxRetryDelayMs?: number;
}

export class HttpB3IQClient implements B3IQClient {
  readonly baseUrl: string;
  readonly apiKey: string | null;
  readonly inferTimeoutMs: number;
  readonly maxRetries: number;
  readonly retryBaseDelayMs: number;
  readonly maxRetryDelayMs: number;

  constructor(
    config: Pick<AppConfig, "b3iqApiUrl" | "b3iqApiKey" | "inferTimeoutMs">,
    options: HttpB3IQClientOptions = {},
  ) {
    this.baseUrl = config.b3iqApiUrl.replace(/\/+$/, "");
    this.apiKey = sanitizeApiKey(config.b3iqApiKey);
    this.inferTimeoutMs = config.inferTimeoutMs;
    this.maxRetries = Math.max(0, Math.trunc(options.maxRetries ?? 3));
    this.retryBaseDelayMs = Math.max(0, options.retryBaseDelayMs ?? 400);
    this.maxRetryDelayMs = Math.max(0, options.maxRetryDelayMs ?? 5_000);
  }

  #headers(extra: Record<string, string> = {}, includeInSandboxBearer = false): Record<string, string> {
    const headers: Record<string, string> = { ...extra };
    if (this.apiKey) {
      headers.authorization = `Bearer ${this.apiKey}`;
    } else if (includeInSandboxBearer) {
      headers.authorization = "Bearer in-sandbox";
    }
    return headers;
  }

  #combineSignals(timeoutMs: number, signal?: AbortSignal): AbortSignal {
    const timeout = AbortSignal.timeout(timeoutMs);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
  }

  async #parseError(res: Response, requireCode = false): Promise<B3IQError> {
    const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
    const text = await res.text().catch(() => "");
    let code = `http_${res.status}`;
    let detail = res.statusText || "request failed";
    let limit: B3IQLimitInfo | null = null;
    try {
      const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      const errObj =
        parsed.error && typeof parsed.error === "object"
          ? (parsed.error as Record<string, unknown>)
          : parsed;
      if (typeof errObj.code === "string" && errObj.code) code = errObj.code;
      else if (typeof parsed.code === "string" && parsed.code) code = parsed.code;
      else if (!requireCode && typeof errObj.type === "string" && errObj.type) code = errObj.type;
      if (typeof errObj.detail === "string" && errObj.detail) detail = errObj.detail;
      else if (typeof errObj.message === "string" && errObj.message) detail = errObj.message;

      const rawLimit =
        errObj.limit && typeof errObj.limit === "object"
          ? (errObj.limit as Record<string, unknown>)
          : parsed.limit && typeof parsed.limit === "object"
            ? (parsed.limit as Record<string, unknown>)
            : null;
      if (
        rawLimit &&
        typeof rawLimit.limit === "number" &&
        Number.isFinite(rawLimit.limit) &&
        typeof rawLimit.current === "number" &&
        Number.isFinite(rawLimit.current)
      ) {
        limit = {
          id: typeof rawLimit.id === "string" ? rawLimit.id : "",
          limit: rawLimit.limit,
          unit: typeof rawLimit.unit === "string" ? rawLimit.unit : "",
          current: rawLimit.current,
        };
      }
    } catch {
      if (text.trim()) detail = text.trim().slice(0, 300);
    }
    return new B3IQError(res.status, code, detail, { limit, retryAfterMs });
  }

  async #fetchWithRetry(
    makeRequest: () => Promise<Response>,
    options: {
      signal?: AbortSignal;
      allow404?: boolean;
      shouldRetryError?: (err: B3IQError) => boolean;
    } = {},
  ): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const res = await makeRequest();
      if (res.ok || (options.allow404 && res.status === 404)) {
        return res;
      }

      const err = await this.#parseError(res);
      const canRetry =
        attempt < this.maxRetries &&
        isRetryableStatus(err.status) &&
        (!options.shouldRetryError || options.shouldRetryError(err));

      if (!canRetry) {
        throw err;
      }

      const delayMs = computeRetryDelayMs(
        attempt,
        err.retryAfterMs,
        this.retryBaseDelayMs,
        this.maxRetryDelayMs,
      );
      await sleepAbortable(delayMs, options.signal);
    }
  }

  async createSandbox(
    params: CreateSandboxParams,
    signal?: AbortSignal,
  ): Promise<{ sandbox: SandboxInfo; duration_ms: number }> {
    const started = performance.now();
    const body = JSON.stringify({
      template: params.template,
      vcpu: params.vcpu,
      memory_mib: params.memory_mib,
      timeout_s: params.timeout_s,
      on_idle: "stop",
      egress: params.egress,
      ...(params.forkable !== undefined ? { forkable: params.forkable } : {}),
      ...(params.metadata ? { metadata: params.metadata } : {}),
    });

    const res = await this.#fetchWithRetry(
      () =>
        fetch(`${this.baseUrl}/v1/sandboxes`, {
          method: "POST",
          headers: this.#headers({ "content-type": "application/json" }),
          body,
          signal: this.#combineSignals(60_000, signal),
        }),
      { signal },
    );

    const sandbox = (await res.json()) as SandboxInfo;
    const duration_ms = roundMs(performance.now() - started);
    return { sandbox, duration_ms };
  }

  async writeFile(sandboxId: string, filePath: string, content: string, signal?: AbortSignal): Promise<void> {
    const qs = new URLSearchParams({ path: filePath, mkdir: "1" });
    const res = await this.#fetchWithRetry(
      () =>
        fetch(`${this.baseUrl}/v1/sandboxes/${encodeURIComponent(sandboxId)}/files?${qs}`, {
          method: "PUT",
          headers: this.#headers({ "content-type": "application/octet-stream" }),
          body: content,
          signal: this.#combineSignals(30_000, signal),
        }),
      { signal },
    );
    await res.text().catch(() => "");
  }

  async forkSandbox(
    sandboxId: string,
    count: number,
    metadata?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<ForkSandboxResult> {
    const started = performance.now();
    const bodyText = JSON.stringify({
      count,
      ...(metadata ? { metadata } : {}),
    });

    const res = await this.#fetchWithRetry(
      () =>
        fetch(`${this.baseUrl}/v1/sandboxes/${encodeURIComponent(sandboxId)}/fork`, {
          method: "POST",
          headers: this.#headers({ "content-type": "application/json" }),
          body: bodyText,
          signal: this.#combineSignals(30_000, signal),
        }),
      {
        signal,
        shouldRetryError: (err) => {
          if (err.status !== 429) return true;
          // If batch fork asks for more sandboxes than the org's total limit (including base VM),
          // fail fast so the arena switches directly to rolling waves or sequential reuse.
          if (count > 1) {
            const cap = extractOrgSandboxLimit(err);
            if (cap !== null && cap < count + 1) {
              return false;
            }
          }
          return true;
        },
      },
    );

    const serverTiming = parseServerTiming(res.headers.get("server-timing"));
    const body = (await res.json()) as
      | { data?: SandboxInfo[]; sandboxes?: SandboxInfo[] }
      | SandboxInfo[];
    const duration_ms = roundMs(performance.now() - started);

    const sandboxes = Array.isArray(body)
      ? body
      : Array.isArray(body.data)
        ? body.data
        : Array.isArray(body.sandboxes)
          ? body.sandboxes
          : [];

    if (sandboxes.length !== count) {
      throw new B3IQError(
        502,
        "invalid_fork_response",
        `Expected ${count} forked sandboxes, received ${sandboxes.length}`,
      );
    }

    return {
      sandboxes,
      server_timing: serverTiming,
      duration_ms,
    };
  }

  async execCommand(sandboxId: string, cmd: string[], options: ExecCommandOptions): Promise<ExecCommandResult> {
    const started = performance.now();
    const body = JSON.stringify({
      cmd,
      cwd: options.cwd,
      timeout_ms: options.timeoutMs,
    });
    const res = await this.#fetchWithRetry(
      () =>
        fetch(`${this.baseUrl}/v1/sandboxes/${encodeURIComponent(sandboxId)}/exec?stream=true`, {
          method: "POST",
          headers: this.#headers({
            "content-type": "application/json",
            accept: "text/event-stream, application/json",
          }),
          body,
          signal: this.#combineSignals(options.timeoutMs + 10_000, options.signal),
        }),
      { signal: options.signal },
    );

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("text/event-stream") && res.body) {
      return await this.#consumeExecStream(res.body, started, options);
    }

    const payload = (await res.json()) as Partial<ExecCommandResult>;
    const stdout = payload.stdout ?? "";
    const stderr = payload.stderr ?? "";
    if (stdout) options.onStdout?.(stdout);
    if (stderr) options.onStderr?.(stderr);
    return {
      exit_code: payload.exit_code ?? null,
      signal: payload.signal ?? null,
      timed_out: Boolean(payload.timed_out),
      stdout,
      stderr,
      duration_ms:
        typeof payload.duration_ms === "number"
          ? roundMs(payload.duration_ms)
          : roundMs(performance.now() - started),
    };
  }

  async #consumeExecStream(
    body: ReadableStream<Uint8Array>,
    started: number,
    options: ExecCommandOptions,
  ): Promise<ExecCommandResult> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let buffer = "";
    let stdout = "";
    let stderr = "";
    let exitCode: number | null = null;
    let exitSignal: string | null = null;
    let timedOut = false;
    let durationMs: number | null = null;

    const handleBlock = (rawBlock: string): void => {
      const lines = rawBlock.split(/\r?\n/);
      let eventType = "";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (dataLines.length === 0) return;
      const rawJson = dataLines.join("\n");
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        return;
      }
      const kind = typeof parsed.type === "string" ? parsed.type : eventType;
      if (kind === "exec.stdout") {
        const chunk = typeof parsed.data === "string" ? parsed.data : "";
        if (chunk) {
          stdout += chunk;
          options.onStdout?.(chunk);
        }
      } else if (kind === "exec.stderr") {
        const chunk = typeof parsed.data === "string" ? parsed.data : "";
        if (chunk) {
          stderr += chunk;
          options.onStderr?.(chunk);
        }
      } else if (kind === "exec.exit") {
        if (typeof parsed.exit_code === "number" || parsed.exit_code === null) {
          exitCode = parsed.exit_code as number | null;
        }
        if (typeof parsed.signal === "string" || parsed.signal === null) {
          exitSignal = parsed.signal as string | null;
        }
        timedOut = Boolean(parsed.timed_out);
        if (typeof parsed.duration_ms === "number") {
          durationMs = roundMs(parsed.duration_ms);
        }
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 262144) {
          await reader.cancel().catch(() => {});
          throw new Error("Test output exceeded 256 KiB");
        }
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleBlock(block);
          boundary = buffer.indexOf("\n\n");
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleBlock(buffer);
    } finally {
      reader.releaseLock();
    }

    return {
      exit_code: exitCode,
      signal: exitSignal,
      timed_out: timedOut,
      stdout,
      stderr,
      duration_ms: durationMs ?? roundMs(performance.now() - started),
    };
  }

  async deleteSandbox(sandboxId: string): Promise<void> {
    const res = await this.#fetchWithRetry(
      () =>
        fetch(`${this.baseUrl}/v1/sandboxes/${encodeURIComponent(sandboxId)}`, {
          method: "DELETE",
          headers: this.#headers(),
          signal: AbortSignal.timeout(15_000),
        }),
      { allow404: true },
    );
    await res.text().catch(() => "");
  }

  async chatCompletion(params: ChatCompletionParams): Promise<ChatCompletionResult> {
    const started = performance.now();
    const signal = this.#combineSignals(this.inferTimeoutMs, params.signal);
    let requested = params.model;
    const send = () => fetch(`${this.baseUrl}/v1/infer/chat/completions`, {
      method: "POST",
      headers: this.#headers({ "content-type": "application/json" }, true),
      body: JSON.stringify({
        model: requested,
        messages: params.messages,
        temperature: params.temperature,
        max_tokens: params.max_tokens ?? 2048,
      }),
      signal,
    });

    let res = await this.#fetchWithRetry(send, { signal, allow404: requested === DEFAULT_MODEL });
    if (res.status === 404) {
      // Retry only a rejected default alias. Never replay an accepted generation.
      const error = await this.#parseError(res, true);
      if (error.code !== "model_not_available") throw error;
      signal.throwIfAborted();
      requested = nodeModel(requested);
      res = await send();
      if (!res.ok) throw await this.#parseError(res);
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const duration_ms = roundMs(performance.now() - started);

    const rawContent = data.choices?.[0]?.message?.content;
    let content = "";
    if (typeof rawContent === "string") {
      content = rawContent;
    } else if (Array.isArray(rawContent)) {
      content = rawContent
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("");
    }

    if (!content.trim()) {
      throw new B3IQError(502, "empty_completion", "Inference endpoint returned an empty message content");
    }

    return {
      content,
      duration_ms,
      prompt_tokens: typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null,
      completion_tokens: typeof data.usage?.completion_tokens === "number" ? data.usage.completion_tokens : null,
      model: res.headers.get("x-b3os-model") || data.model || requested,
    };
  }
}
