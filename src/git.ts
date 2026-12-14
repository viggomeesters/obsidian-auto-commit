// The only place that starts a process. Git runs as a program with a list of
// arguments, never through a shell, and only the subcommands listed here exist:
// nothing in this plugin can send or receive commits.
import { execFile } from "node:child_process";

export const GIT_COMMANDS = ["rev-parse", "status", "add", "diff", "commit", "reset", "log"] as const;
export type GitCommand = (typeof GIT_COMMANDS)[number];

/** Two minutes for most calls; `status` was measured at 0.4 to 1.1 seconds in a vault of 190,000 files. */
const TIMEOUT_MS = 120_000;
/**
 * The first commit of a large vault stages every file, which was measured at
 * over two minutes; stopping Git there would mean the first backup never gets
 * made. So staging gets an hour. The commit itself took under two seconds, and
 * gets ten minutes for the hooks of the repository.
 */
const ADD_TIMEOUT_MS = 3_600_000;
const COMMIT_TIMEOUT_MS = 600_000;

export function timeoutFor(command: GitCommand): number {
	if (command === "add") return ADD_TIMEOUT_MS;
	return command === "commit" ? COMMIT_TIMEOUT_MS : TIMEOUT_MS;
}

export type GitFailure = "not-found" | "timeout" | "failed";

export class GitError extends Error {
	readonly failure: GitFailure;
	readonly command: GitCommand;
	readonly code: number | null;
	readonly stderr: string;

	constructor(failure: GitFailure, command: GitCommand, code: number | null, stderr: string) {
		super(`git ${command}: ${failure}`);
		this.failure = failure;
		this.command = command;
		this.code = code;
		this.stderr = stderr;
	}
}

export interface GitOutput {
	code: number;
	stdout: string;
	stderr: string;
}

/**
 * Runs `git <command> <args>` in `cwd` without blocking. Resolves for exit code
 * 0 and for the codes in `accept`; rejects with a GitError otherwise.
 */
export function runGit(
	binary: string,
	cwd: string,
	command: GitCommand,
	args: readonly string[] = [],
	accept: readonly number[] = [],
): Promise<GitOutput> {
	if (!GIT_COMMANDS.includes(command)) {
		return Promise.reject(new Error(`git ${String(command)} is not allowed`));
	}
	return new Promise((resolve, reject) => {
		execFile(
			binary,
			[command, ...args],
			{
				cwd,
				encoding: "utf8",
				maxBuffer: Infinity,
				timeout: timeoutFor(command),
				windowsHide: true,
				// No optional index refresh by `status` (it would take the index lock
				// another Git process may want), never a prompt in a terminal, and
				// Git's messages in English so they can be recognised.
				env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LANGUAGE: "en" },
			},
			(error, stdout, stderr) => {
				if (!error) {
					resolve({ code: 0, stdout, stderr });
				} else if (error.code === "ENOENT") {
					reject(new GitError("not-found", command, null, ""));
				} else if (error.killed) {
					reject(new GitError("timeout", command, null, stderr));
				} else if (typeof error.code === "number" && accept.includes(error.code)) {
					resolve({ code: error.code, stdout, stderr });
				} else {
					reject(new GitError("failed", command, typeof error.code === "number" ? error.code : null, stderr));
				}
			},
		);
	});
}
