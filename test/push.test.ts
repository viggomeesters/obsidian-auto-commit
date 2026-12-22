import assert from "node:assert/strict";
import { test } from "node:test";
import { Committer } from "../src/commit.ts";
import { gitEnv } from "../src/git.ts";
import { Pusher } from "../src/push.ts";
import { pushReport } from "../src/report.ts";
import { emptyDir, git, remove, repo, write } from "./helpers.ts";

/** A vault repository with a bare remote called `legion`, level with it. */
function withRemote(): { dir: string; bare: string } {
	const dir = repo();
	const bare = emptyDir();
	git(bare, "init", "--quiet", "--bare", "--initial-branch=main");
	git(dir, "remote", "add", "legion", bare);
	git(dir, "push", "--quiet", "legion", "main");
	return { dir, bare };
}

test("a commit is pushed to the same branch on the remote", async () => {
	const { dir, bare } = withRemote();
	write(dir, "note.md", "changed\n");
	assert.equal((await new Committer(dir).commit()).kind, "committed");
	assert.deepEqual(await new Pusher(dir).push("legion", "main"), { kind: "pushed" });
	assert.equal(git(bare, "rev-parse", "main"), git(dir, "rev-parse", "HEAD"));
	// Nothing new: up to date.
	assert.deepEqual(await new Pusher(dir).push("legion", "main"), { kind: "up-to-date" });
	remove(dir, bare);
});

test("another branch checked out: nothing is pushed", async () => {
	const { dir, bare } = withRemote();
	const before = git(bare, "rev-parse", "main");
	git(dir, "switch", "--quiet", "-c", "draft");
	write(dir, "note.md", "draft\n");
	await new Committer(dir).commit();
	assert.deepEqual(await new Pusher(dir).push("legion", "main"), { kind: "other-branch", current: "draft" });
	git(dir, "switch", "--quiet", "--detach", "HEAD");
	assert.deepEqual(await new Pusher(dir).push("legion", "main"), { kind: "other-branch", current: "a detached HEAD" });
	assert.equal(git(bare, "rev-parse", "main"), before);
	remove(dir, bare);
});

test("a remote that moved on is not overwritten", async () => {
	const { dir, bare } = withRemote();
	const other = `${dir}-other`;
	git(bare, "clone", "--quiet", bare, other);
	git(other, "config", "user.name", "Other");
	git(other, "config", "user.email", "other@example.invalid");
	write(other, "other.md", "theirs\n");
	git(other, "commit", "--quiet", "--all", "--message", "theirs");
	git(other, "push", "--quiet", "origin", "main");
	const theirs = git(bare, "rev-parse", "main");

	write(dir, "note.md", "mine\n");
	await new Committer(dir).commit();
	const outcome = await new Pusher(dir).push("legion", "main");
	assert.equal(outcome.kind, "error");
	assert.match(outcome.kind === "error" ? outcome.message : "", /rejected/);
	assert.equal(git(bare, "rev-parse", "main"), theirs);
	remove(dir, bare, other);
});

test("a missing remote or an invalid name is an error, not a push", async () => {
	const { dir, bare } = withRemote();
	const missing = await new Pusher(dir).push("nowhere", "main");
	assert.equal(missing.kind, "error");
	assert.deepEqual(await new Pusher(dir).push("--force", "main"), { kind: "error", message: 'Invalid remote name "--force"' });
	assert.deepEqual(await new Pusher(dir).push("legion", "+main"), { kind: "error", message: 'Invalid branch name "+main"' });
	remove(dir, bare);
});

test("a Git directory outside the vault works, as for the commit", async () => {
	const dir = emptyDir();
	const store = `${emptyDir()}/vault.git`;
	git(dir, "init", "--quiet", "--initial-branch=main", `--separate-git-dir=${store}`);
	git(dir, "config", "user.name", "Test Person");
	git(dir, "config", "user.email", "test@example.invalid");
	const bare = emptyDir();
	git(bare, "init", "--quiet", "--bare", "--initial-branch=main");
	git(dir, "remote", "add", "legion", bare);
	write(dir, "note.md", "first\n");
	assert.equal((await new Committer(dir).commit()).kind, "committed");
	assert.deepEqual(await new Pusher(dir).push("legion", "main"), { kind: "pushed" });
	assert.equal(git(bare, "rev-parse", "main"), git(dir, "rev-parse", "HEAD"));
	remove(dir, bare, store);
});

test("a push gets an SSH connect timeout, keepalives and batch mode, unless the user set their own", () => {
	const env = gitEnv("push", {});
	assert.equal(env.GIT_SSH_COMMAND, "ssh -o ConnectTimeout=5 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o BatchMode=yes");
	assert.equal(env.GIT_TERMINAL_PROMPT, "0");
	// The user's own SSH command wins; other calls get none.
	assert.equal(gitEnv("push", { GIT_SSH_COMMAND: "ssh -i key" }).GIT_SSH_COMMAND, "ssh -i key");
	assert.equal(gitEnv("commit", {}).GIT_SSH_COMMAND, undefined);
});

test("a push is never run twice at the same time", async () => {
	const { dir, bare } = withRemote();
	const pusher = new Pusher(dir);
	const first = pusher.push("legion", "main");
	assert.deepEqual(await pusher.push("legion", "main"), { kind: "busy" });
	await first;
	remove(dir, bare);
});

test("an automatic push is quiet unless it fails, and a failure is shown once in a row", () => {
	assert.equal(pushReport({ kind: "pushed" }, false, "legion", "main", "").notice, null);
	assert.equal(pushReport({ kind: "pushed" }, true, "legion", "main", "").notice, "Pushed to legion/main");
	assert.equal(pushReport({ kind: "up-to-date" }, true, "legion", "main", "").notice, "legion/main is up to date");
	assert.equal(pushReport({ kind: "other-branch", current: "draft" }, false, "legion", "main", "").notice, null);
	assert.equal(pushReport({ kind: "other-branch", current: "draft" }, true, "legion", "main", "").notice, "Not pushed: on draft, not main");

	const down = { kind: "error", message: "ssh: connect to host legion port 22: Operation timed out" } as const;
	const first = pushReport(down, false, "legion", "main", "");
	assert.equal(first.notice, "Push to legion failed: ssh: connect to host legion port 22: Operation timed out");
	const second = pushReport(down, false, "legion", "main", first.lastError);
	assert.equal(second.notice, null);
	// The command always answers, and a success clears the memory.
	assert.notEqual(pushReport(down, true, "legion", "main", first.lastError).notice, null);
	assert.equal(pushReport({ kind: "pushed" }, false, "legion", "main", first.lastError).lastError, "");
});
