// The plugin never receives from a remote, and sends only by a non-forced push
// of one branch when the user turned that on. Guards: the source has no command
// that receives, the one function that starts Git refuses any other form of
// push, and a commit alone leaves the remote untouched.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Committer } from "../src/commit.ts";
import { GIT_COMMANDS, pushArgs, runGit, timeoutFor } from "../src/git.ts";
import type { GitCommand } from "../src/git.ts";
import { git, remove, repo, write } from "./helpers.ts";

const root = join(import.meta.dirname, "..");
const sources = readdirSync(join(root, "src")).map((name) => ({ name, text: readFileSync(join(root, "src", name), "utf8") }));

test("the source contains no pull, fetch, clone or other command that receives", () => {
	assert.ok(sources.length >= 4);
	for (const { name, text } of sources) {
		assert.doesNotMatch(text, /\b(pull|fetch|clone|ls-remote|submodule|remote (add|set-url|remove))\b/i, name);
	}
});

test("push is named only by git.ts, push.ts and the files that use them", () => {
	for (const { name, text } of sources) {
		if (!["git.ts", "push.ts", "main.ts", "report.ts", "settings.ts"].includes(name)) assert.doesNotMatch(text, /\bpush\b/i, name);
	}
	// The one call to `git push` uses the arguments that pushArgs builds.
	const push = sources.find((file) => file.name === "push.ts")?.text ?? "";
	assert.deepEqual(push.match(/runGit\([^)]*"push".*/g), ['runGit(this.binary, this.dir, "push", pushArgs(remote, branch), [1]);']);
});

test("only git.ts starts a process, and without a shell", () => {
	for (const { name, text } of sources) {
		if (name !== "git.ts") assert.doesNotMatch(text, /child_process/, name);
		assert.doesNotMatch(text, /\b(exec|execSync|spawn|spawnSync|fork)\s*\(|shell\s*:/, name);
		assert.doesNotMatch(text, /--hard|--force|--mirror|--delete|clean/, name);
	}
});

test("the allowed Git commands are local ones plus push, and others are refused", async () => {
	assert.deepEqual([...GIT_COMMANDS], ["rev-parse", "status", "add", "diff", "commit", "reset", "log", "push"]);
	const dir = repo();
	for (const command of ["pull", "fetch", "clone", "remote"]) {
		await assert.rejects(runGit("git", dir, command as GitCommand), /not allowed/);
	}
	remove(dir);
});

test("git push is refused in any form but one branch to the same branch", async () => {
	const dir = repo();
	const refused = [
		[],
		["origin", "main"],
		["--porcelain", "origin"],
		["--force", "origin", "refs/heads/main:refs/heads/main"],
		["--porcelain", "--force", "origin", "refs/heads/main:refs/heads/main"],
		["--porcelain", "origin", "+refs/heads/main:refs/heads/main"],
		["--porcelain", "origin", "refs/heads/main:refs/heads/other"],
		["--porcelain", "origin", ":refs/heads/main"],
		["--porcelain", "-f", "refs/heads/main:refs/heads/main"],
		["--porcelain", "origin", "refs/heads/main:refs/heads/main", "--force"],
		["--porcelain", "--mirror", "refs/heads/main:refs/heads/main"],
	];
	for (const args of refused) {
		await assert.rejects(runGit("git", dir, "push", args), /only allowed/, args.join(" "));
	}
	assert.throws(() => pushArgs("-f", "main"), /Invalid/);
	assert.throws(() => pushArgs("origin", "+main"), /Invalid/);
	assert.throws(() => pushArgs("origin", "main:other"), /Invalid/);
	assert.deepEqual(pushArgs("legion", "main"), ["--porcelain", "legion", "refs/heads/main:refs/heads/main"]);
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

test("staging gets an hour, committing ten minutes, a push ten minutes, every other call two minutes", () => {
	// Measured: the first commit of a 16 GB vault needs over two minutes for `add`.
	for (const command of GIT_COMMANDS) {
		const expected = command === "add" ? 3_600_000 : command === "commit" ? 600_000 : command === "push" ? 600_000 : 120_000;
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
