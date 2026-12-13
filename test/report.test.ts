import assert from "node:assert/strict";
import { test } from "node:test";
import { report } from "../src/report.ts";
import type { Shown } from "../src/report.ts";

const now = new Date(2026, 11, 13, 16, 0, 0);
const earlier = new Date(2026, 11, 13, 15, 55, 0);
const quiet: Shown = { lastAt: earlier, lastError: "" };

test("an automatic commit updates the status bar without a notice", () => {
	const result = report({ kind: "committed", hash: "abc1234", message: "m", at: now }, false, quiet, now);
	assert.equal(result.status, "Last commit 16:00");
	assert.equal(result.notice, null);
});

test("a manual commit also shows a notice", () => {
	const result = report({ kind: "committed", hash: "abc1234", message: "m", at: now }, true, quiet, now);
	assert.equal(result.notice, "Committed abc1234");
});

test("an automatic round without changes shows no notice and keeps the last commit", () => {
	const result = report({ kind: "nothing" }, false, quiet, now);
	assert.equal(result.notice, null);
	assert.equal(result.status, "Last commit 15:55");
	assert.equal(report({ kind: "nothing" }, true, quiet, now).notice, "No changes to commit");
});

test("a skipped round is in the status bar, and a notice only for the command", () => {
	const outcome = { kind: "skipped", reason: "merge in progress" } as const;
	assert.equal(report(outcome, false, quiet, now).status, "Commit skipped: merge in progress");
	assert.equal(report(outcome, false, quiet, now).notice, null);
	assert.equal(report(outcome, true, quiet, now).notice, "Commit skipped: merge in progress");
});

test("an error is a notice and a status bar text; the same automatic error is not repeated", () => {
	const outcome = { kind: "error", message: "Git not found" } as const;
	const first = report(outcome, false, quiet, now);
	assert.equal(first.status, "Commit failed: Git not found");
	assert.equal(first.notice, "Commit failed: Git not found");
	const second = report(outcome, false, first.shown, now);
	assert.equal(second.status, "Commit failed: Git not found");
	assert.equal(second.notice, null);
	assert.equal(report(outcome, true, first.shown, now).notice, "Commit failed: Git not found");
	const other = report({ kind: "error", message: "Not a Git repository" }, false, first.shown, now);
	assert.equal(other.notice, "Commit failed: Not a Git repository");
	const again = report(outcome, false, report({ kind: "nothing" }, false, first.shown, now).shown, now);
	assert.equal(again.notice, "Commit failed: Git not found");
});

test("a second commit while one runs leaves the status bar alone", () => {
	assert.equal(report({ kind: "busy" }, false, quiet, now).status, null);
	assert.equal(report({ kind: "busy" }, false, quiet, now).notice, null);
	assert.equal(report({ kind: "busy" }, true, quiet, now).notice, "A commit is already running");
});
