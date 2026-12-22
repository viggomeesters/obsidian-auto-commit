// The only place that starts a process. Git runs as a program with a list of
// arguments, never through a shell, and only the subcommands listed here exist.
// The one that talks to another repository is `push`, and only in the single
// form that `pushArgs` builds: one branch to the same branch, never forced.
// Nothing in this plugin can receive commits.
import { execFile } from "node:child_process";

export const GIT_COMMANDS = ["rev-parse", "status", "add", "diff", "commit", "reset", "log", "push"] as const;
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
/**
 * A push runs in the background and may carry large attachments over a slow
 * link, so it gets as long as a commit. An unreachable remote fails much sooner
 * through the SSH options in `gitEnv`.
 */
const PUSH_TIMEOUT_MS = 600_000;

export function timeoutFor(command: GitCommand): number {
	if (command === "add") return ADD_TIMEOUT_MS;
	if (command === "push") return PUSH_TIMEOUT_MS;
	return command === "commit" ? COMMIT_TIMEOUT_MS : TIMEOUT_MS;
}

/**
 * A remote or branch name the plugin passes to Git: letters, digits and
 * `. _ / -`, not starting with `-` (an option) and without `+` (a forced
 * update) or `:` (another destination, or a deletion).
 */
export function validName(name: string): boolean {
	return /^[A-Za-z0-9._/][A-Za-z0-9._/-]*$/.test(name) && !name.includes("..") && !name.endsWith("/") && !name.endsWith(".lock");
}

/** The only push there is: `<branch>` to the same branch on `<remote>`, never forced. */
export function pushArgs(remote: string, branch: string): string[] {
	if (!validName(remote) || !validName(branch)) throw new Error("Invalid remote or branch name");
	return ["--porcelain", remote, `refs/heads/${branch}:refs/heads/${branch}`];
}

function isPushArgs(args: readonly string[]): boolean {
	const [flag, remote = "", refspec = "", ...rest] = args;
	if (flag !== "--porcelain" || rest.length > 0 || !validName(remote)) return false;
	const match = refspec.match(/^refs\/heads\/([^:]+):refs\/heads\/([^:]+)$/);
	return match !== null && match[1] === match[2] && validName(match[1] ?? "");
}

/**
 * The environment for Git. A push gets SSH settings that make an unreachable
 * remote fail within seconds and never wait for a password, unless the user
 * set `GIT_SSH_COMMAND` themselves.
 */
/** Fail within seconds when the remote is unreachable or the link dies, and never ask for a password. */
export const PUSH_SSH_COMMAND = "ssh -o ConnectTimeout=5 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o BatchMode=yes";

export function gitEnv(command: GitCommand, base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	// No optional index refresh by `status` (it would take the index lock
	// another Git process may want), never a prompt in a terminal, and
	// Git's messages in English so they can be recognised.
	const env: NodeJS.ProcessEnv = { ...base, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LANGUAGE: "en" };
	if (command === "push" && (base.GIT_SSH_COMMAND ?? "") === "") {
		env.GIT_SSH_COMMAND = PUSH_SSH_COMMAND;
	}
	return env;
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
	if (command === "push" && !isPushArgs(args)) {
		return Promise.reject(new Error("git push is only allowed as one branch to the same branch, without force"));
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
				env: gitEnv(command, process.env),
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
