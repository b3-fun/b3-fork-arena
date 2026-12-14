import path from "node:path";

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  b3iqApiUrl: string;
  b3iqApiKey: string | null;
  model: string;
  sandboxTemplate: string;
  sandboxVcpu: number;
  sandboxMemoryMib: number;
  sandboxTimeoutS: number;
  execTimeoutMs: number;
  inferTimeoutMs: number;
  demoMode: boolean;
  enableCodex: boolean;
  selfSandboxId: string | null;
}

export function sanitizeApiKey(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const isPlaceholder =
    lower === "in-sandbox" ||
    lower === "changeme" ||
    lower === "change-me" ||
    lower === "change_me" ||
    lower === "replace-me" ||
    lower === "replace_me" ||
    lower === "placeholder" ||
    lower === "dummy" ||
    lower === "none" ||
    lower === "null" ||
    lower === "undefined" ||
    lower.startsWith("replace-with-") ||
    lower.startsWith("replace_with_") ||
    lower.startsWith("your-") ||
    lower.startsWith("your_") ||
    /^<[^>]+>$/.test(trimmed);
  return isPlaceholder ? null : trimmed;
}

export const DEFAULT_MODEL = "b3iq/default";
// Managed agent profiles persist across deployments and use the node's wire ID.
export function nodeModel(model: string): string {
  return model === DEFAULT_MODEL ? "b3os/default" : model;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): AppConfig {
  const port = parsePositiveInt(env.PORT, 8000);
  const host = env.HOST?.trim() || "0.0.0.0";
  const dataDir = path.resolve(env.DATA_DIR?.trim() || "./data");
  const dbPath = path.join(dataDir, "arena.db");

  const rawUrl = env.B3IQ_API_URL?.trim() || env.B3OS_API_URL?.trim() || "http://127.0.0.1:7700";
  const b3iqApiUrl = rawUrl.replace(/\/+$/, "");

  const b3iqApiKey = sanitizeApiKey(env.B3IQ_API_KEY) ?? sanitizeApiKey(env.B3OS_API_KEY);

  const model = env.B3IQ_MODEL?.trim() || env.B3OS_MODEL?.trim() || DEFAULT_MODEL;
  const demoFlag = argv.includes("--demo") || env.DEMO_MODE === "1" || env.DEMO_MODE === "true";

  return {
    port,
    host,
    dataDir,
    dbPath,
    b3iqApiUrl,
    b3iqApiKey,
    model,
    sandboxTemplate: env.SANDBOX_TEMPLATE?.trim() || "code-interpreter",
    sandboxVcpu: parsePositiveInt(env.SANDBOX_VCPU, 1),
    sandboxMemoryMib: parsePositiveInt(env.SANDBOX_MEMORY_MIB, 1024),
    sandboxTimeoutS: parsePositiveInt(env.SANDBOX_TIMEOUT_S, 300),
    execTimeoutMs: parsePositiveInt(env.EXEC_TIMEOUT_MS, 25_000),
    inferTimeoutMs: parsePositiveInt(env.INFER_TIMEOUT_MS, 90_000),
    demoMode: demoFlag,
    enableCodex: env.FORK_ARENA_CODEX === "1",
    selfSandboxId: env.B3IQ_SANDBOX_ID?.trim() || env.B3OS_SANDBOX_ID?.trim() || null,
  };
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
