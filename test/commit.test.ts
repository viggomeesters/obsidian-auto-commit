import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Committer, summarizeStatus } from "../src/commit.ts";
import { commitCount, emptyDir, git, gitFails, remove, repo, write } from "./helpers.ts";

const at = new Date(2026, 11, 13, 14, 5, 2);

test("no changes: no commit", async () => {
	const dir = repo();
	assert.deepEqual(await new Committer(dir).commit(), { kind: "nothing" });
	assert.equal(commitCount(dir), 1);
	remove(dir);
});

test("only ignored changes: no commit", async () => {
	const dir = repo();
	write(dir, ".gitignore", "*.tmp\n");
	git(dir, "add", ".gitignore");
	git(dir, "commit", "--quiet", "--message", "ignore");
	write(dir, "scratch.tmp", "x\n");
	assert.deepEqual(await new Committer(dir).commit(), { kind: "nothing" });
	assert.equal(commitCount(dir), 2);
	remove(dir);
});

test("empty index: everything is staged and committed with the dated message", async () => {
	const dir = repo();
	write(dir, "note.md", "changed\n");
	write(dir, "folder/new note.md", "new\n");
	rmSync(join(dir, "other.md"));

	const outcome = await new Committer(dir).commit(() => at);
	assert.equal(outcome.kind, "committed");
	assert.equal(git(dir, "log", "-1", "--format=%s"), "vault backup: 2026-12-13 14:05:02");
	assert.equal(git(dir, "log", "-1", "--format=%b"), "");
	assert.equal(outcome.kind === "committed" && outcome.hash, git(dir, "rev-parse", "--short", "HEAD"));
	assert.equal(git(dir, "show", "--name-status", "--format=", "HEAD"), "A\tfolder/new note.md\nM\tnote.md\nD\tother.md");
	assert.equal(git(dir, "status", "--porcelain"), "");
	assert.equal(commitCount(dir), 2);

	assert.deepEqual(await new Committer(dir).commit(), { kind: "nothing" });
	assert.equal(commitCount(dir), 2);
	remove(dir);
});

test("existing staging: exactly that is committed and nothing is added", async () => {
	const dir = repo();
	write(dir, "note.md", "staged\n");
	git(dir, "add", "note.md");
	write(dir, "note.md", "staged\nand edited after staging\n");
	write(dir, "other.md", "changed, not staged\n");
	write(dir, "untracked.md", "new\n");

	assert.equal((await new Committer(dir).commit()).kind, "committed");
	assert.equal(git(dir, "show", "--name-status", "--format=", "HEAD"), "M\tnote.md");
	assert.equal(git(dir, "show", "HEAD:note.md"), "staged");
	assert.equal(git(dir, "status", "--porcelain"), " M note.md\n M other.md\n?? untracked.md");
	remove(dir);
});

test("a staged rename counts as staging", async () => {
	const dir = repo();
	git(dir, "mv", "note.md", "renamed.md");
	write(dir, "other.md", "changed, not staged\n");
	assert.equal((await new Committer(dir).commit()).kind, "committed");
	assert.equal(git(dir, "status", "--porcelain"), " M other.md");
	remove(dir);
});

test("index.lock: the round is skipped, the lock stays, the next round commits", async () => {
	const dir = repo();
	const lock = join(dir, ".git", "index.lock");
	write(dir, "note.md", "changed\n");
	writeFileSync(lock, "");

	const committer = new Committer(dir);
	assert.deepEqual(await committer.commit(), { kind: "skipped", reason: "another Git process is running" });
	assert.equal(existsSync(lock), true);
	assert.equal(commitCount(dir), 1);
	assert.equal(git(dir, "diff", "--cached", "--name-only"), "");

	rmSync(lock);
	assert.equal((await committer.commit()).kind, "committed");
	assert.equal(commitCount(dir), 2);
	remove(dir);
});

/** Two branches that change the same line of note.md; `main` is checked out. */
function conflictRepo(): string {
	const dir = repo();
	git(dir, "checkout", "--quiet", "-b", "side");
	write(dir, "note.md", "side\n");
	git(dir, "commit", "--quiet", "--all", "--message", "side");
	git(dir, "checkout", "--quiet", "main");
	write(dir, "note.md", "main\n");
	git(dir, "commit", "--quiet", "--all", "--message", "main");
	return dir;
}

const operations: { name: string; reason: string; marker: string; start: (dir: string) => void; abort: string[] }[] = [
	{ name: "merge", reason: "merge in progress", marker: "MERGE_HEAD", start: (dir) => gitFails(dir, "merge", "side"), abort: ["merge", "--abort"] },
	{ name: "rebase", reason: "rebase in progress", marker: "rebase-merge", start: (dir) => gitFails(dir, "rebase", "side"), abort: ["rebase", "--abort"] },
	{ name: "cherry-pick", reason: "cherry-pick in progress", marker: "CHERRY_PICK_HEAD", start: (dir) => gitFails(dir, "cherry-pick", "side"), abort: ["cherry-pick", "--abort"] },
	{ name: "revert", reason: "revert in progress", marker: "REVERT_HEAD", start: (dir) => gitFails(dir, "revert", "--no-edit", "HEAD~1"), abort: ["revert", "--abort"] },
	{ name: "bisect", reason: "bisect in progress", marker: "BISECT_LOG", start: (dir) => void git(dir, "bisect", "start"), abort: ["bisect", "reset"] },
];

for (const operation of operations) {
	test(`${operation.name} in progress: skipped, nothing removed, commits again afterwards`, async () => {
		const dir = conflictRepo();
		if (operation.name === "revert") {
			// Revert the first commit after the same line changed again: a conflict.
			write(dir, "other.md", "second\n");
			git(dir, "commit", "--quiet", "--all", "--message", "other");
			write(dir, "other.md", "third\n");
			git(dir, "commit", "--quiet", "--all", "--message", "other again");
		}
		operation.start(dir);
		const marker = join(dir, ".git", operation.marker);
		assert.equal(existsSync(marker), true, "the test did not start the operation");
		const count = commitCount(dir);
		const statusBefore = git(dir, "status", "--porcelain");
		write(dir, "untracked.md", "new\n");

		const committer = new Committer(dir);
		assert.deepEqual(await committer.commit(), { kind: "skipped", reason: operation.reason });
		assert.equal(existsSync(marker), true);
		assert.equal(commitCount(dir), count);
		assert.equal(git(dir, "status", "--porcelain"), `${statusBefore}\n?? untracked.md`.replace(/^\n/, ""));

		git(dir, ...operation.abort);
		assert.equal((await committer.commit()).kind, "committed");
		assert.equal(git(dir, "status", "--porcelain"), "");
		remove(dir);
	});
}

test("unresolved conflicts without a running operation: skipped", async () => {
	const dir = conflictRepo();
	gitFails(dir, "merge", "side");
	rmSync(join(dir, ".git", "MERGE_HEAD"));
	const count = commitCount(dir);
	assert.deepEqual(await new Committer(dir).commit(), { kind: "skipped", reason: "unresolved conflicts" });
	assert.equal(commitCount(dir), count);
	remove(dir);
});

test("two commits at the same time: one runs, the other is refused", async () => {
	const dir = repo();
	write(dir, "note.md", "changed\n");
	const committer = new Committer(dir);
	const outcomes = await Promise.all([committer.commit(), committer.commit(), committer.commit()]);
	assert.deepEqual(outcomes.map((outcome) => outcome.kind), ["committed", "busy", "busy"]);
	assert.equal(commitCount(dir), 2);

	write(dir, "note.md", "changed again\n");
	assert.equal((await committer.commit()).kind, "committed");
	remove(dir);
});

test("the lock is released after an error", async () => {
	const dir = emptyDir();
	const committer = new Committer(dir);
	assert.equal((await committer.commit()).kind, "error");
	assert.equal((await committer.commit()).kind, "error");
	remove(dir);
});

test("not a Git repository: an error", async () => {
	const dir = emptyDir();
	write(dir, "note.md", "text\n");
	assert.deepEqual(await new Committer(dir).commit(), { kind: "error", message: "Not a Git repository" });
	assert.deepEqual(await new Committer(dir).lastCommit(), { kind: "error", message: "Not a Git repository" });
	assert.equal(existsSync(join(dir, ".git")), false);
	remove(dir);
});

test("a vault in a subfolder of a repository: an error, nothing staged or committed", async () => {
	const dir = repo();
	write(dir, "vault/note.md", "text\n");
	const outcome = await new Committer(join(dir, "vault")).commit();
	assert.deepEqual(outcome, { kind: "error", message: "The vault is not the top folder of a Git repository" });
	assert.equal(commitCount(dir), 1);
	assert.equal(git(dir, "diff", "--cached", "--name-only"), "");
	remove(dir);
});

test("Git not installed: an error", async () => {
	const dir = repo();
	write(dir, "note.md", "changed\n");
	const committer = new Committer(dir, "git-that-is-not-installed");
	assert.deepEqual(await committer.commit(), { kind: "error", message: "Git not found" });
	assert.deepEqual(await committer.lastCommit(), { kind: "error", message: "Git not found" });
	remove(dir);
});

test("a commit that Git refuses: an error with Git's reason, and no commit", async () => {
	const dir = repo();
	const hook = join(dir, ".git", "hooks", "pre-commit");
	mkdirSync(join(dir, ".git", "hooks"), { recursive: true });
	writeFileSync(hook, "#!/bin/sh\necho 'refused by the hook' >&2\nexit 1\n");
	chmodSync(hook, 0o755);
	write(dir, "note.md", "changed\n");
	const committer = new Committer(dir);
	assert.deepEqual(await committer.commit(), { kind: "error", message: "git commit: refused by the hook" });
	assert.equal(commitCount(dir), 1);
	// The plugin's own staging is taken back, the edit itself is kept.
	assert.equal(git(dir, "status", "--porcelain"), " M note.md");

	// Later edits are part of the first commit that works again.
	write(dir, "note.md", "changed twice\n");
	write(dir, "new.md", "new\n");
	rmSync(hook);
	assert.equal((await committer.commit()).kind, "committed");
	assert.equal(git(dir, "show", "HEAD:note.md"), "changed twice");
	assert.equal(git(dir, "status", "--porcelain"), "");
	remove(dir);
});

test("a refused commit of the user's own staging leaves that staging alone", async () => {
	const dir = repo();
	const hook = join(dir, ".git", "hooks", "pre-commit");
	mkdirSync(join(dir, ".git", "hooks"), { recursive: true });
	writeFileSync(hook, "#!/bin/sh\nexit 1\n");
	chmodSync(hook, 0o755);
	write(dir, "note.md", "staged\n");
	git(dir, "add", "note.md");
	write(dir, "other.md", "not staged\n");
	assert.equal((await new Committer(dir).commit()).kind, "error");
	assert.equal(git(dir, "status", "--porcelain"), "M  note.md\n M other.md");
	remove(dir);
});

test("a lock that appears while Git works counts as skipped, not as an error", async () => {
	const dir = repo();
	write(dir, "note.md", "changed\n");
	const shim = `${dir}-busy.sh`;
	writeFileSync(shim, `#!/bin/sh\nif [ "$1" = add ]; then echo "fatal: Unable to create '$PWD/.git/index.lock': File exists." >&2; exit 128; fi\nexec git "$@"\n`);
	chmodSync(shim, 0o755);
	assert.deepEqual(await new Committer(dir, shim).commit(), { kind: "skipped", reason: "another Git process is running" });
	assert.equal(commitCount(dir), 1);
	remove(dir, shim);
});

test("a repository Git refuses to open keeps Git's own reason", async () => {
	const dir = repo();
	writeFileSync(join(dir, ".git", "config"), "[broken\n");
	const outcome = await new Committer(dir).commit();
	assert.equal(outcome.kind, "error");
	assert.notEqual(outcome.kind === "error" && outcome.message, "Not a Git repository");
	assert.match(outcome.kind === "error" ? outcome.message : "", /config/);
	remove(dir);
});

test("several commits being cherry-picked: skipped between the steps too", async () => {
	const dir = conflictRepo();
	git(dir, "checkout", "--quiet", "side");
	write(dir, "other.md", "side again\n");
	git(dir, "commit", "--quiet", "--all", "--message", "side again");
	git(dir, "checkout", "--quiet", "main");
	gitFails(dir, "cherry-pick", "main~1..side");
	write(dir, "note.md", "resolved\n");
	git(dir, "add", "note.md");
	git(dir, "-c", "core.editor=true", "commit", "--quiet", "--no-edit");
	assert.equal(existsSync(join(dir, ".git", "CHERRY_PICK_HEAD")), false);
	assert.equal(existsSync(join(dir, ".git", "sequencer")), true, "the test did not leave a sequence open");
	write(dir, "untracked.md", "new\n");
	const count = commitCount(dir);
	assert.deepEqual(await new Committer(dir).commit(), { kind: "skipped", reason: "cherry-pick or revert in progress" });
	assert.equal(commitCount(dir), count);
	remove(dir);
});

test("edits inside a nested repository cannot be staged: no commit and no error", async () => {
	const dir = repo();
	const nested = join(dir, "nested");
	mkdirSync(nested);
	git(nested, "init", "--quiet", "--initial-branch=main");
	git(nested, "config", "user.name", "Test Person");
	git(nested, "config", "user.email", "test@example.invalid");
	write(nested, "inner.md", "first\n");
	git(nested, "add", "--all");
	git(nested, "commit", "--quiet", "--message", "inner");
	const committer = new Committer(dir);
	assert.equal((await committer.commit()).kind, "committed");
	write(nested, "inner.md", "edited\n");
	assert.notEqual(git(dir, "status", "--porcelain"), "");
	assert.deepEqual(await committer.commit(), { kind: "nothing" });
	assert.equal(commitCount(dir), 2);
	remove(dir);
});

test("a repository without commits: the first commit works", async () => {
	const dir = emptyDir();
	git(dir, "init", "--quiet", "--initial-branch=main");
	git(dir, "config", "user.name", "Test Person");
	git(dir, "config", "user.email", "test@example.invalid");
	const committer = new Committer(dir);
	assert.deepEqual(await committer.lastCommit(), { kind: "last", at: null });
	assert.deepEqual(await committer.commit(), { kind: "nothing" });
	write(dir, "note.md", "text\n");
	assert.equal((await committer.commit()).kind, "committed");
	assert.equal(commitCount(dir), 1);
	remove(dir);
});

test("the last commit time is read from the repository", async () => {
	const dir = repo();
	const last = await new Committer(dir).lastCommit();
	assert.equal(last.kind === "last" && last.at?.getTime(), Number(git(dir, "log", "-1", "--format=%ct")) * 1000);
	remove(dir);
});

test("a linked worktree is a repository of its own", async () => {
	const dir = repo();
	const tree = `${dir}-tree`;
	git(dir, "worktree", "add", "--quiet", "-b", "tree", tree);
	write(tree, "note.md", "changed in the worktree\n");
	const gitDir = git(tree, "rev-parse", "--absolute-git-dir");
	const committer = new Committer(tree);

	writeFileSync(join(gitDir, "index.lock"), "");
	assert.equal((await committer.commit()).kind, "skipped");
	rmSync(join(gitDir, "index.lock"));
	assert.equal((await committer.commit()).kind, "committed");
	assert.equal(git(dir, "rev-list", "--count", "main"), "1");
	assert.equal(git(dir, "rev-list", "--count", "tree"), "2");
	remove(dir, tree);
});

test("a round with 3,000 changed files uses one status call and no call per file", async () => {
	const dir = repo();
	for (let i = 0; i < 3000; i++) write(dir, `notes/${i % 30}/note ${i}.md`, `note ${i}\n`);
	const log = join(dir, "..", `${dir.split("/").pop()}-calls.log`);
	const shim = `${log}.sh`;
	writeFileSync(shim, `#!/bin/sh\nprintf '%s\\n' "$1" >> '${log}'\nexec git "$@"\n`);
	chmodSync(shim, 0o755);

	const committer = new Committer(dir, shim);
	assert.equal((await committer.commit()).kind, "committed");
	assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["rev-parse", "status", "add", "diff", "commit", "rev-parse"]);
	assert.equal(git(dir, "show", "--name-only", "--format=", "HEAD").split("\n").length, 3000);

	writeFileSync(log, "");
	assert.deepEqual(await committer.commit(), { kind: "nothing" });
	assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), ["rev-parse", "status"]);
	remove(dir, log, shim);
});

test("status output is read per record, renames included", () => {
	assert.deepEqual(summarizeStatus(""), { changed: 0, staged: 0, conflicted: false });
	assert.deepEqual(summarizeStatus(" M a.md\0?? b.md\0"), { changed: 2, staged: 0, conflicted: false });
	assert.deepEqual(summarizeStatus("R  new.md\0old.md\0 M M  odd name.md\0"), { changed: 2, staged: 1, conflicted: false });
	assert.deepEqual(summarizeStatus("M  a.md\0AM b.md\0D  c.md\0"), { changed: 3, staged: 3, conflicted: false });
	assert.deepEqual(summarizeStatus("UU a.md\0AA b.md\0"), { changed: 2, staged: 0, conflicted: true });
	// A rename seen in the working tree only: the old path is not a record.
	assert.deepEqual(summarizeStatus(" R Renamed.md\0Untitled.md\0"), { changed: 1, staged: 0, conflicted: false });
	assert.deepEqual(summarizeStatus(" C Copy.md\0AA.md\0?? new.md\0"), { changed: 2, staged: 0, conflicted: false });
});
