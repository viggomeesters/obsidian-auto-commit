import assert from "node:assert/strict";
import { test } from "node:test";
import { commitMessage, formatClock, formatDate } from "../src/format.ts";

test("the date is YYYY-MM-DD HH:mm:ss in local time, zero padded", () => {
	assert.equal(formatDate(new Date(2026, 0, 5, 3, 4, 9)), "2026-01-05 03:04:09");
	assert.equal(formatDate(new Date(2026, 11, 13, 23, 59, 59)), "2026-12-13 23:59:59");
});

test("the commit message is 'vault backup: ' plus the date", () => {
	assert.equal(commitMessage(new Date(2026, 11, 13, 14, 5, 2)), "vault backup: 2026-12-13 14:05:02");
});

test("the clock shows the date only for another day", () => {
	const now = new Date(2026, 11, 13, 16, 0, 0);
	assert.equal(formatClock(new Date(2026, 11, 13, 9, 7, 0), now), "09:07");
	assert.equal(formatClock(new Date(2026, 11, 12, 9, 7, 0), now), "2026-12-12 09:07");
});
