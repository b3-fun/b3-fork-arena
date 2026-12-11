import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { ForkArenaEngine } from "./arena.ts";
import { HttpB3IQClient } from "./b3iq.ts";
import { loadConfig } from "./config.ts";
import { ArenaDB } from "./db.ts";
import { DemoB3IQClient } from "./demo.ts";

const config = loadConfig();
const db = new ArenaDB(config.dbPath);

if (db.recoveredInterruptedRaces > 0) {
  console.log(
    `[b3-fork-arena] Marked ${db.recoveredInterruptedRaces} interrupted race(s) from prior run as failed`,
  );
}

const b3iqClient = config.demoMode ? new DemoB3IQClient() : new HttpB3IQClient(config);
const engine = new ForkArenaEngine(config, db, b3iqClient);
const app = createApp({ config, db, engine });

const server = serve(
  {
    fetch: app.fetch,
    hostname: config.host,
    port: config.port,
  },
  (info) => {
    const modeLabel = config.demoMode ? "DEMO_MODE (offline simulator)" : `B3IQ (${config.b3iqApiUrl})`;
    console.log(
      `[b3-fork-arena] Listening on http://${info.address}:${info.port} · ${modeLabel} · model=${config.model} · db=${config.dbPath}`,
    );
  },
);

let shuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[b3-fork-arena] Received ${signal}, draining active races and tearing down microVMs...`);

  const forceExitTimer = setTimeout(() => {
    console.error("[b3-fork-arena] Drain timeout exceeded, forcing exit");
    process.exit(1);
  }, 25_000);
  forceExitTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await engine.shutdown();
    db.close();
    console.log("[b3-fork-arena] Clean shutdown complete");
    process.exit(0);
  } catch (err) {
    console.error("[b3-fork-arena] Shutdown error:", err);
    process.exit(1);
  }
}

process.on("SIGTERM", () => {
  void gracefulShutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void gracefulShutdown("SIGINT");
});
