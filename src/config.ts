import path from "node:path";

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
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

  const model = env.B3IQ_MODEL?.trim() || env.B3OS_MODEL?.trim() || DEFAULT_MODEL;
  const demoFlag = argv.includes("--demo") || env.DEMO_MODE === "1" || env.DEMO_MODE === "true";

  return {
    port,
    host,
    dataDir,
    dbPath,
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
