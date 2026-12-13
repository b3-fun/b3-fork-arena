import { checkAttempts } from "./attempts.mjs";
import { readSuiteResult, suiteSize } from "../src/strategies.ts";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const { chromium } = createRequire(new URL("../ui/package.json", import.meta.url))("playwright-core");
const {values:args} = parseArgs({options:{
  url:{type:"string"}, out:{type:"string"}, start:{type:"string",default:"1"}, limit:{type:"string", default:"20"},
}});
const examples = JSON.parse(readFileSync(new URL("prompts.json",import.meta.url),"utf8"));
const start = Number(args.start), limit = Number(args.limit);
if (!args.url || !args.out || !Number.isInteger(start) || start<1 || start>examples.length || !Number.isInteger(limit) || limit<1) {
  throw new Error("Specify --url URL --out DIRECTORY [--start 1 --limit 20]");
}
const root = new URL(args.url);
if (!["http:","https:"].includes(root.protocol) || root.username || root.password) throw new Error("Use a plain HTTP(S) URL");
const out = resolve(args.out);
mkdirSync(out,{recursive:true});
const browser = await chromium.launch({channel:"chrome",headless:true});
let throttled = 0;

async function race(page, spec, report) {
  await page.goto(root.href,{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#btn-launch:enabled",{timeout:20_000});
  const managed = spec.solver === "harness";
  report.demo = !await page.isVisible("#solver-switch");
  if (report.demo && managed) {
    report.feedback = "Managed agents unavailable in simulation";
    report.status = "unavailable";
    return;
  }
  if (!report.demo) await page.locator(`[data-solver="${spec.solver}"]`).click();
  const duo = page.locator('[data-fork-count="2"]');
  if (await duo.isVisible()) await duo.click();
  else if (!managed || await duo.getAttribute("aria-pressed") !== "true") throw new Error("Unable to select two lanes");
  if (managed) {
    await page.locator(`[data-preset-id="${spec.preset_id}"]`).click();
  } else {
    await page.click("#btn-toggle-editors");
    await page.fill("#input-title",spec.title);
    if (spec.language === "javascript") {
      await page.click("#select-language");
      await page.getByRole("option",{name:/Node 24/}).click();
    }
    await page.fill("#input-source",spec.source_code);
    await page.fill("#input-test",spec.test_code);
  }
  if (!report.demo) await page.fill("#repair-brief",spec.brief);
  report.lineup = await page.innerText("#lineup");
  const started = Date.now();
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/api/races"),{timeout:20_000}),
    page.click("#btn-launch"),
  ]);
  report.http = response.status();
  const result = await response.json().catch(()=>({}));
  report.launchMs = Date.now()-started;
  if (!response.ok() || !result.race?.id) {
    report.status = "launch_failed";
    report.feedback = String(result.detail || result.error || "Race request rejected").slice(0,240);
    return;
  }
  const id = report.id = result.race.id;
  const url = new URL("./api/races/"+encodeURIComponent(id),page.url()).href;
  const deadline = started+300_000;
  let current;
  while (Date.now()<deadline) {
    const status = await page.request.get(url,{timeout:15_000});
    if (status.status() === 429) {report.http=429;break}
    if (!status.ok()) throw new Error("Status unavailable (HTTP "+status.status()+")");
    current = (await status.json()).race;
    if (["completed","failed"].includes(current.status) && current.cleanup_ms!=null) break;
    await page.waitForTimeout(1500);
  }
  if (!current || current.cleanup_ms == null) throw new Error("Missing terminal race receipt");
  const lanes = current.lanes;
  const winner = lanes.find(l => l.is_winner);
  const expected = suiteSize(current.language, current.test_code);
  const receipts = new Map(lanes.map(l => [
    l, readSuiteResult(current.language, expected, l.stdout + "\n" + l.stderr),
  ]));
  const receipt = lane => receipts.get(lane);
  const passed = lanes.filter(l => l.status==="passed" && l.exit_code===0 && l.diff_additions+l.diff_deletions>0 && receipt(l).complete);
  const verified = winner && winner.id===current.winner_lane_id && passed.includes(winner) && lanes.filter(l=>l.is_winner).length===1;
  const demo = current.demo_mode || current.fork_mode === "demo";
  const fallback = current.fork_fallback_reason || (["sequential_reuse","parallel_create"].includes(current.fork_mode) ? current.fork_mode : null);
  const submitted = lanes.filter(l => l.exit_code != null && l.diff_additions + l.diff_deletions > 0);
  const competed = lanes.length === 2 && submitted.length === lanes.length && lanes.every(l =>
    l.logs.filter(entry => entry.stream === "verdict").length === 1 &&
    l.logs.filter(entry => entry.stream === "retry").length === l.attempt - 1 &&
    receipt(l).covered && (l.exit_code === 0 && passed.includes(l) ||
      l.exit_code === 1 && l.status === "failed" && receipt(l).failedCount > 0 && /^Tests exited with code 1$/.test(l.error_message)));
  const cleanupComplete = current.sandboxes_total > 0 && current.sandboxes_total === current.sandboxes_cleaned;
  const identity = current.solver === spec.solver && lanes.length===2 && (managed
    ? current.preset_id===spec.preset_id && lanes.map(l=>l.strategy_id).join(",")==="harness:opencode,harness:claude-code"
    : current.source_code===spec.source_code && current.test_code===spec.test_code && current.language===spec.language);
  Object.assign(report,{
    status:current.status, demo, fallback, expected, submitted:submitted.length, competed, cleanupComplete,
    mode:current.fork_mode, identity,
    appliedBrief:current.brief, elapsedMs:Date.now()-started,
    bootMs:current.boot_ms, forkMs:current.fork_ms, winnerMs:current.winner_total_ms,
    cleanupMs:current.cleanup_ms, vms:current.sandboxes_total,released:current.sandboxes_cleaned,
    winner:current.winner_strategy, passed:passed.length,
    feedback:current.error_message,
    lanes: lanes.map(l => ({
      label:l.strategy_label,solver:l.strategy_id,status:l.status,attempt:l.attempt,exit:l.exit_code,
      ...receipt(l), added:l.diff_additions,removed:l.diff_deletions,turnMs:l.infer_ms,execMs:l.exec_ms,totalMs:l.total_ms,
      events:l.logs.filter(e=>e.stream==="harness").length, feedback:l.error_message,
    })),
  });
  await page.waitForSelector("#btn-new-race:visible",{timeout:12_000});
  report.summary = await page.innerText("#suite-outcome");
  report.uiWinner = await page.innerText("#kpi-winner-name");
  report.verifiedFix = Boolean(!demo && identity && verified && current.status === "completed");
  report.fixScore = demo ? null : Number(report.verifiedFix);
  report.comparisonScore = demo ? null : Number(identity && competed);
  report.pass = Boolean(report.verifiedFix && competed && cleanupComplete &&
    report.errors.length === 0 && report.uiWinner === report.winner);
  if (!demo && !report.pass && !report.feedback) {
    report.feedback = !identity ? "Input mismatch" : !competed ? "Incomplete lane comparison"
      : !cleanupComplete ? "Unconfirmed VM cleanup" : !verified ? "Missing passing test evidence" : "Browser error or first pass mismatch";
  }
  report.score = demo ? null : Number(report.pass);
  for (const [i, lane] of lanes.entries()) {
    if (lane.first_attempt) report.lanes[i].first = await checkAttempts(page, lane);
  }
  await page.waitForTimeout(250);
  const collapse = page.locator('button[aria-label="Collapse activity"]:visible').first();
  if(await collapse.count()) await collapse.click({timeout:2000}).catch(()=>{});
  await page.locator("#pit-wall").scrollIntoViewIfNeeded();
}

try {
  for (let i=start-1; i<Math.min(examples.length,start-1+limit);i++) {
    const spec = examples[i];
    const page=await browser.newPage({viewport:{width:1400,height:1040}});
    page.setDefaultTimeout(10_000);
    const report = {case:i+1,startedAt:new Date().toISOString(),solver:spec.solver,challenge:spec.title || spec.preset_id,
      brief:spec.brief,pass:false,score:0,fixScore:0,comparisonScore:0,errors:[],screenshot:String(i+1).padStart(2,"0")+".png"};
    page.on("pageerror", e => report.errors.push(e.message.slice(0,140)));
    try {
      await race(page,spec,report);
    } catch (e) {
      report.status ||= "error";
      report.errors.push(e.message.slice(0,250));
    }
    if (report.demo) report.score = report.fixScore = report.comparisonScore = null;
    await page.screenshot({path:resolve(out,report.screenshot)}).catch(()=>report.errors.push("Screenshot failed"));
    await page.close();
    if (report.errors.length) {
      report.pass = false;
      if (!report.demo) report.score = 0;
    }
    appendFileSync(resolve(out,"results.jsonl"),JSON.stringify(report)+"\n");
    console.log(report.case,report.id || "-",report.status,report.uiWinner || "-",report.score);
    throttled = report.http===429 || /(?:429|rate.limit|capacity limit|concurrency.limit)/i.test(JSON.stringify([report.feedback,report.lanes])) ? throttled+1 : 0;
    if (throttled>=2 || report.http===409 || report.errors.some(e=>e.includes("Missing terminal"))) {
      console.warn("Paused after rate limits, active race or missing receipt.");process.exitCode=2;break;
    }
  }
} finally {
  await browser.close();
}
