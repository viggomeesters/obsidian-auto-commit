// Real, temporary Git repositories under ~/.cache/obsidian-auto-commit/test/.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const cache = join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "obsidian-auto-commit", "test");
mkdirSync(cache, { recursive: true });

// Keep the user's Git configuration, a surrounding repository and the
// environment of a Git hook out of the tests. The plugin inherits this too.
for (const name of Object.keys(process.env)) {
	if (name.startsWith("GIT_")) delete process.env[name];
}
process.env.GIT_CONFIG_GLOBAL = "/dev/null";
process.env.GIT_CONFIG_NOSYSTEM = "1";
process.env.GIT_CEILING_DIRECTORIES = realpathSync(cache);

export function git(dir: string, ...args: string[]): string {
	return execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trimEnd();
}

/** Like `git`, for a command that is expected to stop with a conflict. */
export function gitFails(dir: string, ...args: string[]): void {
	try {
		git(dir, ...args);
	} catch {
		return;
	}
	throw new Error(`git ${args.join(" ")} was expected to fail`);
}

export function write(dir: string, path: string, text: string): void {
	mkdirSync(dirname(join(dir, path)), { recursive: true });
	writeFileSync(join(dir, path), text);
}

// Everything a test makes lives in one folder per run, removed when the run
// ends, also after a failing test.
const run = realpathSync(mkdtempSync(join(cache, "run-")));
process.on("exit", () => rmSync(run, { recursive: true, force: true }));

export function emptyDir(): string {
	return mkdtempSync(join(run, "repo-"));
}

/** A repository with one commit: `note.md` and `other.md`. */
export function repo(): string {
	const dir = emptyDir();
	git(dir, "init", "--quiet", "--initial-branch=main");
	git(dir, "config", "user.name", "Test Person");
	git(dir, "config", "user.email", "test@example.invalid");
	write(dir, "note.md", "first\n");
	write(dir, "other.md", "first\n");
	git(dir, "add", "--all");
	git(dir, "commit", "--quiet", "--message", "start");
	return dir;
}

export function commitCount(dir: string): number {
	return Number(git(dir, "rev-list", "--count", "HEAD"));
}

export function remove(...dirs: string[]): void {
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
}
