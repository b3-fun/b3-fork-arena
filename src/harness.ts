import { createHash, randomUUID } from "node:crypto";
import type { ChatCompletionResult } from "./b3iq.ts";
import { nodeModel, type AppConfig } from "./config.ts";
import type { SolverStrategy } from "./types.ts";

export const RACERS = [
  { kind: "opencode", label: "OpenCode" },
  { kind: "claude-code", label: "Claude Code" },
  { kind: "codex", label: "Codex", experimental: true },
] as const;

// Untrusted briefs never reach a managed instance. Translate them to a small
// vocabulary of repair constraints, also shown to the user before launch.
export const GOALS = [
  ["minimi[sz]|minimal|small|surgical|fewest|tiny|least|narrow", "Minimize changed lines"],
  ["\\bapi\\b|public|signature|interface|compatib|exports", "Preserve the public API"],
  ["fast|speed|performance|efficient|optim|latency|complexity|scal|large", "Remove performance bottlenecks"],
  ["memory|allocat|space|overhead", "Limit memory allocations"],
  ["readab|clean|refactor|simpl|maintain", "Favor readable helpers"],
  ["comment|explain|document", "Explain invariants with short code comments"],
  ["validat|invalid|malformed|errors?|reject|exception", "Validate bad inputs explicitly"],
  ["concurr|thread|\\blocks?\\b|\\blocking\\b|atomic|parallel|\\brace\\b|burst", "Enforce atomic updates and concurrency limits"],
  ["skew|clock|rewind|monotonic|backward", "Guard against clock rewind"],
  ["capacity|clamp|refill|oversub|tokens?", "Clamp refills and enforce capacity"],
  ["rollover|leap|calendar|dates?|years?", "Check leap days and year rollover"],
  ["sunday|week|cron|step|range", "Respect step ranges and Sunday aliases"],
  ["exact|strict|next match", "Respect strict comparison boundaries"],
  ["edge|boundar|corner|empty|touch|zero", "Handle empty input and touching boundaries"],
  ["binary|bisect|log n|dynamic programming|overlap|optimal", "Use binary search and dynamic programming for intervals"],
  ["null|three.valued|unknown truth", "Preserve SQL three-valued logic"],
  ["sort|order(?:ing|ed|\\s+by)|offset|pag(in|e)|limit", "Apply correct ordering and limits"],
  ["precedence|binding|parenthes|pars", "Respect operator precedence and parentheses"],
  ["mutat|immutable|side effect", "Avoid mutating inputs"],
  ["retries|retry|transient|flaky", "Retry transient failures within the allowed budget"],
  ["cycle|cyclic|dependenc|deadlock|topolog|dag", "Detect cycles and preserve dependency order"],
  ["determin|stable|ties", "Make tie breaking deterministic"],
  ["fix|repair|pass|debug|solve|correct", "Fix the failing checks"],
] as const;

export function repairGoals(brief: string): string {
  return GOALS.filter(([pattern]) => new RegExp(pattern, "i").test(brief)).slice(0, 4).map(([, goal]) => goal).join(". ");
}

const instructions = "You solve coding puzzles in read-only mode. No tools, no file writes and no network. Reason directly from the given source and tests. Return the complete corrected source inside one fenced code block, no commentary. Never change tests or bypass the test runner.";

export function harnessStrategies(count: number): SolverStrategy[] {
  return RACERS.slice(0, count).map(({kind, label}, lane_index) => ({
    id: "harness:"+kind, lane_index, label, short_label: label, temperature: 0,
    summary: "B3IQ managed coding harness", system_prompt: instructions,
  }));
}

type Log = (message: string) => void;
type Obj = Record<string, unknown>;
const object = (v: unknown): Obj => (typeof v === "object" && v !== null ? v as Obj : {});
const text = (value: unknown): string => {
  const obj = object(value);
  const raw = typeof value === "string" ? value : obj.text ?? obj.content ?? obj.message;
  return typeof raw === "string" ? raw : "";
};
const notices: Record<string, string> = {
  "session.waking": "Waking instance",
  "session.delivered": "Task delivered",
  "job.queued": "Turn queued",
  "harness.session.started": "Session started",
  "harness.turn.started": "Reading challenge",
  "harness.tool.requested": "Tool requested",
  "harness.tool.completed": "Tool finished",
  "harness.model.completed": "Model call completed",
  "harness.turn.completed": "Turn completed",
};

// Turn errors can contain request fragments. Only publish a known code,
// an HTTP status if present and a locally written reason.
export class HarnessExitedError extends Error {}

function turnFailure(type: string, payload: Obj): Error {
  const receipt = object(payload.job ?? payload.session ?? payload);
  const error = object(receipt.error);
  const code = String(error.code ?? "");
  const reasons: Record<string,string> = {
    auth_required:"Check the managed model grant",
    limit_reached:"Usage limit reached",
    session_timeout:"The turn timed out",
    harness_exited:"The coding process exited",
    turn_start_failed:"Could not start the coding turn",
    turn_failed:"The harness returned no patch",
    harness_error:"The managed session failed",
    harness_prepare_failed:"Could not prepare the instance",
    instance_lost:"The instance disconnected",
    job_canceled:"The job was canceled",
    unsupported_parameter:"The model endpoint refused a parameter",
    context_length_exceeded:"The prompt exceeded the model context",
    rate_limited:"Rate limited",
    invalid_request:"The model endpoint rejected the request",
  };
  const detail = String(error.detail ?? error.message ?? "").slice(0,1500);
  const status = String(error.upstream_status ?? error.status ?? detail.match(/(?:status|http|response)\D{0,8}([45]\d\d)\b/i)?.[1] ?? "");
  const known = Object.hasOwn(reasons,code);
  const reason = /client_metadata/i.test(detail) && /unsupported_parameter|not supported/i.test(detail)
    ? "This node cannot accept Codex client metadata"
    : /tools run on OpenAI|use function tools|deferred tool loading|defer_loading/i.test(detail)
    ? "The model endpoint rejected a tool type"
    : /unsupported_parameter|not supported on this machine/i.test(detail) ? reasons.unsupported_parameter
    : /context_length_exceeded/.test(detail) ? reasons.context_length_exceeded
    : /websocket/i.test(detail) ? "The model connection failed during WebSocket setup"
    : /rate.limit|concurrency.limit/i.test(detail) || status === "429" ? reasons.rate_limited
    : /timeout|timed out/i.test(detail) ? reasons.session_timeout
    : known ? reasons[code] : type === "job.canceled" || type === "harness.turn.interrupted"
      ? "The run stopped early" : "The harness returned no patch";
  const tag = [type,known ? code : "",/^[45]\d\d$/.test(status) ? "HTTP "+status : ""].filter(Boolean).join(" · ");
  const message = `${reason} (${tag}). Try Strategies.`;
  return code === "harness_exited" && (type === "harness.turn.failed" || type === "job.failed")
    ? new HarnessExitedError(message) : new Error(message);
}

// Never publish a free-form tool name, arguments, output or native payload.
const publicTools = new Set([
  "Read", "Write", "Edit", "Glob", "Grep", "Bash", "ExitPlanMode", "ToolSearch",
  "read", "write", "edit", "glob", "grep", "bash", "shell", "apply_patch",
]);

async function readTurn(response: Response, log: Log, onReceipt: (id:string) => void, onBlocked: () => Promise<void>): Promise<string> {
  if (!response.body) throw new Error("Empty harness response");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, buffer = "", chunks = "", result = "", terminal = false, noticesSent = 0;
  let calls = 0, tools = 0, failed = 0, completed = 0, steered = false;
  async function frame(raw: string) {
    const lines = raw.split(/\r?\n/);
    const data = lines.filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n");
    if (!data || data === "[DONE]") return;
    let envelope: Obj;
    try { envelope = object(JSON.parse(data)); }
    catch { throw new Error("Malformed event in the harness stream"); }
    // Only the gateway envelope can identify the active session.
    if (typeof envelope.job_id === "string" && /^ses_[\w-]+$/.test(envelope.job_id)) onReceipt(envelope.job_id);
    const outer = String(envelope.type ?? lines.find(l => l.startsWith("event:"))?.slice(6).trim());
    let event = envelope;
    if (outer === "session.output") {
      try { event = object(typeof envelope.data === "string" ? JSON.parse(envelope.data) : envelope.data); }
      catch { return; }
    }
    const type = String(event.type ?? outer);
    const value = object(event.data ?? event);
    if (Object.hasOwn(notices, type)) {
      let note = notices[type];
      if (type === "harness.tool.requested" || type === "harness.tool.completed") {
        const tool = typeof value.tool === "string" && publicTools.has(value.tool) ? value.tool : "Tool";
        if (type === "harness.tool.requested") {
          tools++;
          note = tool + " requested";
        } else {
          if (value.ok === false) failed++;
          note = tool + (value.ok === false ? " failed" : " finished");
        }
      }
      if (type === "harness.model.completed") note = `Model call ${++calls} completed`;
      if (type === "harness.turn.started" && value.source === "steer") note = "Agent received guidance";
      if (noticesSent++ < 24 || type === "harness.turn.completed") log(note);
      // A successful search of an empty workspace can loop just like a denied write.
      if (type === "harness.tool.completed" && !steered && (++completed >= 3 || failed >= 2)) {
        steered = true;
        await onBlocked();
      }
    }
    if (["job.failed", "job.canceled", "harness.turn.failed", "harness.turn.interrupted"].includes(type)) {
      const error = turnFailure(type, value);
      log(error instanceof HarnessExitedError ? "Coding process exited" : error.message);
      throw error;
    }
    if (type === "harness.message") chunks += text(value);
    if (type === "harness.turn.completed") result = text(value.result) || text(value) || result;
    if (type === "job.succeeded") {
      result = text(object(event.job ?? event.session).result ?? event.result) || result;
      terminal = true;
    }
  }
  try {
    while (!terminal) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > 1_048_576) throw new Error("Harness stream exceeded 1 MiB");
      buffer += decoder.decode(next.value, {stream:true});
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop()!;
      for (const event of events) await frame(event);
    }
    if (!terminal && buffer.trim()) await frame(buffer + decoder.decode());
    if (!terminal) throw new Error("Harness stream ended without a completion receipt");
    return result || chunks;
  } finally {
    if (calls || tools) log(`Model calls · ${calls}  /  Tools requested · ${tools}  /  Failed tools · ${failed}`);
    await reader.cancel().catch(() => {});
  }
}

// Fixed agents with a bounded set of reusable instances. Per-race
// conversations stay separate. Never update or delete a pre-existing agent.
export async function runHarness(
  config: AppConfig, lane: number, race: string, task: string, log: Log, parent: AbortSignal, recovery = false,
): Promise<ChatCompletionResult> {
  const {kind} = RACERS[lane];
  const start = performance.now();
  const signal = AbortSignal.any([parent, AbortSignal.timeout(130_000)]);
  const model = nodeModel(config.model);
  const definition = {
    api: { scopes: ["infer:run"] },
    harness: {
      kind, mode: "api", permissions: "plan", instructions,
      auth: { default: "default", profiles: { default: { type:"node", model } } },
      mcp: { b3os: null },
      // Opt out of built-ins on supporting drivers. Older drivers can ignore this
      // setting, so plan permissions and denied egress still apply independently.
      ...(kind === "claude-code" ? {settings: {"claude-code": {tools: [], effortLevel: "low"}}} : {}),
      // The node accepts only function tools on its Responses endpoint.
      ...(kind === "codex" ? {settings: {codex: {web_search: "disabled", features: {multi_agent: false}}}} : {}),
      ...(kind !== "opencode" ? {skills: { b3os: null }} : {}),
    },
    egress: { mode:"deny" },
    sleep: { ram_after_s:30, snapshot_after_s:600, snapshot_keep_s:604800 },
    turns: { queue_max:1, timeout_s:120 },
  };
  const revision = createHash("sha256").update(JSON.stringify(definition)).digest("hex").slice(0,10);
  const name = `fork-arena-${kind}-${revision}`;
  const path = "/v1/agents/"+name;
  const request = async (action: string, endpoint: string, data?: object, requestSignal = signal) => {
    const headers: Record<string,string> = {accept: endpoint.endsWith("/messages") || endpoint.endsWith("/events") ? "text/event-stream" : "application/json"};
    if (config.b3iqApiKey) headers.authorization = "Bearer "+config.b3iqApiKey;
    if (data) {
      headers["content-type"] = "application/json";
      headers["idempotency-key"] = randomUUID();
    }
    const res = await fetch(config.b3iqApiUrl+endpoint, {
      method:data ? "POST" : "GET", headers, body:data ? JSON.stringify(data) : undefined,
      signal:requestSignal, redirect:"error",
    });
    if (!res.ok) {
      const err = object(await res.json().catch(() => null));
      const code = object(err.error).code ?? err.code;
      if (endpoint === path && res.status === 404 && code === "agent_not_found") return null;
      const hint = res.status === 403 ? "Check the service agent grant." : res.status === 429 || code === "limit_exceeded" ? "Agent capacity reached. Try Strategies." : "Try strategies if this harness is unavailable.";
      throw new Error(`${action} failed (HTTP ${res.status}). ${hint}`);
    }
    return res;
  };
  log("Checking managed agent");
  const found = await request("Agent lookup",path);
  if (found) {
    const existing = object(await found.json().catch(() => null));
    const meta = object(existing.metadata);
    const harness = object(existing.harness);
    const profile = object(object(object(harness.auth).profiles).default);
    if (existing.name !== name || meta.app !== "fork-arena" || meta.revision !== revision ||
        existing.revision !== 1 || JSON.stringify(existing.secret_names) !== "[]" ||
        harness.kind !== kind || harness.permissions !== "plan" || object(harness.mcp).b3os !== null ||
        object(existing.egress).mode !== "deny" || profile.type !== "node" || profile.model !== model ||
        JSON.stringify(object(existing.api).scopes) !== '["infer:run"]') {
      throw new Error("Agent identity or permissions differ. No turn submitted.");
    }
    log("Agent verified");
  } else {
    const created = await request("Agent creation", "/v1/agents", {
      name, ...definition, metadata:{app:"fork-arena",revision},
    });
    await created?.body?.cancel();
    log("Agent created");
  }
  log("Submitting coding task");
  // Plan-mode CLIs otherwise try to open the fixture in their empty workspace.
  // Both lanes get the same text. Only the test VM receives files to execute.
  const inlineTask = task + "\n\nThis is a text-only answer for a separate grader. The workspace is empty by design. There is nothing to inspect, edit, execute or plan here. Stay in read-only mode. Reply directly in chat, starting with the fenced code block.";
  const key = recovery && kind === "claude-code" ? "puzzles-recovery" : "puzzles";
  if (key === "puzzles-recovery") log("Using the recovery instance");
  let res = (await request("Turn", path+"/instances/"+key+"/messages", { text:inlineTask, conversation:race }))!;
  let session = "";
  let content = "";
  if (!res.headers.get("content-type")?.includes("text/event-stream")) {
    const receipt = object(await res.json().catch(() => null));
    if (receipt.status === "queued" || receipt.status === "running" || res.status === 202) {
      if (typeof receipt.id !== "string" || !/^ses_[\w-]+$/.test(receipt.id)) throw new Error("Missing session receipt");
      session = receipt.id;
      res = (await request("Session events", "/v1/agents/sessions/"+receipt.id+"/events"))!;
    } else if (receipt.status === "succeeded" || receipt.status === "completed") {
      content = text(receipt.result);
    } else throw turnFailure(receipt.status === "failed" ? "job.failed" : receipt.status === "canceled" ? "job.canceled" : "unknown", receipt);
  }
  if (res.headers.get("content-type")?.includes("text/event-stream")) {
    try {
      content = await readTurn(res, log, id => { session ||= id; }, async () => {
        // A single nudge on the current turn. Never relay user input, tool output
        // or an agent-supplied id to the management endpoint.
        if (!session || signal.aborted) return;
        try {
          const sent = await request("Steer", "/v1/agents/sessions/"+session+"/steer", {
            text: "Stop using tools. I only want to see your proposed implementation in chat. Use the original message as the source. Reply now with the complete code in a single fenced block. I will test it separately.",
          }, AbortSignal.any([signal, AbortSignal.timeout(2000)]));
          await sent?.body?.cancel();
          log("Steered agent back to an inline answer");
        } catch {
          if (!signal.aborted) log("Guidance unconfirmed · Waiting for the original turn");
        }
      });
    } catch (err) {
      if (signal.aborted && session) {
        // Disconnecting a stream alone may leave its managed turn running.
        try {
          const cancel = await request("Cancel", "/v1/agents/sessions/"+session+"/cancel", {}, AbortSignal.timeout(1500));
          await cancel?.body?.cancel();
          log("Cancellation requested");
        } catch { log("Cancellation unconfirmed. The managed turn has a 120s limit."); }
      }
      throw err;
    }
  }
  if (!content.trim() || content.length > 48_000) throw new Error("No usable harness candidate within the size limit");
  return {content, duration_ms: Math.round(performance.now()-start), model, prompt_tokens:null, completion_tokens:null};
}
