import assert from "node:assert/strict";

// Exercise the public inspector. Compare with the same receipt used for grading.
// Old races only keep the latest patch, so never expect a reconstructed first one.
export async function checkAttempts(page, lane, screenshot) {
  if (!lane.first_attempt) return null;
  const row = page.locator(`article[data-lane-id="${lane.id}"]`);
  const dialog = page.locator("#diff-dialog");
  await row.locator('[data-action="inspect-log"]').click();
  const picker = dialog.locator("#attempt-picker");
  await picker.waitFor({ state: "visible" });
  try {
    for (const [attempt, patch] of [["first", lane.first_attempt], ["latest", lane]]) {
      const choice = picker.locator(`[data-attempt="${attempt}"]`);
      await choice.click();
      assert.equal(await choice.getAttribute("aria-pressed"), "true");
      const meta = dialog.locator("#diff-dialog-meta [title]");
      if (patch.sandbox_id) assert.equal(await meta.getAttribute("title"), patch.sandbox_id);
      const targets = lane.logs.find(entry => entry.repair_targets)?.repair_targets;
      const scope = dialog.locator("[data-repair-targets] strong");
      if (attempt === "latest" && targets) assert.equal(await scope.innerText(), targets.join(", "));
      else assert.equal(await scope.count(), 0);
      await dialog.locator('[data-modal-diff-mode="raw"]').click();
      const logs = await dialog.locator(".modal-raw-logs").innerText();
      assert.equal(logs.includes("Feeding failure trace back"), attempt === "first");
      if (!patch.candidate_code) {
        assert.ok(await dialog.locator("#btn-modal-copy").isDisabled());
        continue;
      }
      await dialog.locator('[data-modal-diff-mode="source"]').click();
      const source = await dialog.locator(".diff-table td:last-child").allTextContents();
      assert.ok(source.join("\n") === patch.candidate_code.replaceAll("\r\n", "\n"), "Selected patch mismatch");
      await dialog.locator('[data-modal-diff-mode="unified"]').click();
      const diff = await dialog.locator(".diff-table td:last-child").allTextContents();
      assert.ok(diff.join("\n") === patch.diff_text.replaceAll("\r\n", "\n"), "Selected diff mismatch");
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "Dialog overflow");
      if (screenshot && attempt === "first") await dialog.screenshot({path:screenshot});
    }
    return {
      passed: lane.first_attempt.passed_count, reported: lane.first_attempt.reported_count,
      exit: lane.first_attempt.exit_code, inspected: true,
      targets: lane.logs.find(entry => entry.repair_targets)?.repair_targets,
    };
  } finally {
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
  }
}
