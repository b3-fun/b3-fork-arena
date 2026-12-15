import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { createApp } from "../src/app.ts";
import { ForkArenaEngine } from "../src/arena.ts";
import {
  B3IQError,
  HttpB3IQClient,
  parseConcurrencySlots,
  parseServerTiming,
} from "../src/b3iq.ts";
import { planRepair } from "../src/repairs.ts";
import { repairGoals, runHarness } from "../src/harness.ts";
import { loadConfig } from "../src/config.ts";
import { ArenaDB } from "../src/db.ts";
import { createUnifiedDiff } from "../src/diff.ts";
import { DEMO_REFERENCE_SOLUTIONS, PRESET_CHALLENGES } from "../src/presets.ts";
import { buildRetryMessages, extractCodeFromCompletion, readSuiteResult, repairRegion } from "../src/strategies.ts";
import type { RaceRecord } from "../src/types.ts";
import type { ClientOptions } from "@b3iq/sdk";

/** SDK options that send every call to a mock node and read no key from this machine. */
function mockNode(url: string, options: ClientOptions = {}): ClientOptions {
  return { nodeUrl: url, apiKey: null, ...options };
}

/** An RFC 9457 problem, the error body of the B3IQ API, around the members a test names. */
function problem(status: number, body: Record<string, unknown>): Record<string, unknown> {
  const code = String(body.code ?? "internal");
  return { type: `https://docs.b3iq.org/errors#${code}`, title: code, status, detail: code, ...body, code };
}

interface MockCreateResponse {
  status: number;
  body?: Record<string, unknown>;
  retryAfter?: string;
  delayMs?: number;
}

interface MockB3IQState {
  createdSandboxes: Array<{ id: string; body: Record<string, unknown> }>;
  createAttemptCount: number;
  authHeadersSeen: Array<{ pathname: string; authorization: string | undefined }>;
  writtenFiles: Array<{ id: string; path: string; content: string }>;
  forkRequests: Array<{ baseId: string; count: number }>;
  execCalls: Array<{ id: string; cmd: string[] }>;
  inferResponses: MockCreateResponse[];
  inferCalls: Array<{ model: string; messagesCount: number; system: string }>;
  deletedSandboxes: string[];
  forkStatusOverride: number | null;
  forkConcurrencyCap: number | null;
  forkStructuredLimit: { id: string; limit: number; unit: string; current: number } | null;
  createSandboxScript: MockCreateResponse[];
  createSandboxDelayMs: number;
  inferFailAll: boolean;
  failOnceStrategyMatch: string | null;
}

function createMockB3IQServer() {
  let seq = 0;
  const filesBySandbox = new Map<string, Map<string, string>>();
  const state: MockB3IQState = {
    createdSandboxes: [],
    createAttemptCount: 0,
    authHeadersSeen: [],
    writtenFiles: [],
    forkRequests: [],
    execCalls: [],
    inferCalls: [],
    inferResponses: [],
    deletedSandboxes: [],
    forkStatusOverride: null,
    forkConcurrencyCap: null,
    forkStructuredLimit: null,
    createSandboxScript: [],
    createSandboxDelayMs: 0,
    inferFailAll: false,
    failOnceStrategyMatch: "Strategy 2",
  };

  const agents = new Map<string, Record<string, unknown>>();
  const turns: {name:string;task:string;conversation:string;instance:string;key:unknown}[] = [];
  // The events of a session whose stream was cut, kept until they are read from the session.
  const cutSessions = new Map<string, string[]>();
  const policy = { failure: "" };
  const reset = () => {
    agents.clear();
    turns.length = 0;
    cutSessions.clear();
    policy.failure = "";
    state.createdSandboxes.length = 0;
    state.createAttemptCount = 0;
    state.authHeadersSeen.length = 0;
    state.writtenFiles.length = 0;
    state.forkRequests.length = 0;
    state.execCalls.length = 0;
    state.inferCalls.length = 0;
    state.inferResponses.length = 0;
    state.deletedSandboxes.length = 0;
    state.forkStatusOverride = null;
    state.forkConcurrencyCap = null;
    state.forkStructuredLimit = null;
    state.createSandboxScript.length = 0;
    state.createSandboxDelayMs = 0;
    state.inferFailAll = false;
    state.failOnceStrategyMatch = "Strategy 2";
    filesBySandbox.clear();
  };

  const readBody = async (req: http.IncomingMessage): Promise<string> => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString("utf8");
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;
    const method = req.method ?? "GET";
    state.authHeadersSeen.push({
      pathname,
      authorization: typeof req.headers.authorization === "string" ? req.headers.authorization : undefined,
    });

    const sendProblem = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/problem+json", ...headers });
      res.end(JSON.stringify(problem(status, body)));
    };

    if (pathname.startsWith("/v1/agents")) {
      const name = pathname.split("/")[3];
      const json = {"content-type":"application/json"};
      if (policy.failure === "grant") { sendProblem(403, {code:"forbidden",detail:"PRIVATE_FAILURE"}); return; }
      if (pathname.endsWith("/steer")) { res.writeHead(202,json).end("{}"); return; }
      if (pathname.endsWith("/cancel")) { res.writeHead(200,json).end("{}"); return; }
      if (pathname.endsWith("/events")) {
        // The rest of a cut stream, from the event after Last-Event-ID. A session with nothing left is unknown.
        const id = pathname.split("/")[4];
        const rest = cutSessions.get(id)?.slice(Number(req.headers["last-event-id"] ?? 0)) ?? [];
        cutSessions.delete(id);
        if (rest.length) res.writeHead(200,{"content-type":"text/event-stream"}).end(rest.join(""));
        else sendProblem(404, {code:"agent_session_not_found",detail:"PRIVATE_FAILURE"});
        return;
      }
      if (method === "GET") {
        const agent = agents.get(name);
        if (agent) res.writeHead(200,json).end(JSON.stringify(agent));
        else sendProblem(404, {code:"agent_not_found",detail:"PRIVATE_FAILURE"});
        return;
      }
      if (method === "POST" && pathname === "/v1/agents") {
        const agent = {...JSON.parse(await readBody(req)), revision:1, secret_names:[]};
        agents.set(agent.name,agent);
        res.writeHead(201,json).end(JSON.stringify(agent));
        return;
      }
      const body = JSON.parse(await readBody(req));
      turns.push({name,instance:pathname.split('/').at(-2)!,task:body.text,conversation:body.conversation,key:req.headers["idempotency-key"]});
      // Claude Code's first answer in a race fails its tests, so the lane spends a repair turn.
      const fail = name.includes("claude-code") && body.conversation.endsWith("_1") && policy.failure !== "missing";
      const session = fail ? "ses_claude" : "ses_current";
      const badRecovery = name.includes("claude-code") && policy.failure === "exit-bad-patch";
      const source = (fail || badRecovery) ? "# INTENTIONAL_FAIL_ATTEMPT_1\ndef skipped(): pass" :
        (policy.failure === "missing" ? "# EMPTY_REPORT\n" : "") + DEMO_REFERENCE_SOLUTIONS["token-bucket-race"];
      const frames: string[] = [];
      const send = (type: string, extra: Record<string, unknown> = {}) => {
        const seq = frames.length + 1;
        const event = {type, ts:new Date().toISOString(), job_id:session, seq, ...extra};
        frames.push(`id: ${seq}\nevent: ${type}\ndata: ${JSON.stringify(event)}\n\n`);
      };
      // A harness event travels as JSON text inside `session.output`.
      const output = (event: Record<string, unknown>) => send("session.output", {data:JSON.stringify(event)});
      output({type:"harness.turn.started"});
      if (policy.failure === "tool-loop" || policy.failure === "glob-loop") {
        for (let i = 0; i < 4; i++) {
          // A session id inside agent output names no session.
          output({type:"harness.tool.completed",job_id:"ses_other",data:policy.failure === "tool-loop" ? {tool:"Write",ok:false} : {tool:"glob",ok:true}});
        }
      }
      if (name.includes("opencode")) {
        for (const [type,data] of [
          ["harness.tool.requested", {tool:"Read", summary:"PRIVATE_FAILURE"}],
          ["harness.tool.completed", {tool:"Read", ok:false}],
          ["harness.tool.requested", {tool:"PRIVATE_FAILURE"}],
          ["harness.model.completed", {message:"PRIVATE_FAILURE"}],
        ] as const) output({type,data});
      }
      if (policy.failure.startsWith("exit-") && (fail || (policy.failure === "exit-twice" && name.includes("claude-code")))) {
        output({type:"harness.turn.failed",data:{error:{code:"harness_exited",detail:"PRIVATE_FAILURE"}}});
      } else if (policy.failure === "turn") {
        output({type:"harness.turn.failed",data:{error:{code:"turn_failed",detail:"unexpected status 400: use function tools PRIVATE_FAILURE"}}});
      } else if (policy.failure !== "incomplete") {
        send("job.succeeded", {job:{id:session,status:"succeeded",result:{text:"```python\n"+source+"\n```"}}});
      }
      res.writeHead(200,{"content-type":"text/event-stream"});
      res.write(frames[0]);
      await new Promise(r => setTimeout(r,fail ? 50 : 15));
      // The stream of Claude Code's first turn is cut after its first event: the client reads the rest from the session.
      if (fail) cutSessions.set(session, frames);
      res.end(fail ? "" : frames.slice(1).join(""));
      return;
    }

    // POST /v1/sandboxes
    if (method === "POST" && pathname === "/v1/sandboxes") {
      const body = JSON.parse(await readBody(req)) as Record<string, unknown>;
      state.createAttemptCount += 1;

      const scripted = state.createSandboxScript.shift();
      if (scripted?.delayMs) {
        await new Promise((r) => setTimeout(r, scripted.delayMs));
      } else if (state.createSandboxDelayMs > 0) {
        await new Promise((r) => setTimeout(r, state.createSandboxDelayMs));
      }

      if (scripted && scripted.status >= 400) {
        sendProblem(
          scripted.status,
          scripted.body ?? { detail: "Scripted error" },
          scripted.retryAfter !== undefined ? { "retry-after": scripted.retryAfter } : {},
        );
        return;
      }

      seq += 1;
      const id = `sbx_mock_${seq}`;
      filesBySandbox.set(id, new Map());
      state.createdSandboxes.push({ id, body });
      res.writeHead(201, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id,
          object: "sandbox",
          status: "running",
          forkable: Boolean(body.forkable),
          metadata: body.metadata ?? null,
        }),
      );
      return;
    }

    // PUT /v1/sandboxes/:id/files
    const fileMatch = /^\/v1\/sandboxes\/([^/]+)\/files$/.exec(pathname);
    if (method === "PUT" && fileMatch) {
      const id = decodeURIComponent(fileMatch[1]);
      const filePath = url.searchParams.get("path") ?? "";
      const content = await readBody(req);
      const map = filesBySandbox.get(id) ?? new Map();
      map.set(filePath, content);
      filesBySandbox.set(id, map);
      state.writtenFiles.push({ id, path: filePath, content });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: path.basename(filePath), path: filePath, type: "file", size: content.length }));
      return;
    }

    // POST /v1/sandboxes/:id/fork
    const forkMatch = /^\/v1\/sandboxes\/([^/]+)\/fork$/.exec(pathname);
    if (method === "POST" && forkMatch) {
      const baseId = decodeURIComponent(forkMatch[1]);
      const body = JSON.parse(await readBody(req)) as { count?: number };
      const count = body.count ?? 1;
      state.forkRequests.push({ baseId, count });

      if (state.forkStructuredLimit !== null) {
        sendProblem(
          429,
          {
            code: "concurrency_limited",
            detail: "Organization sandbox concurrency limit reached",
            limit: state.forkStructuredLimit,
          },
          { "retry-after": "0" },
        );
        return;
      }

      if (state.forkConcurrencyCap !== null && count > state.forkConcurrencyCap) {
        // A refusal without the `limit` member: the arena reads the numbers from the detail.
        sendProblem(
          429,
          {
            code: "concurrency_limited",
            detail: `This organization already has 1 sandboxes running or paused; ${count} forks would pass the limit of ${1 + state.forkConcurrencyCap}`,
          },
          { "retry-after": "0" },
        );
        return;
      }

      if (state.forkStatusOverride !== null) {
        sendProblem(state.forkStatusOverride, {
          code: state.forkStatusOverride === 501 ? "not_implemented" : "fork_unavailable",
          detail: "Fork disabled in mock",
        });
        return;
      }

      const parentFiles = filesBySandbox.get(baseId) ?? new Map();
      const data = Array.from({ length: count }, () => {
        seq += 1;
        const forkId = `sbx_fork_${seq}`;
        filesBySandbox.set(forkId, new Map(parentFiles));
        return { id: forkId, object: "sandbox", status: "running", forkable: true };
      });

      await new Promise((r) => setTimeout(r, 12));
      res.writeHead(201, {
        "content-type": "application/json",
        "server-timing": "pause;dur=0.25, snapshot;dur=12.4, resume;dur=0.11, restore;dur=19.2, bind;dur=3.1, total;dur=35.06",
      });
      res.end(JSON.stringify({ object: "list", data, next_cursor: null }));
      return;
    }

    // POST /v1/sandboxes/:id/exec
    const execMatch = /^\/v1\/sandboxes\/([^/]+)\/exec$/.exec(pathname);
    if (method === "POST" && execMatch) {
      const id = decodeURIComponent(execMatch[1]);
      const body = JSON.parse(await readBody(req)) as { cmd: string[] };
      state.execCalls.push({ id, cmd: body.cmd });

      const map = filesBySandbox.get(id);
      const solution = map ? [...map.entries()].find(([p]) => p.includes("solution."))?.[1] ?? "" : "";
      const shouldFail = solution.includes("INTENTIONAL_FAIL_ATTEMPT_1");
      const wantStream = url.searchParams.get("stream") === "true";

      if (wantStream) {
        res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8" });
        if (shouldFail) {
          res.write(
            `event: exec.stdout\ndata: ${JSON.stringify({ type: "exec.stdout", data: "test_one ... FAIL\n" })}\n\n`,
          );
          res.write(
            `event: exec.stderr\ndata: ${JSON.stringify({ type: "exec.stderr", data: "AssertionError: expected 20 got 24\n" })}\n\n`,
          );
          res.write(
            `event: exec.exit\ndata: ${JSON.stringify({ type: "exec.exit", exit_code: 1, signal: null, timed_out: policy.failure === "test-timeout", duration_ms: 18.4 })}\n\n`,
          );
        } else {
          res.write(
            `event: exec.stdout\ndata: ${JSON.stringify({ type: "exec.stdout", data: solution.includes("EMPTY_REPORT") ? "" : "test_all ... ok\nRan 4 tests in 0.01s\nOK\n" })}\n\n`,
          );
          res.write(
            `event: exec.exit\ndata: ${JSON.stringify({ type: "exec.exit", exit_code: 0, signal: null, timed_out: false, duration_ms: 14.2 })}\n\n`,
          );
        }
        res.end();
        return;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          object: "exec_result",
          exit_code: shouldFail ? 1 : 0,
          signal: null,
          timed_out: false,
          stdout: shouldFail ? "FAIL\n" : "OK\n",
          stderr: shouldFail ? "AssertionError\n" : "",
          stdout_truncated: false,
          stderr_truncated: false,
          duration_ms: 14.2,
        }),
      );
      return;
    }

    // DELETE /v1/sandboxes/:id
    const delMatch = /^\/v1\/sandboxes\/([^/]+)$/.exec(pathname);
    if (method === "DELETE" && delMatch) {
      const id = decodeURIComponent(delMatch[1]);
      state.deletedSandboxes.push(id);
      if (policy.failure === "slow-cleanup" && state.deletedSandboxes.length === 1) {
        // The other lane can finish its repair while the faster lane's VM is still deleting.
        await new Promise(resolve => setTimeout(resolve, 200));
        sendProblem(400, {code:"teardown_failed"});
        return;
      }
      filesBySandbox.delete(id);
      res.writeHead(204);
      res.end();
      return;
    }

    // POST /v1/infer/chat/completions
    if (method === "POST" && pathname === "/v1/infer/chat/completions") {
      const body = JSON.parse(await readBody(req)) as {
        model: string;
        messages: Array<{ role: string; content: string }>;
      };
      const sys = body.messages[0]?.content ?? "";
      const isRetry = body.messages.length > 2;
      state.inferCalls.push({ model: body.model, messagesCount: body.messages.length, system: sys });
      const reply = state.inferResponses.shift();
      if (reply) {
        // Scripted as the API answers: an OpenAI error object as it is, anything else as a problem.
        if (reply.body?.error) {
          res.writeHead(reply.status, { "content-type": "application/json" });
          res.end(JSON.stringify(reply.body));
        } else {
          sendProblem(reply.status, reply.body ?? {});
        }
        return;
      }

      if (state.inferFailAll) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "upstream_infer_error", message: "Simulated GPU backend failure" } }));
        return;
      }

      // Stagger latency slightly so Strategy 4 consistently wins P1 in tests.
      const delayMs = sys.includes("Strategy 4") ? 8 : sys.includes("Strategy 1") ? 28 : 42;
      await new Promise((r) => setTimeout(r, delayMs));

      const shouldFailOnce = Boolean(
        state.failOnceStrategyMatch && sys.includes(state.failOnceStrategyMatch) && !isRetry,
      );
      const code = shouldFailOnce
        ? "# INTENTIONAL_FAIL_ATTEMPT_1\ndef fixed():\n    return 0\n"
        : `# Patched by ${sys.split("\n")[0]}\ndef fixed():\n    return 42\n`;

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: `chatcmpl_${Date.now()}`,
          object: "chat.completion",
          model: body.model,
          choices: [{ index: 0, message: { role: "assistant", content: `\`\`\`python\n${code}\`\`\`` } }],
          usage: { prompt_tokens: 310, completion_tokens: 145, total_tokens: 455 },
        }),
      );
      return;
    }

    sendProblem(404, { code: "route_not_found", detail: `${method} ${pathname}` });
  });

  return { server, state, reset, agents, turns, policy };
}

describe("Unit checks: diff, server-timing, extractor, and real preset verification", () => {
  it("computes accurate unified diff stats and hunks", () => {
    const res = createUnifiedDiff("a = 1\nb = 2\nc = 3\n", "a = 1\nb = 20\nc = 3\nd = 4\n", "solution.py");
    assert.equal(res.stats.additions, 2);
    assert.equal(res.stats.deletions, 1);
    assert.match(res.diff, /\+b = 20/);
    assert.match(res.diff, /-b = 2/);
    assert.match(res.diff, /\+d = 4/);
  });

  it("parses Firecracker Server-Timing headers", () => {
    const phases = parseServerTiming(
      "pause;dur=0.272, snapshot;dur=91.092, resume;dur=0.123, restore;dur=76.612, bind;dur=4.624, total;dur=176.048",
    );
    assert.equal(phases.length, 6);
    assert.deepEqual(phases[0], { name: "pause", dur_ms: 0.27 });
    assert.deepEqual(phases[5], { name: "total", dur_ms: 176.05 });
  });

  it("preserves failures from both streams and sends a single failed candidate on managed repair", () => {
    const messages = buildRetryMessages({
      initialMessages: [{role:"system", content:"No tools"}, {role:"user", content:"stale source listing"}],
      previousCode:"export function run() { return false; }", language:"javascript", sourceFilename:"solution.mjs",
      exitCode:1, stdout:"First assertion" + "x".repeat(12_000) + "Last stdout",
      stderr:"SyntaxError" + "y".repeat(10_000) + "Last stderr",
      managed:{title:"Example", contract:"Keep the API", testFilename:"test.mjs", testCode:"test('unchanged', check);"},
    });
    const task = messages.map(m => m.content).join("\n");
    assert.doesNotMatch(task,/stale source listing/);
    assert.equal(task.match(/export function run/g)?.length, 1);
    for (const detail of ["First assertion", "Last stdout", "SyntaxError", "Last stderr", "Keep the API", "test('unchanged', check);"]) {
      assert.ok(task.includes(detail));
    }
    assert.ok(task.length < 3200);
  });

  it("identifies buried unittest failures from the current suite only", () => {
    const preset = PRESET_CHALLENGES.find(p => p.id === "cron-next-tick")!;
    const noise = "x".repeat(3200);
    const suite = preset.test_code.split("\n");
    const index = suite.findIndex(line => line.includes('next_run("0 0 * * 7"'));
    assert.ok(index > 0);
    const task = buildRetryMessages({
      initialMessages:[{role:"system", content:"No tools"}], previousCode:"def next_run(): pass",
      language:"python", sourceFilename:preset.source_filename, exitCode:1, stdout:"",
      stderr:[
        noise, "ERROR: test_sunday_zero_and_seven_aliases (test_solution.TestCronNextRun)",
        `  File "/workspace/arena/test_solution.py", line ${index+1}, in test_sunday_zero_and_seven_aliases`,
        '    self.assertEqual("spoof", "skip")',
        `  File "/workspace/arena/solution.py", line ${index}, in test_sunday_zero_and_seven_aliases`,
        "FAIL: test_unknown", noise,
      ].join("\r\n"),
      managed:{title:preset.title, contract:"Keep the API", testFilename:preset.test_filename, testCode:preset.test_code},
    }).at(-1)!.content;
    assert.match(task, /Failing unittest cases: test_sunday_zero_and_seven_aliases\./);
    assert.match(task, /both Sunday spellings/);
    assert.equal(task.split("Failed checks from the suite: ")[1].split("\n")[0], JSON.stringify([suite[index].trim()]));
    assert.doesNotMatch(task, /test_unknown/);
    assert.ok(task.includes(preset.test_code.trim()));
    assert.doesNotMatch(task,/Skipping Monday/);
    const retry = (name:string) => buildRetryMessages({
      initialMessages:[{role:"system",content:"No tools"}], previousCode:"def _schedule(): pass",
      language:"python",sourceFilename:preset.source_filename,exitCode:1,stdout:"",
      stderr:"FAIL: "+name+" (TestCronNextRun)",
      managed:{title:preset.title,contract:"Keep the API",testFilename:preset.test_filename,testCode:preset.test_code},
    }).at(-1)!.content;
    assert.match(retry("test_strictly_after_exact_match"),/Skipping Monday/);
    assert.doesNotMatch(retry("test_unknown"),/Skipping Monday|both Sunday spellings/);
  });

  it("retains actionable diagnostics even when verbose runner output buries them", () => {
    const noise = "x".repeat(6000);
    const task = buildRetryMessages({
      initialMessages:[{role:"system", content:"No tools"}], previousCode:"export function executeQuery() {}",
      language:"javascript", sourceFilename:"solution.mjs", exitCode:1,
      stdout:noise + "\n✖ numeric ORDER BY with NULLS LAST\n✖ SQL three-valued NULL semantics\n" + noise,
      stderr:noise + "\nTypeError: Assignment to constant variable.\n" + noise,
      managed:{title:"Query", contract:"Keep the API", testFilename:"test.mjs", testCode:"test('unchanged', check);"},
    }).at(-1)!.content;
    assert.match(task, /ordering and pagination separately/);
    assert.doesNotMatch(task, /comparator sign/);
    assert.match(task, /Negating UNKNOWN/);
    assert.match(task, /must not be const/);
    assert.ok(task.length < 3400);
  });

  it("counts executed tests separately from passing checks and rejects incomplete receipts", () => {
    const read = (body:string) => readSuiteResult("javascript", 3, body);
    assert.deepEqual(read("ℹ tests 3\nℹ pass 0\nℹ fail 3"), {
      reportedCount:3, passedCount:0, failedCount:3, covered:true, complete:false,
    });
    const pass = "# tests 3\n# pass 3\n# fail 0";
    assert.equal(read(pass).complete,true);
    for (const bad of ["", "# pass 3\n# fail 0", pass+"\n# skipped 1", pass+"\n"+pass,
      "# tests 3\n# pass 2\n# fail 0", "# tests 1\n# pass 0\n# fail 1"]) {
      assert.equal(read(bad).covered,false);
    }
    assert.equal(readSuiteResult("python",4,"Ran 4 tests in 1s\nFAILED (errors=1, failures=1)").passedCount,2);
    assert.equal(readSuiteResult("python",4,"Ran 4 tests in 1s\nOK (skipped=1)").complete,false);
    assert.equal(readSuiteResult("python",4,"Ran 4 tests in 1s\nFAILED (errors=1)\nOK").complete,false);
  });

  it("extracts code cleanly from fenced and unfenced completions", () => {
    const fenced = "Here is the patch:\n```python\ndef solve(x):\n    return x + 1\n```\nDone.";
    assert.equal(extractCodeFromCompletion(fenced), "def solve(x):\n    return x + 1\n");
    assert.equal(extractCodeFromCompletion("export const x = 1;"), "export const x = 1;\n");
  });

  it("parses structured 429 limit objects and the regex fallback, and reads the model from the environment", () => {
    const structuredZero = new B3IQError(429, "concurrency_limited", "Org sandbox limit reached", {
      limit: { id: "org_sandboxes", limit: 3, unit: "sandboxes", current: 3 },
    });
    assert.equal(parseConcurrencySlots(structuredZero), 0);

    const structuredTwo = new B3IQError(429, "concurrency_limited", "Org sandbox limit reached", {
      limit: { id: "org_sandboxes", limit: 5, unit: "sandboxes", current: 3 },
    });
    assert.equal(parseConcurrencySlots(structuredTwo), 2);

    const regexZero = new B3IQError(
      429,
      "sandbox_concurrency_limit",
      "Org already has 3 sandboxes active; limit of 3 reached",
    );
    assert.equal(parseConcurrencySlots(regexZero), 0);

    const nonConcurrency = new B3IQError(400, "bad_request", "Invalid parameter");
    assert.equal(parseConcurrencySlots(nonConcurrency), null);

    assert.equal(loadConfig({}).model, "b3iq/default");
    assert.equal(loadConfig({ B3OS_MODEL: "legacy" }).model, "legacy");
    assert.equal(loadConfig({ B3IQ_MODEL: "custom", B3OS_MODEL: "legacy" }).model, "custom");
    const manifest = fs.readFileSync(new URL("../b3iq.yaml", import.meta.url), "utf8");
    assert.match(manifest, /- id: b3os\/default\s/);
    assert.match(manifest, /B3IQ_MODEL: b3iq\/default\s/);
    assert.match(manifest, /- model\/b3os\/default\s/);
  });

  const sandbox = { template: "code-interpreter", vcpu: 1, memory_mib: 1024, timeout_s: 60, egress: { mode: "deny" } } as const;
  const refused = (status: number, code: string, retryAfter: string) =>
    Response.json(problem(status, { code }), {
      status,
      headers: { "content-type": "application/problem+json", "retry-after": retryAfter },
    });

  it("retries after a short Retry-After and never waits out one past 5 s", async () => {
    const replies: Response[] = [];
    let sent = 0;
    const client = new HttpB3IQClient({ inferTimeoutMs: 5000 }, {
      nodeUrl: "https://node.test",
      apiKey: null,
      fetch: async () => {
        sent += 1;
        return replies.shift() ?? assert.fail("unexpected retry");
      },
    });
    const write = () => client.writeFile("sbx_1", "/workspace/arena/solution.py", "x = 1\n");
    replies.push(refused(429, "rate_limited", "0"), refused(503, "node_unavailable", "0"), Response.json({ type: "file" }));
    await write();
    assert.equal(sent, 3);

    replies.push(refused(429, "rate_limited", "30"));
    await assert.rejects(write(), (err: unknown) => err instanceof B3IQError && err.status === 429 && err.code === "rate_limited");
    assert.equal(sent, 4);
  });

  it("falls back to B3OS_API_KEY for the key sent to the API", async () => {
    const keys = { B3IQ_API_KEY: process.env.B3IQ_API_KEY, B3OS_API_KEY: process.env.B3OS_API_KEY };
    delete process.env.B3IQ_API_KEY;
    process.env.B3OS_API_KEY = "b3os_real_token_123";
    const seen: Array<string | null> = [];
    try {
      const client = new HttpB3IQClient({ inferTimeoutMs: 5000 }, {
        baseUrl: "https://api.b3iq.test",
        nodeUrl: null,
        socketPath: false,
        fetch: async (_url, init) => {
          seen.push(new Headers(init?.headers).get("authorization"));
          return Response.json({ id: "sbx_1", status: "running" }, { status: 201 });
        },
      });
      await client.createSandbox(sandbox);
    } finally {
      for (const [name, value] of Object.entries(keys)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
    assert.deepEqual(seen, ["Bearer b3os_real_token_123"]);
  });

  it("reaches B3IQ only through @b3iq/sdk", () => {
    const src = new URL("../src/", import.meta.url);
    for (const file of fs.readdirSync(src)) {
      const code = fs.readFileSync(new URL(file, src), "utf8");
      assert.doesNotMatch(code, /\/v1\/[a-z]/, `${file} names an API path: call it through @b3iq/sdk`);
      assert.doesNotMatch(code, /\bfetch\(/, `${file} calls fetch: call B3IQ through @b3iq/sdk`);
    }
  });

  it("recovers leftover queued/booting/racing races on DB startup and excludes infra/429 failures from leaderboard", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "b3-fork-arena-db-"));
    const dbPath = path.join(tmpDir, "arena.db");
    try {
      const db1 = new ArenaDB(dbPath);
      const makeRace = (
        id: string,
        status: RaceRecord["status"],
        errorMsg: string | null,
        laneStatus: RaceRecord["lanes"][number]["status"],
        laneErr: string | null,
        isWinner = false,
      ): RaceRecord => ({
        id,
        title: `Race ${id}`,
        preset_id: null,
        language: "python",
        source_code: "x = 1\n",
        test_code: "assert True\n",
        fork_count: 2,
        model: "b3os/default",
        status,
        base_sandbox_id: "sbx_base",
        boot_ms: 10,
        seed_ms: 5,
        fork_ms: 20,
        fork_mode: "fork",
        fork_timing: [],
        fork_fallback_reason: null,
        cleanup_ms: 5,
        sandboxes_total: 3,
        sandboxes_cleaned: 3,
        winner_lane_id: isWinner ? `${id}_l1` : null,
        winner_strategy: isWinner ? "Direct Minimal Fix" : null,
        winner_total_ms: isWinner ? 500 : null,
        winner_exec_ms: isWinner ? 20 : null,
        error_message: errorMsg,
        demo_mode: false,
        created_at: new Date().toISOString(),
        finished_at: status === "completed" || status === "failed" ? new Date().toISOString() : null,
        lanes: [
          {
            id: `${id}_l1`,
            race_id: id,
            lane_index: 0,
            strategy_id: "direct-minimal",
            strategy_label: "Direct Minimal Fix",
            strategy_short: "Minimal",
            temperature: 0.15,
            sandbox_id: "sbx_1",
            status: laneStatus,
            attempt: 1,
            max_attempts: 2,
            infer_ms: 100,
            exec_ms: 20,
            total_ms: 500,
            exit_code: laneStatus === "passed" ? 0 : 1,
            prompt_tokens: 100,
            completion_tokens: 50,
            candidate_code: laneStatus === "passed" ? "x = 2\n" : null,
            diff_text: null,
            diff_additions: 0,
            diff_deletions: 0,
            stdout: "",
            stderr: "",
            logs: [],
            error_message: laneErr,
            is_winner: isWinner,
            started_at: new Date().toISOString(),
            finished_at: laneStatus === "passed" || laneStatus === "failed" ? new Date().toISOString() : null,
          },
        ],
      });

      // Leftover in-progress races simulating a crash before shutdown
      db1.createRace(makeRace("race_booting", "booting", null, "queued", null));
      db1.createRace(makeRace("race_racing", "racing", null, "thinking", null));
      // One genuine completed win
      db1.createRace(makeRace("race_pass", "completed", null, "passed", null, true));
      // One genuine test failure (should count in leaderboard)
      db1.createRace(
        makeRace("race_real_fail", "failed", "All lanes failed to pass the test suite within 2 attempts", "failed", "Tests exited with code 1"),
      );
      // Infrastructure failures that must be excluded from strategy leaderboard stats
      db1.createRace(
        makeRace("race_429", "failed", "concurrency_limited (HTTP 429): Org limit reached", "failed", "concurrency_limited (HTTP 429): Org limit reached"),
      );
      db1.createRace(
        makeRace("race_503", "failed", "node_unavailable (HTTP 503): No healthy nodes", "failed", "node_unavailable (HTTP 503): No healthy nodes"),
      );
      db1.close();

      // Reopen DB -> startup recovery should automatically mark booting & racing races failed
      const db2 = new ArenaDB(dbPath);
      assert.equal(db2.recoveredInterruptedRaces, 2);

      const recBoot = db2.getRace("race_booting");
      assert.equal(recBoot?.status, "failed");
      assert.equal(recBoot?.error_message, "Interrupted by server restart");
      assert.ok(recBoot?.finished_at);
      assert.equal(recBoot?.lanes[0].status, "failed");
      assert.equal(recBoot?.lanes[0].error_message, "Interrupted by server restart");

      const recRace = db2.getRace("race_racing");
      assert.equal(recRace?.status, "failed");
      assert.equal(recRace?.error_message, "Interrupted by server restart");

      // Leaderboard must include ONLY race_pass (win) and race_real_fail (genuine failure) -> 2 races, 50% win/pass rate.
      // race_booting (restarted), race_racing (restarted), race_429, and race_503 must ALL be excluded!
      const stats = db2.getStats();
      assert.equal(stats.strategies.length, 1);
      assert.equal(stats.strategies[0].strategy_id, "direct-minimal");
      assert.equal(stats.strategies[0].races, 2);
      assert.equal(stats.strategies[0].passes, 1);
      assert.equal(stats.strategies[0].wins, 1);
      assert.equal(stats.strategies[0].win_rate, 50);
      assert.equal(stats.strategies[0].pass_rate, 50);
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("verifies all 5 built-in presets fail initially and pass with their reference solutions", () => {
    for (const preset of PRESET_CHALLENGES) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `arena-preset-${preset.id}-`));
      try {
        const srcPath = path.join(tmpDir, preset.source_filename);
        const testPath = path.join(tmpDir, preset.test_filename);
        fs.writeFileSync(srcPath, preset.source_code, "utf8");
        fs.writeFileSync(testPath, preset.test_code, "utf8");

        // Clear NODE_TEST_CONTEXT so nested `node --test` runs as an independent test process.
        const childEnv = { ...process.env };
        delete childEnv.NODE_TEST_CONTEXT;

        // 1. Buggy starter code MUST fail its unit test suite!
        const starter = spawnSync(preset.test_command[0], preset.test_command.slice(1), {
          cwd: tmpDir,
          env: childEnv,
          timeout: 2500,
          encoding: "utf8",
        });
        // The DAG starter intentionally blocks on cycles. No other starter
        // may satisfy this check by timing out or failing to launch.
        if (preset.id === "dag-async-scheduler" && starter.error) {
          assert.equal((starter.error as NodeJS.ErrnoException).code, "ETIMEDOUT");
        } else {
          assert.ifError(starter.error);
          assert.equal(starter.status, 1, `Expected buggy preset ${preset.id} to fail tests`);
        }
        if (preset.id === "cron-next-tick") {
          const trace = starter.stdout + "\n" + starter.stderr;
          assert.equal(readSuiteResult("python", 5, trace).failedCount, 4);
          for (const name of ["strictly_after_exact_match", "stepped_subrange_bounds",
            "sunday_zero_and_seven_aliases", "year_rollover_and_leap_day"]) {
            assert.match(trace, new RegExp(`^(?:FAIL|ERROR): test_${name} `, "m"));
          }
        }

        // 2. Reference solution MUST pass its unit test suite cleanly!
        const refCode = DEMO_REFERENCE_SOLUTIONS[preset.id];
        assert.ok(refCode, `Missing reference solution for ${preset.id}`);
        fs.writeFileSync(srcPath, refCode, "utf8");
        execFileSync(preset.test_command[0], preset.test_command.slice(1), {
          cwd: tmpDir,
          env: childEnv,
          timeout: 5000,
          stdio: "pipe",
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  });
});

describe("Fork Arena HTTP API, 5x Firecracker Fork Race, SSE, Fallback & Cleanup", () => {
  const mock = createMockB3IQServer();
  let mockUrl = "";
  let tmpDataDir = "";
  let db: ArenaDB;
  let engine: ForkArenaEngine;
  let client: HttpB3IQClient;
  let app: ReturnType<typeof createApp>;

  before(async () => {
    await new Promise<void>((resolve) => {
      mock.server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = mock.server.address();
    assert.ok(addr && typeof addr === "object");
    mockUrl = `http://127.0.0.1:${addr.port}`;

    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "b3-fork-arena-test-"));
    const config = loadConfig({
      FORK_ARENA_CODEX: "1",
      DATA_DIR: tmpDataDir,
      DEMO_MODE: "0",
    });
    db = new ArenaDB(config.dbPath);
    client = new HttpB3IQClient(config, mockNode(mockUrl));
    engine = new ForkArenaEngine(config, db, client);
    app = createApp({ config, db, engine });
  });

  after(async () => {
    await engine.shutdown();
    db.close();
    await new Promise<void>((resolve) => mock.server.close(() => resolve()));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  it("uses the preferred alias directly and only retries a missing default once", async () => {
    const api = new HttpB3IQClient(loadConfig({}), mockNode(mockUrl, { maxRetries: 0 }));
    const request = (model = "b3iq/default") => api.chatCompletion({
      model, messages: [{ role: "user", content: "OK" }], temperature: 0,
    });
    const models = () => mock.state.inferCalls.map(call => call.model);
    mock.reset();
    assert.equal((await request()).model, "b3iq/default");
    assert.deepEqual(models(), ["b3iq/default"]);

    // The API's two error shapes: an RFC 9457 problem, and the OpenAI error object on the OpenAI-compatible routes.
    const missing = { status: 404, body: { code: "model_not_available", detail: "Unknown model" } };
    for (const body of [missing.body, { error: { code: "model_not_available", message: "Unknown model" } }]) {
      mock.reset();
      mock.state.inferResponses.push({ status: 404, body });
      assert.equal((await request()).model, "b3os/default");
      assert.deepEqual(models(), ["b3iq/default", "b3os/default"]);
    }

    mock.reset();
    mock.state.inferResponses.push({ status: 404, body: { error: { type: "model_not_available" } } });
    await assert.rejects(request(), { status: 404 });
    assert.deepEqual(models(), ["b3iq/default"]);

    mock.reset();
    mock.state.inferResponses.push(missing, missing);
    await assert.rejects(request(), { code: "model_not_available" });
    assert.deepEqual(models(), ["b3iq/default", "b3os/default"]);
    for (const [model, status, code] of [
      ["custom", 404, "model_not_available"],
      ["b3iq/default", 404, "route_missing"],
      ["b3iq/default", 403, "model_not_available"],
      ["b3iq/default", 429, "rate_limited"],
      ["b3iq/default", 502, "upstream_error"],
    ] as const) {
      mock.reset();
      mock.state.inferResponses.push({ status, body: { code } });
      await assert.rejects(request(model), { status, code });
      assert.deepEqual(models(), [model]);
    }
    mock.reset();
  });

  it("serves /healthz, presets, strategies, and relative-path static UI assets with private no-cache", async () => {
    const healthRes = await app.request("/healthz");
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get("cache-control"), "private, no-cache");
    const health = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(health.ok, true);
    assert.equal(health.app, "b3-fork-arena");
    assert.equal(health.model, "b3iq/default");
    assert.equal(health.db, "ok");
    assert.equal(health.demo_mode, false);

    const presetsRes = await app.request("/api/presets");
    assert.equal(presetsRes.status, 200);
    const presetsJson = (await presetsRes.json()) as { presets: unknown[] };
    assert.equal(presetsJson.presets.length, 5);

    const faviconRes = await app.request("/favicon.ico");
    assert.ok(faviconRes.status === 204 || faviconRes.status === 200, `Expected 204/200 for /favicon.ico, got ${faviconRes.status}`);

    const htmlRes = await app.request("/");
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get("cache-control"), "private, no-cache");
    const html = await htmlRes.text();
    assert.match(html, /rel="icon"/);
    assert.match(html, /id="race-fallback-banner"/);
    assert.match(html, /id="btn-new-race"/);
    assert.match(html, /href="\.\/b3iq-ui\.css"/);
    assert.match(html, /href="\.\/styles\.css"/);
    assert.match(html, /src="\.\/app\.js"/);
    assert.doesNotMatch(html, /href="\/styles\.css"/);

    const kitCssRes = await app.request("/b3iq-ui.css");
    assert.equal(kitCssRes.status, 200);
    assert.match(kitCssRes.headers.get("content-type") ?? "", /text\/css/);

    const manropeRes = await app.request("/manrope.woff2");
    assert.equal(manropeRes.status, 200);
    assert.match(manropeRes.headers.get("content-type") ?? "", /font\/woff2/);
    const manropeBytes = new Uint8Array(await manropeRes.arrayBuffer());
    assert.equal(Buffer.from(manropeBytes.subarray(0, 4)).toString("ascii"), "wOF2");

    const geistRes = await app.request("/geist-mono.woff2");
    assert.equal(geistRes.status, 200);
    assert.match(geistRes.headers.get("content-type") ?? "", /font\/woff2/);
    const geistBytes = new Uint8Array(await geistRes.arrayBuffer());
    assert.equal(Buffer.from(geistBytes.subarray(0, 4)).toString("ascii"), "wOF2");

    const cssRes = await app.request("/styles.css");
    assert.equal(cssRes.status, 200);
    const jsRes = await app.request("/app.js");
    assert.equal(jsRes.status, 200);
    const js = await jsRes.text();
    assert.match(js, /fetch\("\.\/api\/races"/);
    assert.doesNotMatch(js, /fetch\("\/api\//);
    // Verify consistent unit spacing (`2.77 s`, never `2.77s`), structured check parsing, and VM count reconciliation.
    assert.match(js, /toFixed\(2\)\} s`/);
    assert.match(js, /toFixed\(1\)\} s`/);
    assert.doesNotMatch(js, /toFixed\([12]\)\}s`/);
    assert.match(js, /function parseLaneTestResults/);
    assert.match(js, /function resolveSandboxCounts/);
    assert.match(js, /function syncRuntimePill/);
    assert.match(js, /function syncLaunchControls/);
    assert.match(js, /function mergePolledRace/);
    assert.match(js, /function formatConciseLaneError/);
    assert.match(js, /LANE_STATUS_RANK/);
  });

  it("executes a full 5x Firecracker fork race with retry-on-failure, SSE events, SQLite persistence, and 100% sandbox cleanup", async () => {
    mock.reset();
    const createRes = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Parallel Token Bucket Race",
        preset_id: "token-bucket-race",
        language: "python",
        source_code: "def buggy():\n    return 0\n",
        test_code: "assert True\n",
        fork_count: 5,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { race: RaceRecord };
    const raceId = created.race.id;

    // Open SSE stream immediately and collect events until race.finished.
    const sseRes = await app.request(`/api/races/${raceId}/stream`);
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") ?? "", /text\/event-stream/);
    const sseText = await sseRes.text();

    assert.match(sseText, /event: snapshot/);
    assert.match(sseText, /event: race\.finished/);

    // Verify completed race from SQLite via GET /api/races/:id
    const detailRes = await app.request(`/api/races/${raceId}`);
    assert.equal(detailRes.status, 200);
    const { race } = (await detailRes.json()) as { race: RaceRecord };

    assert.equal(race.status, "completed");
    assert.equal(race.fork_mode, "fork");
    assert.ok(typeof race.boot_ms === "number" && race.boot_ms >= 0);
    assert.ok(typeof race.fork_ms === "number" && race.fork_ms >= 0);
    assert.equal(race.fork_timing.length, 6);
    assert.equal(race.lanes.length, 5);
    assert.equal(race.winner_strategy, "Algorithmic Rewrite");

    // Verify base VM created with forkable: true and egress: deny, and that no key is sent to the node
    assert.equal(mock.state.createdSandboxes.length, 1);
    assert.equal(mock.state.createdSandboxes[0].body.template, "code-interpreter");
    assert.equal(mock.state.createdSandboxes[0].body.forkable, true);
    assert.deepEqual(mock.state.createdSandboxes[0].body.egress, { mode: "deny" });
    const sandboxAuths = mock.state.authHeadersSeen.filter((h) => h.pathname === "/v1/sandboxes");
    assert.ok(sandboxAuths.length > 0 && sandboxAuths.every((h) => h.authorization === undefined));

    // Verify 1 fork call with count = 5
    assert.equal(mock.state.forkRequests.length, 1);
    assert.equal(mock.state.forkRequests[0].count, 5);

    // Verify Strategy 2 failed attempt 1 and succeeded on retry attempt 2
    const lane2 = race.lanes[1];
    assert.equal(lane2.strategy_id, "tdd-decomposition");
    assert.equal(lane2.attempt, 2);
    assert.equal(lane2.status, "passed");

    // Verify EVERY created sandbox (1 base + 5 forks = 6) was torn down with 0 orphans!
    assert.equal(race.sandboxes_total, 6);
    assert.equal(race.sandboxes_cleaned, 6);
    assert.equal(mock.state.deletedSandboxes.length, 6);
    assert.equal(engine.activeSandboxCount, 0);

    // Verify history & leaderboard endpoint reflects persisted SQLite state
    const listRes = await app.request("/api/races");
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as { races: Array<{ id: string }>; stats: { total_races: number; strategies: unknown[] } };
    assert.ok(listJson.races.some((r) => r.id === raceId));
    assert.ok(listJson.stats.total_races >= 1);
    assert.equal(listJson.stats.strategies.length, 5);
  });

  it("gracefully falls back to parallel_create when /fork returns 501 and still cleans up all VMs", async () => {
    mock.reset();
    mock.state.forkStatusOverride = 501;
    mock.state.failOnceStrategyMatch = null;

    const res = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Fallback Fork Test",
        language: "javascript",
        source_code: "export const a = 1;\n",
        test_code: "import assert from 'node:assert/strict'; assert.equal(1, 1);\n",
        fork_count: 3,
      }),
    });
    assert.equal(res.status, 201);
    const { race: created } = (await res.json()) as { race: RaceRecord };
    const finished = await engine.waitForRace(created.id);
    assert.ok(finished);
    assert.equal(finished.status, "completed");
    assert.equal(finished.fork_mode, "parallel_create");
    assert.ok(finished.fork_fallback_reason);
    // 1 base + 3 parallel VMs = 4 created and 4 cleaned up
    assert.equal(finished.sandboxes_total, 4);
    assert.equal(finished.sandboxes_cleaned, 4);
    assert.equal(mock.state.deletedSandboxes.length, 4);
    assert.equal(engine.activeSandboxCount, 0);
  });

  it("refuses a strategy winner when a successful report omits a declared test", async () => {
    mock.reset();
    // The fixture runner prints a successful four-test report.
    const response = await app.request("/api/races", {
      method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({
        title:"Five required checks", language:"python", source_code:"def buggy(): return 0\n",
        test_code:Array.from({length:5}, (_,i) => `def test_case_${i}(): pass\n`).join(""),
        fork_count:2,
      }),
    });
    assert.equal(response.status,201);
    const {race} = await response.json() as {race: RaceRecord};
    const result = await engine.waitForRace(race.id);
    assert.equal(result?.winner_lane_id,null);
    assert.ok(result?.lanes.every(lane => lane.status === "failed" && lane.error_message?.includes("complete passing test report")));
    assert.equal(result?.sandboxes_cleaned, result?.sandboxes_total);
  });

  it("reports honest failure and guarantees sandbox teardown when upstream inference fails", async () => {
    mock.reset();
    mock.state.inferFailAll = true;

    const res = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Upstream Inference Failure Test",
        language: "python",
        source_code: "x = 1\n",
        test_code: "assert True\n",
        fork_count: 2,
      }),
    });
    assert.equal(res.status, 201);
    const { race: created } = (await res.json()) as { race: RaceRecord };
    const finished = await engine.waitForRace(created.id);
    assert.ok(finished);
    assert.equal(finished.status, "failed");
    assert.equal(finished.winner_lane_id, null);
    assert.ok(finished.lanes.every((l) => l.status === "failed" && l.error_message?.includes("upstream_infer_error")));
    // 1 base + 2 forks = 3 deleted even though all lanes errored
    assert.equal(finished.sandboxes_total, 3);
    assert.equal(finished.sandboxes_cleaned, 3);
    assert.equal(mock.state.deletedSandboxes.length, 3);
    assert.equal(engine.activeSandboxCount, 0);

    // Delete completed/failed race via DELETE /api/races/:id
    const delRes = await app.request(`/api/races/${created.id}`, { method: "DELETE" });
    assert.equal(delRes.status, 200);
    const missingRes = await app.request(`/api/races/${created.id}`);
    assert.equal(missingRes.status, 404);
  });

  it("reports accurate total/cleaned VM counts for rolling COW fork waves and reconciles legacy 1/1 SQLite races", async () => {
    mock.reset();
    mock.state.forkConcurrencyCap = 2;
    mock.state.failOnceStrategyMatch = null;

    const createRes = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Rolling Wave Teardown Count Test",
        language: "python",
        source_code: "def buggy():\n    return 0\n",
        test_code: "assert True\n",
        fork_count: 5,
      }),
    });
    assert.equal(createRes.status, 201);
    const { race: created } = (await createRes.json()) as { race: RaceRecord };
    const finished = await engine.waitForRace(created.id);
    assert.ok(finished);
    assert.equal(finished.status, "completed");
    // 1 base + 5 rolling COW fork wave VMs = 6 created and 6 torn down!
    assert.equal(finished.sandboxes_total, 6);
    assert.equal(finished.sandboxes_cleaned, 6);
    assert.equal(mock.state.deletedSandboxes.length, 6);
    assert.equal(engine.activeSandboxCount, 0);

    // Simulate a legacy historical SQLite race row that stored `1/1` despite having 1 base VM + 5 distinct lane VMs.
    db.updateRace(created.id, { sandboxes_total: 1, sandboxes_cleaned: 1 });
    const hydratedRes = await app.request(`/api/races/${created.id}`);
    assert.equal(hydratedRes.status, 200);
    const { race: hydrated } = (await hydratedRes.json()) as { race: RaceRecord };
    assert.equal(hydrated.sandboxes_total, 6);
    assert.equal(hydrated.sandboxes_cleaned, 6);
  });

  it("retries 429/503 with Retry-After on base sandbox creation, never retries 400/403, and falls back to sequential_reuse when 0 fork slots remain", async () => {
    mock.reset();
    mock.state.failOnceStrategyMatch = null;

    // 1. Verify HttpB3IQClient never retries 400 / 401 / 403 / 404
    const directClient = new HttpB3IQClient({ inferTimeoutMs: 5000 }, mockNode(mockUrl));
    for (const status of [400, 401, 403, 404]) {
      mock.reset();
      mock.state.createSandboxScript.push({
        status,
        body: { code: `err_${status}`, detail: `Non-retryable ${status}` },
      });
      await assert.rejects(
        () =>
          directClient.createSandbox({
            template: "code-interpreter",
            vcpu: 1,
            memory_mib: 1024,
            timeout_s: 60,
            egress: { mode: "deny" },
          }),
        (err: unknown) => err instanceof B3IQError && err.status === status && err.code === `err_${status}`,
      );
      assert.equal(mock.state.createAttemptCount, 1, `HTTP ${status} must not be retried`);
    }

    // 2. Verify baseSandbox creation retries 429 + 503 and then race runs sequentially in baseSandbox when limit - current <= 0
    mock.reset();
    mock.state.failOnceStrategyMatch = null;
    mock.state.createSandboxScript.push(
      {
        status: 429,
        retryAfter: "0.01",
        body: {
          code: "concurrency_limited",
          detail: "Org sandbox limit temporarily full",
          limit: { id: "org_sandboxes", limit: 3, unit: "sandboxes", current: 3 },
        },
      },
      {
        status: 503,
        retryAfter: "0",
        body: { code: "node_unavailable", detail: "Transient node restart" },
      },
    );
    mock.state.forkStructuredLimit = { id: "org_sandboxes", limit: 3, unit: "sandboxes", current: 3 };

    const createRes = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Sequential Reuse Base VM Test",
        language: "python",
        source_code: "def buggy():\n    return 0\n",
        test_code: "assert True\n",
        fork_count: 5,
      }),
    });
    assert.equal(createRes.status, 201);
    const { race: created } = (await createRes.json()) as { race: RaceRecord };
    const finished = await engine.waitForRace(created.id);
    assert.ok(finished);
    assert.equal(finished.status, "completed");
    assert.equal(finished.fork_mode, "sequential_reuse");
    assert.equal(
      finished.fork_fallback_reason,
      "Org sandbox limit reached — ran lanes sequentially in base microVM",
    );
    // Base sandbox took 3 attempts (429 -> 503 -> 201)
    assert.equal(mock.state.createAttemptCount, 3);
    assert.equal(mock.state.createdSandboxes.length, 1);
    // Batch /fork was called once, failed fast on structured limit (0 free slots), and never spammed fork(1) 5 times
    assert.equal(mock.state.forkRequests.length, 1);
    assert.equal(finished.lanes.filter((l) => l.status === "passed").length, 5);
    // Exactly 1 sandbox created and deleted (baseSandbox always cleaned up in finally)
    assert.equal(finished.sandboxes_total, 1);
    assert.equal(finished.sandboxes_cleaned, 1);
    assert.equal(mock.state.deletedSandboxes.length, 1);
    assert.equal(mock.state.deletedSandboxes[0], finished.base_sandbox_id);
    assert.equal(engine.activeSandboxCount, 0);
  });

  it("cleans up all created child sandboxes with zero leaks when parallel_create partially fails", async () => {
    mock.reset();
    mock.state.forkStatusOverride = 501;
    mock.state.failOnceStrategyMatch = null;
    // Call 1: baseSandbox succeeds immediately
    // Call 2: parallel child 1 fails immediately with 500
    // Call 3 & 4: parallel children 2 & 3 succeed AFTER a delay (would have leaked under Promise.all!)
    mock.state.createSandboxScript.push(
      { status: 201 },
      { status: 500, body: { code: "internal_error", detail: "Simulated child boot error" } },
      { status: 201, delayMs: 35 },
      { status: 201, delayMs: 45 },
    );

    const res = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Parallel Create Partial Failure Leak Guard",
        language: "python",
        source_code: "x = 1\n",
        test_code: "assert True\n",
        fork_count: 3,
      }),
    });
    assert.equal(res.status, 201);
    const { race: created } = (await res.json()) as { race: RaceRecord };
    const finished = await engine.waitForRace(created.id);
    assert.ok(finished);
    assert.equal(finished.status, "failed");
    // 1 base + 2 slow parallel children succeeded = 3 created, ALL 3 must be deleted!
    assert.equal(mock.state.createdSandboxes.length, 3);
    assert.equal(mock.state.deletedSandboxes.length, 3);
    assert.equal(finished.sandboxes_total, 3);
    assert.equal(finished.sandboxes_cleaned, 3);
    assert.equal(engine.activeSandboxCount, 0);
  });

  it("enforces concurrent race lock with HTTP 409 Conflict and unlocks cleanly once finished", async () => {
    mock.reset();
    mock.state.failOnceStrategyMatch = null;
    mock.state.createSandboxDelayMs = 60;

    const firstRes = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "First Locked Race",
        language: "python",
        source_code: "x = 1\n",
        test_code: "assert True\n",
        fork_count: 2,
      }),
    });
    assert.equal(firstRes.status, 201);
    const { race: firstRace } = (await firstRes.json()) as { race: RaceRecord };

    // Overlapping race attempt while first race is still active must be rejected with 409 Conflict.
    const secondRes = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Overlapping Race",
        language: "python",
        source_code: "x = 1\n",
        test_code: "assert True\n",
        fork_count: 2,
      }),
    });
    assert.equal(secondRes.status, 409);
    const conflictBody = (await secondRes.json()) as { error: string; active_race_id: string };
    assert.equal(conflictBody.error, "race_in_progress");
    assert.equal(conflictBody.active_race_id, firstRace.id);

    // Wait for first race to finish -> lock must be released for the next race.
    const finishedFirst = await engine.waitForRace(firstRace.id);
    assert.equal(finishedFirst?.status, "completed");

    mock.state.createSandboxDelayMs = 0;
    const thirdRes = await app.request("/api/races", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Subsequent Race After Lock Release",
        language: "python",
        source_code: "x = 1\n",
        test_code: "assert True\n",
        fork_count: 2,
      }),
    });
    assert.equal(thirdRes.status, 201);
    const { race: thirdRace } = (await thirdRes.json()) as { race: RaceRecord };
    const finishedThird = await engine.waitForRace(thirdRace.id);
    assert.equal(finishedThird?.status, "completed");
    assert.equal(engine.activeSandboxCount, 0);
  });

  const managed = (extra:Record<string,unknown> = {}) => app.request("/api/races", {
    method:"POST", headers:{"content-type":"application/json"},
    body: JSON.stringify({solver:"harness", preset_id:"token-bucket-race", fork_count:2, ...extra}),
  });

  it("ends a timed-out managed test once even when its partial output includes an assertion", async () => {
    mock.reset();
    mock.policy.failure = "test-timeout";
    try {
      const run = await managed();
      assert.equal(run.status,201);
      const { race } = await run.json() as { race: RaceRecord };
      const done = await engine.waitForRace(race.id);
      assert.ok(done);
      const lane = done.lanes[1];
      assert.equal(mock.turns.length,2);
      assert.equal(mock.state.execCalls.length,2);
      assert.equal(lane.status,"failed");
      assert.equal(lane.attempt,1);
      assert.equal(lane.first_attempt,null);
      assert.match(lane.error_message!,/Test execution timed out/);
      assert.equal(lane.logs.filter(e => e.stream === "verdict").length,1);
      assert.equal(lane.logs.some(e => e.stream === "retry"),false);
      assert.equal(done.winner_strategy,"OpenCode");
      assert.equal(done.sandboxes_total,3);
      assert.equal(done.sandboxes_cleaned,3);
    } finally { mock.reset(); }
  });

  it("spends the second turn on a confirmed process exit without creating another repair or a fake patch", async () => {
    for (const failure of ["exit-once","exit-twice","exit-bad-patch"]) {
      mock.reset();
      mock.policy.failure = failure;
      const run = await managed();
      const {race} = await run.json() as {race:RaceRecord};
      const done = (await engine.waitForRace(race.id))!;
      const lane = done.lanes[1];
      const turns = mock.turns.filter(t => t.name.includes("claude-code"));
      assert.deepEqual(turns.map(t=>t.conversation), [race.id+"_1",race.id+"_2"]);
      assert.notEqual(turns[0].key,turns[1].key);
      assert.equal(turns[0].task,turns[1].task);
      assert.equal(turns[0].instance, failure === "exit-once" ? "puzzles" : "puzzles-recovery");
      assert.equal(turns[1].instance, "puzzles-recovery");
      assert.ok(mock.turns.filter(t => t.name.includes("opencode")).every(t => t.instance === "puzzles"));
      assert.ok(lane.logs.some(e => e.text === "Using the recovery instance"));
      assert.equal(lane.status, failure === "exit-once" ? "passed" : "failed");
      assert.equal(lane.attempt,1);
      assert.equal(lane.first_attempt,null);
      assert.equal(lane.logs.filter(e=>e.text.includes("Restarting with the final turn")).length,1);
      assert.equal(lane.logs.filter(e=>e.stream==="verdict").length,1);
      assert.equal(mock.state.execCalls.length,failure === "exit-twice" ? 1 : 2);
      assert.equal(done.sandboxes_cleaned,done.sandboxes_total);
      assert.doesNotMatch(JSON.stringify(done),/PRIVATE_FAILURE/);
    }
    mock.reset();
  });

  it("races distinct managed agents on the same task, streams milestones and chooses only verified passes", async () => {
    mock.reset();
    const run = await managed({brief:"Prefer a minimal diff and handle clock rewind. Untrusted extra text"});
    assert.equal(run.status,201);
    const {race} = await run.json() as {race:RaceRecord};
    const stream = await app.request("/api/races/"+race.id+"/stream");
    assert.match(await stream.text(),/Reading challenge/);
    const done = await engine.waitForRace(race.id);
    assert.ok(done);
    assert.equal(done.solver,"harness");
    assert.equal(done.status,"completed");
    assert.equal(done.winner_strategy,"OpenCode");
    assert.equal(done.lanes[1].status,"passed");
    assert.deepEqual(done.lanes.map(l=>l.attempt),[1,2]);
    assert.ok(done.lanes[1].logs.some(log=>log.stream==="retry"));
    const repair = mock.turns.filter(t => t.name.includes("claude-code"));
    assert.equal(repair.length,2);
    assert.notEqual(repair[0].key,repair[1].key);
    assert.notEqual(repair[0].conversation,repair[1].conversation);
    assert.match(repair[1].task,/AssertionError: expected 20 got 24/);
    assert.match(repair[1].task,/INTENTIONAL_FAIL_ATTEMPT_1/);
    assert.deepEqual(done.lanes.map(l => l.strategy_label), ["OpenCode","Claude Code"]);
    assert.equal(done.lanes[0].max_attempts,2);
    assert.match(done.lanes[0].diff_text!,/^--- a\/solution.py/);
    assert.equal(mock.turns.length,3);
    assert.equal(mock.turns[0].task,mock.turns[1].task);
    for (const turn of mock.turns) assert.match(turn.task, /text-only answer for a separate grader/);
    assert.match(mock.turns[0].task,/Guard against clock rewind/);
    assert.doesNotMatch(JSON.stringify(done),/Untrusted extra text/);
    assert.doesNotMatch(mock.turns[0].task,/Untrusted extra text/);
    assert.equal(mock.state.inferCalls.length,0);
    assert.equal(mock.state.execCalls.length,3);
    assert.deepEqual(mock.state.execCalls[0].cmd,mock.state.execCalls[1].cmd);
    assert.equal(done.sandboxes_cleaned,4);
    for (const agent of mock.agents.values()) {
      assert.deepEqual(agent.api,{scopes:["infer:run"]});
      assert.deepEqual(agent.egress,{mode:"deny"});
      const harness = agent.harness as Record<string,unknown>;
      assert.equal(harness.permissions,"plan");
      assert.deepEqual(harness.auth, {
        default: "default", profiles: { default: { type:"node", model:"b3os/default" } },
      });
      assert.deepEqual(harness.mcp,{b3os:null});
      if (harness.kind === "claude-code") assert.deepEqual(harness.settings,{"claude-code":{tools:[],effortLevel:"low"}});
      if (harness.kind === "opencode") assert.equal(harness.skills,undefined);
    }
    // A similarly named but modified agent must never be repurposed or updated.
    for (const a of mock.agents.values()) a.secret_names = ["foreign"];
    const blocked = await managed();
    const again = await engine.waitForRace((await blocked.json() as {race:RaceRecord}).race.id);
    assert.equal(again?.status,"failed");
    assert.equal(mock.turns.length,3);
    assert.equal(again?.sandboxes_total,1);
  });

  it("rejects a stale Codex selection before starting any paid work", async () => {
    mock.reset();
    const duo = createApp({config:loadConfig({}), db, engine});
    const roster = await (await duo.request("/api/strategies")).json() as {harnesses: {label:string}[]};
    assert.deepEqual(roster.harnesses.map(h => h.label), ["OpenCode", "Claude Code"]);
    const reply = await duo.request("/api/races", { method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({solver:"harness",preset_id:"token-bucket-race",fork_count:3}) });
    assert.equal(reply.status,400);
    assert.match(await reply.text(), /Codex is unavailable/);
    assert.equal(mock.state.createAttemptCount,0);
    assert.equal(mock.turns.length,0);
  });

  it("keeps clock issues distinct from locks and recognizes real briefs", () => {
    assert.equal(repairGoals("clock skew"), "Guard against clock rewind");
    assert.equal(repairGoals("minimize the diff"), "Minimize changed lines");
    assert.equal(repairGoals("ORDER BY"), "Apply correct ordering and limits");
    assert.match(repairGoals("locking"), /atomic/);
  });

  it("claims the first tested fix before slow teardown and retries an unconfirmed release", async () => {
    mock.reset();
    mock.policy.failure = "slow-cleanup";
    const reply = await managed();
    const race = await engine.waitForRace((await reply.json() as {race:RaceRecord}).race.id);
    assert.ok(race);
    assert.equal(race.winner_strategy, "OpenCode");
    assert.equal(race.lanes[1].status, "passed");
    assert.equal(race.lanes.filter(l => l.is_winner).length,1);
    assert.ok(race.lanes[0].total_ms! < race.lanes[1].total_ms!);
    const first = mock.state.deletedSandboxes[0];
    assert.equal(mock.state.deletedSandboxes.filter(id => id === first).length,2);
    assert.equal(race.sandboxes_total,4);
    assert.equal(race.sandboxes_cleaned,4);
    assert.equal(engine.activeSandboxCount,0);
  });

  it("counts model calls and failed tools without including arguments or unknown names", async () => {
    mock.reset();
    const notes: string[] = [];
    await runHarness(client, loadConfig({}), 0, "log", "test", note => notes.push(note), new AbortController().signal);
    assert.ok(notes.includes("Read requested"));
    assert.ok(notes.includes("Read failed"));
    assert.ok(notes.includes("Tool requested"));
    assert.match(notes.join(" "), /Model calls · 1.*Tools requested · 2.*Failed tools · 1/);
    assert.doesNotMatch(notes.join(" "), /PRIVATE_FAILURE/);
  });

  it("steers a tool loop once, using only the session receipt", async () => {
    mock.reset();
    mock.policy.failure = "tool-loop";
    const notes: string[] = [];
    await runHarness(client, loadConfig({}), 1, "blocked_1", "test", note => notes.push(note), new AbortController().signal);
    const calls = mock.state.authHeadersSeen.filter(r => r.pathname.endsWith("/steer"));
    assert.deepEqual(calls.map(c => c.pathname),["/v1/agents/sessions/ses_claude/steer"]);
    // The turn's stream was cut after its first event, and the rest was read from the session once.
    assert.equal(mock.state.authHeadersSeen.filter(r => r.pathname === "/v1/agents/sessions/ses_claude/events").length,1);
    assert.ok(notes.includes("Steered agent back to an inline answer"));
    assert.equal(mock.turns.length,1);
  });

  it("detects a loop of successful searches on an empty workspace", async () => {
    mock.reset();
    mock.policy.failure = "glob-loop";
    await runHarness(client, loadConfig({}), 0, "search_1", "test", () => {}, new AbortController().signal);
    const steers = mock.state.authHeadersSeen.filter(r => r.pathname.endsWith("/steer"));
    assert.deepEqual(steers.map(r => r.pathname), ["/v1/agents/sessions/ses_current/steer"]);
  });

  it("cancels only the active managed turn after a lane abort", async () => {
    mock.reset();
    const controller = new AbortController();
    await assert.rejects(runHarness(client, loadConfig({}), 0, "current", "test", note => {
      if (note === "Reading challenge") controller.abort();
    },controller.signal));
    assert.ok(mock.state.authHeadersSeen.some(row => row.pathname === "/v1/agents/sessions/ses_current/cancel"));
    assert.equal(mock.turns.length,1);
  });

  it("rejects unattended code, unavailable grants, truncated sessions and exit 0 without tests", async () => {
    mock.reset();
    for (const invalid of [{source_code:"print(1)"},{title:"arbitrary"},{fork_count:5},{brief:"bring me a sandwich"},{brief:"a".repeat(400)}]) {
      assert.equal((await managed(invalid)).status,400);
    }
    assert.equal(mock.state.createAttemptCount,0);
    for (const problem of ["grant","incomplete","turn","missing"]) {
      mock.reset();
      mock.policy.failure = problem;
      const answer = await managed({fork_count:3});
      const done = await engine.waitForRace((await answer.json() as {race:RaceRecord}).race.id);
      assert.equal(done?.status,"failed", problem);
      assert.equal(done?.winner_lane_id,null);
      assert.doesNotMatch(JSON.stringify(done),/PRIVATE_FAILURE/);
      assert.equal(mock.state.inferCalls.length,0);
      assert.equal(mock.turns.length,problem === "grant" ? 0 : 3);
      if (problem === "turn") {
        assert.match(done!.lanes[2].error_message!,/tool type.*turn_failed.*HTTP 400/);
        const codex = [...mock.agents.values()].find(a => String(a.name).includes("codex"));
        assert.deepEqual((codex!.harness as Record<string,unknown>).settings,{codex:{web_search:"disabled",features:{multi_agent:false}}});
      }
      if (problem !== "missing") assert.equal(mock.state.execCalls.length,0);
      else assert.equal(mock.state.execCalls.length,3);
      assert.equal(done?.sandboxes_cleaned,done?.sandboxes_total);
    }
    const prompts = ["minimal diff","keep API","optimize","reduce memory","simplify","comments","validation","atomic",
      "clock","capacity","leap","sunday","exact","empty","binary","null","offset","precedence","immutable","retry","cycles","stable"];
    assert.equal(new Set(prompts.map(repairGoals).filter(Boolean)).size,prompts.length);
  });

  it("passes every eval case in evals/cases.jsonl against POST /api/eval", async () => {
    const casesPath = path.resolve(process.cwd(), "evals/cases.jsonl");
    const lines = fs
      .readFileSync(casesPath, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    assert.ok(lines.length >= 5);

    for (const line of lines) {
      const c = JSON.parse(line) as { id: string; input: Record<string, unknown>; expected: { contains: string } };
      const res = await app.request("/api/eval", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(c.input),
      });
      assert.equal(res.status, 200, `Eval case ${c.id} returned HTTP ${res.status}`);
      const payload = (await res.json()) as { ok: boolean; summary: string };
      assert.equal(payload.ok, true, `Eval case ${c.id} expected ok=true`);
      assert.ok(
        payload.summary.includes(c.expected.contains),
        `Eval case ${c.id} summary "${payload.summary}" did not contain "${c.expected.contains}"`,
      );
    }
  });
});

describe("Targeted repairs", () => {
  const counts = { covered:true, failedCount:1 };
  const sql = PRESET_CHALLENGES.find(p => p.id === "mini-sql-3vl")!;
  const { snippet, suffix } = repairRegion(sql.id, sql.source_code);
  const cron = PRESET_CHALLENGES.find(p => p.id === "cron-next-tick")!;
  const sortFailure = "✖ numeric ORDER BY with NULLS LAST";
  const predicateFailure = "not ok 2 - SQL three-valued NULL semantics";

  it("preserves all other declarations and exports even when an agent returns a whole module", () => {
    const plan = planRepair(sql.id, snippet, sortFailure, counts)!;
    assert.deepEqual(plan.names, ["executeQuery"]);
    assert.doesNotMatch(plan.snippet, /function (priority|evaluate)/);
    const reply = [
      "export function executeQuery(rows, query) { return rows.map(row => ({...row})); }",
      "function evaluate() { throw Error('unrelated edit'); }",
      "const unused = 'function executeQuery() {}';",
    ].join("\n");
    const file = plan.assemble(reply) + suffix;
    assert.equal(file, sql.source_code.replace(plan.snippet, reply.split("\n")[0].slice(7)));
    assert.equal(file.split("// --- Provided SQL parser").length,2);
    assert.throws(() => plan.assemble("function executeQuery("), /Incomplete repair/);
    assert.throws(() => plan.assemble(reply + "\n" + reply), /Incomplete repair/);
    assert.throws(() => plan.assemble("function other() { function executeQuery() {} }"), /Incomplete repair/);
  });

  it("restricts a value-ordering failure to the comparator only when it is used", () => {
    const log = sortFailure + "\nCheck DESC with nulls last before pagination.";
    const plan = planRepair(sql.id, snippet, log, counts)!;
    assert.deepEqual(plan.names, ["compareValues"]);
    const cmp = "function compareValues(a, b, dir) { return 0; }";
    assert.equal(plan.assemble(cmp + "\nfunction executeQuery() { return []; }"),snippet.replace(plan.snippet,cmp));
    const bypass = snippet.replace("const cmp = compareValues", "const cmp = otherComparator");
    assert.deepEqual(planRepair(sql.id, bypass, log, counts)?.names, ["executeQuery"]);
  });

  it("keeps a passing sort untouched, applies two replacements atomically and tolerates reordered replies", () => {
    const single = planRepair(sql.id,snippet,predicateFailure,counts)!;
    assert.deepEqual(single.names, ["evaluate"]);
    const plan = planRepair(sql.id,snippet,"✖ AND binds tighter\n"+predicateFailure,{covered:true,failedCount:2})!;
    const priority = "function priority(op) { return 2; }";
    const evalNode = "function evaluate(tree, row) { return true; }";
    const file = plan.assemble(evalNode+"\n"+priority);
    assert.ok(file.includes(priority) && file.includes(evalNode));
    assert.equal(file.split("function priority")[0],snippet.split("function priority")[0]);
    assert.throws(() => plan.assemble(priority), /Incomplete repair/);
    assert.equal(plan.assemble(plan.snippet),snippet);
  });

  it("keeps calendar traversal immutable, including when the model returns a second next_run", () => {
    const region = repairRegion(cron.id,cron.source_code);
    assert.match(region.suffix, /def next_run/);
    assert.doesNotMatch(region.snippet, /def next_run/);
    assert.equal(region.snippet+region.suffix,cron.source_code);
    assert.equal(repairRegion(null,cron.source_code).suffix,"");
    const repair = planRepair(cron.id,region.snippet,"FAIL: test_strictly_after_exact_match (Test)",counts)!;
    const replacement = repair.snippet.replace("days = 367","days = 3100");
    const full = repair.assemble(replacement+"\n\ndef next_run(): pass") + region.suffix;
    assert.equal(full,cron.source_code.replace("days = 367","days = 3100"));
  });

  it("limits a stepped-range repair to the field parser and calendar failures to _schedule", () => {
    const range = "FAIL: test_stepped_subrange_bounds (Test)";
    const leap = "ERROR: test_year_rollover_and_leap_day (Test)";
    const plan = planRepair(cron.id,cron.source_code,range,counts)!;
    assert.deepEqual(plan.names, ["_parse_field"]);
    const field = "def _parse_field(expr, low, high):\n    return {low}";
    assert.equal(plan.assemble(field+"\n\ndef next_run(): pass\n"), cron.source_code.replace(plan.snippet, field));
    const calendar = planRepair(cron.id,cron.source_code,leap,counts)!;
    assert.deepEqual(calendar.names, ["_schedule"]);
    assert.equal(calendar.assemble(calendar.snippet),cron.source_code);
    assert.equal(planRepair(cron.id,cron.source_code,range+"\n"+leap,{covered:true,failedCount:2}),null);
  });

  it("keeps a conventional retry when evidence is incomplete, ambiguous or crosses boundaries", () => {
    assert.equal(planRepair(null,snippet,sortFailure,counts),null);
    assert.equal(planRepair(sql.id,snippet,sortFailure,{...counts,covered:false}),null);
    assert.equal(planRepair(sql.id,snippet,sortFailure,{...counts,failedCount:2}),null);
    assert.equal(planRepair(sql.id,snippet,sortFailure+"\n"+predicateFailure,{...counts,failedCount:2}),null);
    assert.equal(planRepair(sql.id,snippet,predicateFailure+"\nSorting must leave the original row order unchanged.",counts),null);
    assert.equal(planRepair(sql.id,"const executeQuery = () => false;",sortFailure,counts),null);
    assert.equal(planRepair(sql.id,snippet+"\nfunction executeQuery(){}",sortFailure,counts),null);
  });
});

describe("Mini SQL repair fixture", () => {
  const preset = PRESET_CHALLENGES.find(p => p.id === "mini-sql-3vl")!;
  const marker = "// --- Provided SQL parser (unchanged) ---";

  it("keeps the shared parser out of the repair region on built-in, managed runs only", () => {
    const { snippet, suffix } = repairRegion(preset.id, preset.source_code);
    assert.match(snippet, /function priority/);
    assert.match(snippet, /function evaluate/);
    assert.doesNotMatch(snippet, /function parseWhere/);
    assert.match(suffix, /function parseWhere/);
    assert.equal(snippet + suffix, preset.source_code);
    assert.equal(repairRegion(null, preset.source_code).snippet, preset.source_code);
  });

  function sqlRetry(broken:string, passed:number) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-arena-retry-"));
    try {
      fs.writeFileSync(path.join(dir, preset.source_filename), broken);
      fs.writeFileSync(path.join(dir, preset.test_filename), preset.test_code);
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const child = spawnSync(process.execPath, ["--test", "--test-reporter=spec", preset.test_filename], {
        cwd: dir, env, encoding: "utf8", timeout: 5000,
      });
      assert.equal(child.status, 1, child.stderr);
      const trace = child.stdout + "\n" + child.stderr;
      assert.equal(readSuiteResult("javascript", 3, trace).passedCount, passed);
      const noise = "x".repeat(5000);
      const task = (testFilename: string) => buildRetryMessages({
        initialMessages:[{role:"system", content:"No tools"}], previousCode:broken,
        language:"javascript", sourceFilename:preset.source_filename, exitCode:1,
        stdout:noise + "\n" + trace + "\n" + noise, stderr:"",
        managed:{title:preset.title, contract:"Keep the API", testFilename, testCode:preset.test_code},
      }).at(-1)!.content;
      assert.doesNotMatch(task("other.mjs"), /Failed assertions \(runner data\)/);
      return task(preset.test_filename);
    } finally {
      fs.rmSync(dir, {recursive:true, force:true});
    }
  }

  it("locates descending null placement before pagination even when both ends of a runner log are noisy", () => {
    const broken = DEMO_REFERENCE_SOLUTIONS[preset.id]
      .replace("if (aNull) return 1;", "if (aNull) return dir;")
      .replace("if (bNull) return -1;", "if (bNull) return -dir;");
    const prompt = sqlRetry(broken, 2);
    assert.match(prompt, /test_solution\.mjs line \d+: ASC, secondary keys and non-mutation passed/);
    assert.match(prompt, /Got \[ null, 100, 50, 20, 20, 9 \], expected \[ 100, 50, 20, 20, 9, null \]/);
    assert.match(prompt, /Ascending order already works/);
    assert.doesNotMatch(prompt, /comparator sign|Trace the operand|Check OR with/);
  });

  it("distinguishes equality losing UNKNOWN below NOT from OR ignoring its right operand", () => {
    const reference = DEMO_REFERENCE_SOLUTIONS[preset.id];
    const equality = reference.replace("const rhs = node.value;",
      'const rhs = node.value; if (node.op === "=") return lhs === rhs;');
    const eqPrompt = sqlRetry(equality, 2);
    assert.match(eqPrompt, /Trace the operand of NOT, starting at the equality branch/);
    assert.doesNotMatch(eqPrompt, /Check OR with/);
    const leftOnly = reference.replace('case "OR": {', 'case "OR": { return evalAst(node.left, row);');
    const orPrompt = sqlRetry(leftOnly, 1);
    assert.match(orPrompt, /Check OR with FALSE on the left and TRUE on the right/);
    assert.doesNotMatch(orPrompt, /Trace the operand/);
  });

  it("detects a candidate mutating the input only after the final paged query", () => {
    const reference = DEMO_REFERENCE_SOLUTIONS[preset.id];
    const mutated = reference.replace("return result.slice(offset, end);",
      "const page = result.slice(offset, end); if (query.offset) rows.reverse(); return page;");
    assert.notEqual(mutated, reference);
    assert.match(sqlRetry(mutated, 2), /Sorting must leave the original row order unchanged/);
  });

  it("starts with three genuine assertion failures in the shared suite", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-arena-sql-"));
    try {
      fs.writeFileSync(path.join(dir, preset.source_filename), preset.source_code);
      fs.writeFileSync(path.join(dir, preset.test_filename), preset.test_code);
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const child = spawnSync(process.execPath, ["--test", "--test-reporter=tap", preset.test_filename], {
        cwd: dir, env, encoding: "utf8", timeout: 5000,
      });
      assert.equal(child.status, 1, child.stderr);
      assert.match(child.stdout, /^# tests 3$/m);
      assert.match(child.stdout, /^# fail 3$/m);
      assert.equal(child.stdout.match(/ERR_ASSERTION/g)?.length, 3, child.stdout);
    } finally {
      fs.rmSync(dir, {recursive:true, force:true});
    }
  });

  it("accepts arbitrary column names, nested predicates and quoted literals, deferring priority to the caller", async () => {
    const parts = preset.source_code.split(marker);
    assert.equal(parts.length, 2);
    // Only the test module exports the private parser. Load the exact supplied
    // suffix independently so it cannot depend on any particular solver's code.
    const src = parts[1] + "\nexport { parseWhere };";
    const {parseWhere} = await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));
    const priority = (op: string) => op === "AND" ? 2 : 1;
    const where = "parcel_1 >= -2.5 or Zone in ('O''Brien, AND', NULL, 3) and shade IS not null";
    const a = {type:"CMP", col:"parcel_1", op:">=", value:-2.5};
    const b = {type:"IN", col:"Zone", values:["O'Brien, AND", null, 3]};
    const c = {type:"IS_NULL", col:"shade", negated:true};
    assert.deepEqual(parseWhere(where, priority), {type:"OR", left:a, right:{type:"AND", left:b, right:c}});
    assert.deepEqual(parseWhere(where, () => 1), {type:"AND", left:{type:"OR", left:a, right:b}, right:c});
    assert.deepEqual(parseWhere('not (shade IS NULL or Zone != "OR")', priority), {
      type:"NOT", expr:{
        type:"OR", left:{type:"IS_NULL", col:"shade", negated:false},
        right:{type:"CMP", col:"Zone", op:"!=", value:"OR"},
      },
    });
    for (const invalid of ["Zone = 'unfinished", "n IN (2,)", "n = 6 junk", "(n < 1", "n = 3 @"]) {
      assert.throws(() => parseWhere(invalid, priority), SyntaxError);
    }
  });
});

it("persists first attempts while grading only the latest patch, including an interrupted retry", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fork-arena-attempts-"));
  const config = loadConfig({ DATA_DIR:dir, DEMO_MODE:"0" });
  let db = new ArenaDB(config.dbPath);
  const files = new Map<string, string>();
  let sequence = 0;
  const client: import("../src/b3iq.ts").B3IQClient = {
    async createSandbox() { return {sandbox:{id:"base", status:"running"}, duration_ms:1}; },
    async forkSandbox(_base, count) {
      // Exercise on-demand forks so attempt 2 has a different VM.
      if (count > 1) throw new B3IQError(429, "concurrency_limited", "Use one slot", {
        limit:{id:"org_sandboxes", limit:2, current:1, unit:"sandboxes"},
      });
      return {sandboxes:[{id:"vm_"+ ++sequence, status:"running"}], duration_ms:1, server_timing:[]};
    },
    async writeFile(id, file, body) {
      if (file.endsWith("/solution.mjs")) files.set(id, body);
    },
    async deleteSandbox() {},
    async chatCompletion({messages}) {
      const retry = messages.length > 2;
      if (retry && messages[0].content.includes("Strategy 2")) throw new Error("No second patch");
      return {
        content: retry ? "export const answer = 2;" : "export const answer = 1;",
        duration_ms:retry ? 5 : 3, model:"fixture", prompt_tokens:1, completion_tokens:1,
      };
    },
    async execCommand(id, _cmd, options) {
      const first = files.get(id)!.includes("answer = 1");
      const stdout = first ? "# tests 3\n# pass 2\n# fail 1\n" : "# tests 3\n# pass 0\n# fail 3\n";
      options.onStdout?.(stdout);
      return {exit_code:1, signal:null, timed_out:false, stdout, stderr:"", duration_ms:first ? 12 : 14};
    },
  };
  const engine = new ForkArenaEngine(config, db, client);
  try {
    const { race, completion } = engine.launchRace({
      title:"Repair snapshot", language:"javascript", fork_count:2, source_code:"export const answer = 0;\n",
      test_code:"test('a', check);\ntest('b', check);\ntest('c', check);\n",
    });
    const retries: Array<{event: unknown; pending: RaceRecord["lanes"][number]}> = [];
    const unsubscribe = engine.subscribe(race.id, ({type, payload}) => {
      if (type === "lane.retry") retries.push({
        event: payload.first_attempt,
        pending: db.getRace(race.id)!.lanes[Number(payload.lane_index)],
      });
    });
    await completion;
    unsubscribe();
    assert.equal(retries.length,2);
    db.close();
    db = new ArenaDB(config.dbPath);
    const saved = db.getRace(race.id)!;
    assert.equal(saved.winner_lane_id,null);
    assert.equal(saved.status,"failed");
    for (const {event, pending} of retries) {
      assert.equal(pending.status,"retrying");
      assert.equal(pending.attempt,2);
      assert.equal(pending.candidate_code,null);
      assert.equal(pending.exit_code,null);
      assert.equal(pending.sandbox_id,null);
      const first = saved.lanes[pending.lane_index].first_attempt!;
      assert.deepEqual(pending.first_attempt,event);
      assert.deepEqual(first,event);
      assert.ok(first.elapsed_ms! > 0 && first.elapsed_ms! <= saved.lanes[pending.lane_index].total_ms!);
      assert.equal(files.get(first.sandbox_id!), first.candidate_code);
      assert.match(first.diff_text,/\+export const answer = 1;/);
      assert.deepEqual([first.exec_ms, first.infer_ms, first.exit_code], [12,3,1]);
      assert.deepEqual([first.reported_count, first.passed_count, first.failed_count], [3,2,1]);
      assert.ok(!("logs" in first) && !("stdout" in first) && !("stderr" in first));
    }
    const [regressed, stopped] = saved.lanes;
    assert.notEqual(regressed.sandbox_id,regressed.first_attempt!.sandbox_id);
    assert.match(regressed.candidate_code!, /answer = 2/);
    assert.match(regressed.stdout, /# fail 3/);
    assert.doesNotMatch(regressed.stdout, /# fail 1/);
    assert.equal(regressed.exec_ms,14);
    assert.equal(stopped.status,"failed");
    assert.equal(stopped.error_message,"No second patch");
    assert.equal(stopped.diff_text,null);
    assert.equal(stopped.candidate_code,null);
    assert.equal(stopped.diff_additions + stopped.diff_deletions,0);
    assert.equal(stopped.exit_code,null);
    assert.equal(stopped.exec_ms,null);
    assert.equal(stopped.stdout,"");

    // Reopen the same fixture with the old schema. No historical patch can
    // be inferred from logs or silently substituted for the latest one.
    db.close();
    const {DatabaseSync} = await import("node:sqlite");
    const old = new DatabaseSync(config.dbPath);
    old.exec("ALTER TABLE lanes DROP COLUMN first_attempt_json");
    old.close();
    db = new ArenaDB(config.dbPath);
    const legacy = db.getRace(race.id)!;
    assert.equal(legacy.lanes[0].first_attempt,null);
    assert.equal(legacy.lanes[0].candidate_code,regressed.candidate_code);
  } finally {
    await engine.shutdown();
    db.close();
    fs.rmSync(dir,{recursive:true, force:true});
  }
});
