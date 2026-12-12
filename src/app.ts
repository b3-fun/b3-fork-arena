import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { GOALS, RACERS, repairGoals } from "./harness.ts";
import { streamSSE } from "hono/streaming";
import { RaceInProgressError } from "./arena.ts";
import type { ForkArenaEngine } from "./arena.ts";
import { parseServerTiming } from "./b3iq.ts";
import type { AppConfig } from "./config.ts";
import type { ArenaDB } from "./db.ts";
import { createUnifiedDiff } from "./diff.ts";
import { PRESET_CHALLENGES, findPresetById } from "./presets.ts";
import { SOLVER_STRATEGIES, extractCodeFromCompletion, selectStrategies } from "./strategies.ts";
import type { CreateRaceInput, RaceEvent, RaceRecord, SupportedLanguage } from "./types.ts";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));
const APP_VERSION = "1.0.0";

const STATIC_FILES: Record<string, { file: string; contentType: string; binary?: boolean }> = {
  "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/b3iq-ui.css": { file: "b3iq-ui.css", contentType: "text/css; charset=utf-8" },
  "/b3iq-controls.css": { file: "b3iq-controls.css", contentType: "text/css; charset=utf-8" },
  "/styles.css": { file: "styles.css", contentType: "text/css; charset=utf-8" },
  "/b3iq-activity.js": { file: "b3iq-activity.js", contentType: "text/javascript; charset=utf-8" },
  "/b3iq-controls.js": { file: "b3iq-controls.js", contentType: "text/javascript; charset=utf-8" },

  "/app.js": { file: "app.js", contentType: "text/javascript; charset=utf-8" },
  "/favicon.svg": { file: "favicon.svg", contentType: "image/svg+xml" },
  "/manrope.woff2": { file: "manrope.woff2", contentType: "font/woff2", binary: true },
  "/geist-mono.woff2": { file: "geist-mono.woff2", contentType: "font/woff2", binary: true },
};

export interface AppDependencies {
  config: AppConfig;
  db: ArenaDB;
  engine: ForkArenaEngine;
}

export function createApp({ config, db, engine }: AppDependencies): Hono {
  const app = new Hono();

  // Never let shared edge caches poison dynamic API or static asset responses behind B3IQ proxies.
  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "private, no-cache");
    c.header("X-Content-Type-Options", "nosniff");
  });

  // Eliminate /favicon.ico 404 console noise (modern browsers load ./favicon.svg via <link rel="icon">).
  app.get("/favicon.ico", (c) => c.body(null, 204));

  // Healthcheck for B3IQ readiness probes and operators.
  app.get("/healthz", (c) => {
    const dbOk = db.ping();
    return c.json(
      {
        ok: dbOk,
        app: "b3-fork-arena",
        version: APP_VERSION,
        db: dbOk ? "ok" : "error",
        model: config.model,
        api_url: config.b3iqApiUrl,
        demo_mode: config.demoMode,
        active_vms: engine.activeSandboxCount,
        running_races: engine.runningRaceCount,
        active_race_id: engine.activeRaceId,
        total_races: dbOk ? db.countRaces() : 0,
      },
      dbOk ? 200 : 503,
    );
  });

  app.get("/api/presets", (c) => {
    return c.json({ presets: PRESET_CHALLENGES });
  });

  // A node can reject Codex before its first model call. Keep discovery and
  // validation in sync so stale clients cannot launch an unsupported third lane.
  const roster = RACERS.filter(racer => !("experimental" in racer) || config.enableCodex);
  app.get("/api/strategies", (c) => {
    return c.json({
      demo_mode: config.demoMode,
      harnesses: config.demoMode ? [] : roster,
      repair_goals: GOALS,
      strategies: SOLVER_STRATEGIES.map((s) => ({
        id: s.id,
        lane_index: s.lane_index,
        label: s.label,
        short_label: s.short_label,
        temperature: s.temperature,
        summary: s.summary,
      })),
    });
  });

  app.get("/api/races", (c) => {
    const rawLimit = c.req.query("limit");
    const limit = rawLimit ? Number.parseInt(rawLimit, 10) : 30;
    const races = db.listRaces(Number.isFinite(limit) ? limit : 30);
    const stats = db.getStats();
    return c.json({ races, stats });
  });

  app.post("/api/races", bodyLimit({ maxSize: 512_000 }), async (c) => {
    if (c.req.header("sec-fetch-site") === "cross-site") {
      return c.json({error:"cross_site",detail:"Launch from the arena."},403);
    }
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ error: "invalid_json", detail: "Request body must be valid JSON" }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({error:"invalid_json"},400);
    if (config.demoMode && body.solver === "harness") {
      return c.json({ error:"demo_only", detail:"Managed harnesses require live mode. Simulate strategies instead." },400);
    }
    const parsed = validateRaceInput(body, roster.length);
    if (!parsed.ok) {
      return c.json({ error: "validation_error", detail: parsed.error }, 400);
    }

    try {
      const { race } = engine.launchRace(parsed.value);
      return c.json({ race }, 201);
    } catch (err) {
      if (err instanceof RaceInProgressError) {
        return c.json(
          {
            error: "race_in_progress",
            detail: err.message,
            active_race_id: err.activeRaceId,
          },
          409,
        );
      }
      throw err;
    }
  });

  app.get("/api/races/:id", (c) => {
    const race = db.getRace(c.req.param("id"));
    if (!race) {
      return c.json({ error: "not_found", detail: "Race not found" }, 404);
    }
    return c.json({ race });
  });

  app.delete("/api/races/:id", (c) => {
    const id = c.req.param("id");
    if (engine.isRaceRunning(id)) {
      return c.json({ error: "race_running", detail: "Cannot delete a race while microVMs are active" }, 409);
    }
    const deleted = db.deleteRace(id);
    if (!deleted) {
      return c.json({ error: "not_found", detail: "Race not found" }, 404);
    }
    return c.json({ ok: true, deleted: id });
  });

  app.get("/api/races/:id/stream", (c) => {
    const raceId = c.req.param("id");
    const initialRace = db.getRace(raceId);
    if (!initialRace) {
      return c.json({ error: "not_found", detail: "Race not found" }, 404);
    }

    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      let seq = 0;
      const sendEvent = async (event: RaceEvent) => {
        seq += 1;
        await stream.writeSSE({
          id: String(seq),
          event: event.type,
          data: JSON.stringify(event),
        });
      };

      await sendEvent({
        type: "snapshot",
        race_id: raceId,
        ts: new Date().toISOString(),
        payload: {
          race: initialRace,
          active_vms: engine.activeSandboxCount,
        },
      });

      if (initialRace.status === "completed" || initialRace.status === "failed") {
        return;
      }

      await new Promise<void>((resolve) => {
        let settled = false;
        let heartbeat: ReturnType<typeof setInterval> | undefined;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearInterval(heartbeat);
          unsubscribe();
          resolve();
        };

        const queue: RaceEvent[] = [];
        let flushing = false;
        const flush = async () => {
          if (flushing) return;
          flushing = true;
          try {
            while (queue.length > 0 && !settled) {
              const ev = queue.shift()!;
              await sendEvent(ev);
              if (ev.type === "race.finished") {
                finish();
                break;
              }
            }
          } catch {
            finish();
          } finally {
            flushing = false;
          }
        };

        const unsubscribe = engine.subscribe(raceId, (event) => {
          queue.push(event);
          void flush();
        });

        // Re-check DB in case race finished between initial read and subscription.
        const current = db.getRace(raceId);
        if (current && (current.status === "completed" || current.status === "failed")) {
          queue.push({
            type: "race.finished",
            race_id: raceId,
            ts: new Date().toISOString(),
            payload: { race: current, active_vms: engine.activeSandboxCount },
          });
          void flush();
          return;
        }

        heartbeat = setInterval(() => {
          if (settled) return;
          stream.write(": ping\n\n").catch(() => finish());
        }, 12_000);

        heartbeat.unref();
        stream.onAbort(finish);
      });
    });
  });

  // Eval endpoint wired to b3iq.yaml `evals[].call`.
  app.post("/api/eval", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ ok: false, summary: "Invalid JSON body" }, 400);
    }

    const action = typeof body.action === "string" ? body.action : "validate_presets";

    if (action === "validate_presets") {
      const valid = PRESET_CHALLENGES.every(
        (p) =>
          p.id.length > 0 &&
          p.source_code.trim().length > 20 &&
          p.test_code.trim().length > 20 &&
          (p.language === "python" || p.language === "javascript"),
      );
      return c.json({
        ok: valid && PRESET_CHALLENGES.length === 5,
        action,
        count: PRESET_CHALLENGES.length,
        preset_ids: PRESET_CHALLENGES.map((p) => p.id),
        summary: `${PRESET_CHALLENGES.length} presets verified`,
      });
    }

    if (action === "validate_strategies") {
      const forkCount = typeof body.fork_count === "number" ? body.fork_count : 5;
      const chosen = selectStrategies(forkCount);
      const uniqueIds = new Set(chosen.map((s) => s.id));
      const ok = chosen.length === uniqueIds.size && chosen.length >= 2;
      return c.json({
        ok,
        action,
        count: chosen.length,
        strategy_ids: chosen.map((s) => s.id),
        summary: `${chosen.length} distinct strategies ready`,
      });
    }

    if (action === "diff_check") {
      const before = typeof body.before === "string" ? body.before : "";
      const after = typeof body.after === "string" ? body.after : "";
      const result = createUnifiedDiff(before, after, "solution.py");
      return c.json({
        ok: result.stats.additions > 0 || result.stats.deletions > 0,
        action,
        stats: result.stats,
        summary: result.diff,
      });
    }

    if (action === "parse_server_timing") {
      const header = typeof body.header === "string" ? body.header : "";
      const phases = parseServerTiming(header);
      const summary = phases.map((p) => `${p.name}=${p.dur_ms}ms`).join(", ");
      return c.json({
        ok: phases.length > 0,
        action,
        phases,
        summary,
      });
    }

    if (action === "extract_code") {
      const completion = typeof body.completion === "string" ? body.completion : "";
      try {
        const extracted = extractCodeFromCompletion(completion);
        return c.json({
          ok: extracted.trim().length > 0,
          action,
          summary: extracted,
        });
      } catch (err) {
        return c.json({
          ok: false,
          action,
          summary: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (action === "live_race") {
      const preset = findPresetById(typeof body.preset_id === "string" ? body.preset_id : "token-bucket-race");
      if (!preset) {
        return c.json({ ok: false, action, summary: "Unknown preset_id" }, 400);
      }
      const forkCount = typeof body.fork_count === "number" ? body.fork_count : 2;
      let completion: Promise<RaceRecord>;
      try {
        ({ completion } = engine.launchRace({
          title: preset.title,
          preset_id: preset.id,
          language: preset.language,
          source_code: preset.source_code,
          test_code: preset.test_code,
          fork_count: forkCount,
        }));
      } catch (err) {
        if (err instanceof RaceInProgressError) {
          return c.json({ ok: false, action, summary: err.message }, 409);
        }
        throw err;
      }
      const finished = await completion;
      return c.json({
        ok: finished.status === "completed",
        action,
        race_id: finished.id,
        fork_ms: finished.fork_ms,
        fork_mode: finished.fork_mode,
        winner_strategy: finished.winner_strategy,
        summary:
          finished.status === "completed"
            ? `Winner: ${finished.winner_strategy} (${finished.winner_total_ms}ms, fork=${finished.fork_ms}ms)`
            : `Race failed: ${finished.error_message ?? "unknown error"}`,
      });
    }

    return c.json({ ok: false, action, summary: `Unknown eval action: ${action}` }, 400);
  });

  // Serve self-contained static web assets using relative paths with private, no-cache headers.
  for (const [routePath, meta] of Object.entries(STATIC_FILES)) {
    app.get(routePath, (c) => {
      const fullPath = path.join(PUBLIC_DIR, meta.file);
      if (!fs.existsSync(fullPath)) {
        return c.text("Not Found", 404);
      }
      c.header("Content-Type", meta.contentType);
      if (meta.binary) {
        const buf = fs.readFileSync(fullPath);
        return c.body(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), 200);
      }
      const content = fs.readFileSync(fullPath, "utf8");
      return c.body(content, 200);
    });
  }

  return app;
}

function validateRaceInput(
  body: Record<string, unknown>,
  harnessCount: number,
): { ok: true; value: CreateRaceInput } | { ok: false; error: string } {
  const presetId = typeof body.preset_id === "string" && body.preset_id.trim() ? body.preset_id.trim() : null;
  const preset = findPresetById(presetId);

  const rawLanguage = body.language ?? preset?.language;
  if (rawLanguage !== "python" && rawLanguage !== "javascript") {
    return { ok: false, error: 'language must be "python" or "javascript"' };
  }
  const language: SupportedLanguage = rawLanguage;

  const sourceCode =
    typeof body.source_code === "string" ? body.source_code : (preset?.source_code ?? "");
  const testCode = typeof body.test_code === "string" ? body.test_code : (preset?.test_code ?? "");

  if (sourceCode.trim().length === 0) {
    return { ok: false, error: "source_code is required and cannot be empty" };
  }
  if (testCode.trim().length === 0) {
    return { ok: false, error: "test_code is required and cannot be empty" };
  }
  if (sourceCode.length > 100_000 || testCode.length > 100_000) {
    return { ok: false, error: "source_code and test_code must each be <= 100 KB" };
  }

  const rawTitle =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim()
      : (preset?.title ?? "Custom Speculative Race");
  const title = rawTitle.slice(0, 120);

  if (body.solver != null && body.solver !== "strategy" && body.solver !== "harness") {
    return { ok:false, error:"Choose harness or strategy" };
  }
  const managed = body.solver === "harness";
  if (body.brief != null && (typeof body.brief !== "string" || body.brief.length > 360)) {
    return { ok:false, error:"Use a repair brief of up to 360 characters." };
  }
  const brief = String(body.brief ?? "").trim();
  const goals = managed ? repairGoals(brief) : brief;
  if (managed && (!preset || sourceCode !== preset.source_code || testCode !== preset.test_code ||
      title !== preset.title || language !== preset.language)) {
    return {ok:false,error:"Harnesses use the original built-in challenge. Reset the challenge or choose Strategies for custom code."};
  }
  if (managed && brief && !goals) return {ok:false,error:"Try a goal like minimal diff, clock skew or input validation. Choose Strategies for free-form instructions."};
  if (/\b(?:gh[pousr]_[a-z0-9]{20,}|sk-[a-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|-----BEGIN .*PRIVATE KEY|(?:password|api[_-]?key|token)\s*[:=]\s*['"][^'"]{8,})/i.test([title, brief, sourceCode, testCode].join("\n"))) {
    return {ok:false,error:"Remove credentials before starting a public race."};
  }
  const rawForkCount = body.fork_count ?? (managed ? 2 : 5);
  const forkCount =
    typeof rawForkCount === "number"
      ? Math.trunc(rawForkCount)
      : Number.parseInt(String(rawForkCount), 10);
  if (!Number.isFinite(forkCount) || Number(rawForkCount) !== forkCount || forkCount < 2 || forkCount > 5) {
    return { ok: false, error: "fork_count must be an integer between 2 and 5" };
  }

  if (managed && forkCount > harnessCount) {
    return {ok:false, error:harnessCount === 2
      ? "Codex is unavailable on this node. Choose OpenCode and Claude Code."
      : "Choose two or three managed harnesses."};
  }
  return {
    ok: true,
    value: {
      solver: managed ? "harness" : "strategy",
      brief: goals,
      title,
      preset_id: preset ? preset.id : null,
      language,
      source_code: sourceCode,
      test_code: testCode,
      fork_count: forkCount,
    },
  };
}
