// The plugin never talks to a remote. Three guards: the source has no such
// command, the one function that starts Git refuses it, and a real repository
// with a remote is left exactly one commit ahead.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Committer } from "../src/commit.ts";
import { GIT_COMMANDS, runGit, timeoutFor } from "../src/git.ts";
import type { GitCommand } from "../src/git.ts";
import { git, remove, repo, write } from "./helpers.ts";

const root = join(import.meta.dirname, "..");
const sources = readdirSync(join(root, "src")).map((name) => ({ name, text: readFileSync(join(root, "src", name), "utf8") }));

test("the source contains no push, pull, fetch, clone or remote", () => {
	assert.ok(sources.length >= 4);
	for (const { name, text } of sources) {
		assert.doesNotMatch(text, /\b(push|pull|fetch|clone|remote|ls-remote|submodule)\b/i, name);
	}
});

test("only git.ts starts a process, and without a shell", () => {
	for (const { name, text } of sources) {
		if (name !== "git.ts") assert.doesNotMatch(text, /child_process/, name);
		assert.doesNotMatch(text, /\b(exec|execSync|spawn|spawnSync|fork)\s*\(|shell\s*:/, name);
		assert.doesNotMatch(text, /--hard|--force|clean/, name);
	}
});

test("the allowed Git commands are local ones, and others are refused", async () => {
	assert.deepEqual([...GIT_COMMANDS], ["rev-parse", "status", "add", "diff", "commit", "reset", "log"]);
	const dir = repo();
	for (const command of ["push", "pull", "fetch"]) {
		await assert.rejects(runGit("git", dir, command as GitCommand), /not allowed/);
	}
	remove(dir);
});

test("the interval is five minutes and the plugin sets no hotkey", () => {
	const main = sources.find((source) => source.name === "main.ts")?.text ?? "";
	assert.match(main, /const INTERVAL_MS = 5 \* 60 \* 1000;/);
	assert.match(main, /window\.setInterval\(\(\) => void this\.run\(false\), INTERVAL_MS\)/);
	assert.doesNotMatch(main, /hotkeys/i);
	// A round that takes long says so, and the text goes away with the outcome.
	assert.match(main, /setTimeout\(\(\) => this\.statusEl\?\.setText\("Committing…"\), SLOW_MS\)/);
	assert.match(main, /finally \{\s*window\.clearTimeout\(slow\);/);
});

test("staging gets an hour, committing ten minutes, every other call two minutes", () => {
	// Measured: the first commit of a 16 GB vault needs over two minutes for `add`.
	for (const command of GIT_COMMANDS) {
		const expected = command === "add" ? 3_600_000 : command === "commit" ? 600_000 : 120_000;
		assert.equal(timeoutFor(command), expected, command);
	}
	// ...and that table is what the one call to Git uses.
	const source = sources.find((file) => file.name === "git.ts")?.text ?? "";
	assert.deepEqual(source.match(/\btimeout:.*/g), ["timeout: timeoutFor(command),"]);
});

test("the plugin has no runtime dependencies", () => {
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
	assert.deepEqual(pkg.dependencies ?? {}, {});
});

test("a commit leaves the remote untouched", async () => {
	const origin = repo();
	const dir = `${origin}-clone`;
	git(origin, "clone", "--quiet", origin, dir);
	git(dir, "config", "user.name", "Test Person");
	git(dir, "config", "user.email", "test@example.invalid");
	const before = git(origin, "rev-parse", "HEAD");
	write(dir, "note.md", "changed\n");

	const outcome = await new Committer(dir).commit();
	assert.equal(outcome.kind, "committed");
	assert.equal(git(origin, "rev-parse", "HEAD"), before);
	assert.equal(git(dir, "rev-parse", "origin/main"), before);
	assert.equal(git(dir, "rev-list", "--count", "origin/main..HEAD"), "1");
	assert.equal(existsSync(join(dir, ".git", "FETCH_HEAD")), false);
	remove(origin, dir);
});
