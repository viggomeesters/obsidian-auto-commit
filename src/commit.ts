// One commit round, free of Obsidian so it is tested against real repositories.
import { access, realpath } from "node:fs/promises";
import { join } from "node:path";
import { commitMessage } from "./format.ts";
import { GitError, runGit } from "./git.ts";
import type { GitCommand, GitOutput } from "./git.ts";

export type Outcome =
	| { kind: "committed"; hash: string; message: string; at: Date }
	/** Nothing changed since the last commit. */
	| { kind: "nothing" }
	/** Another Git operation is going on; the next round tries again. */
	| { kind: "skipped"; reason: string }
	/** A round of this plugin is still running. */
	| { kind: "busy" }
	| { kind: "error"; message: string };

export type LastCommit = { kind: "last"; at: Date | null } | { kind: "error"; message: string };

/** Files and folders in the Git directory that mean "an operation is going on". */
const MARKERS: readonly (readonly [string, string])[] = [
	["index.lock", "another Git process is running"],
	["MERGE_HEAD", "merge in progress"],
	["rebase-merge", "rebase in progress"],
	["rebase-apply", "rebase in progress"],
	["CHERRY_PICK_HEAD", "cherry-pick in progress"],
	["REVERT_HEAD", "revert in progress"],
	// Between the steps of a cherry-pick or revert of several commits.
	["sequencer", "cherry-pick or revert in progress"],
	["BISECT_LOG", "bisect in progress"],
];

export interface StatusSummary {
	changed: number;
	staged: number;
	conflicted: boolean;
}

/** Reads the output of `git status --porcelain=v1 -z`. */
export function summarizeStatus(output: string): StatusSummary {
	const summary: StatusSummary = { changed: 0, staged: 0, conflicted: false };
	const records = output.split("\0");
	for (let i = 0; i < records.length; i++) {
		const record = records[i] ?? "";
		if (record.length < 4) continue;
		const index = record.charAt(0);
		const tree = record.charAt(1);
		const pair = index + tree;
		summary.changed++;
		if (index === "U" || tree === "U" || pair === "AA" || pair === "DD") summary.conflicted = true;
		else if (index !== " " && index !== "?" && index !== "!") summary.staged++;
		// A rename or copy, in either column, is followed by a record with the old path.
		if (index === "R" || index === "C" || tree === "R" || tree === "C") i++;
	}
	return summary;
}

async function exists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}

class Skip extends Error {}
class Failure extends Error {}

function firstLine(text: string): string {
	const line = text.split("\n").find((part) => part.trim() !== "") ?? "";
	return line.trim().replace(/^(fatal|error): /, "").slice(0, 140);
}

function describe(error: unknown): Outcome {
	if (error instanceof Skip) return { kind: "skipped", reason: error.message };
	if (error instanceof Failure) return { kind: "error", message: error.message };
	if (error instanceof GitError) {
		if (error.failure === "not-found") return { kind: "error", message: "Git not found" };
		if (error.failure === "timeout") return { kind: "error", message: `git ${error.command} took too long` };
		// Another process took the lock between our look and our write.
		if (error.stderr.includes("index.lock")) return { kind: "skipped", reason: "another Git process is running" };
		const detail = firstLine(error.stderr);
		return { kind: "error", message: detail === "" ? `git ${error.command} failed` : `git ${error.command}: ${detail}` };
	}
	return { kind: "error", message: error instanceof Error ? error.message : String(error) };
}

export class Committer {
	private readonly dir: string;
	private readonly binary: string;
	private running = false;

	/** `dir` is the vault folder; `binary` is only replaced in tests. */
	constructor(dir: string, binary = "git") {
		this.dir = dir;
		this.binary = binary;
	}

	/** True while a round is running. */
	get busy(): boolean {
		return this.running;
	}

	/** Commits what there is to commit. Never runs twice at the same time. */
	async commit(now: () => Date = () => new Date()): Promise<Outcome> {
		if (this.running) return { kind: "busy" };
		this.running = true;
		try {
			return await this.round(now);
		} catch (error) {
			return describe(error);
		} finally {
			this.running = false;
		}
	}

	/** The time of the newest commit, or null in a repository without commits. */
	async lastCommit(): Promise<LastCommit> {
		try {
			await this.gitDir();
			const log = await this.git("log", ["-1", "--format=%ct"], [128]);
			const seconds = Number(log.stdout.trim());
			return { kind: "last", at: log.code === 0 && seconds > 0 ? new Date(seconds * 1000) : null };
		} catch (error) {
			const outcome = describe(error);
			return { kind: "error", message: outcome.kind === "error" ? outcome.message : "Git is busy" };
		}
	}

	private git(command: GitCommand, args: readonly string[], accept: readonly number[] = []): Promise<GitOutput> {
		return runGit(this.binary, this.dir, command, args, accept);
	}

	/** The Git directory, after checking that the vault is the top folder of a repository. */
	private async gitDir(): Promise<string> {
		const found = await this.git("rev-parse", ["--show-toplevel", "--absolute-git-dir"], [128]);
		if (found.code !== 0) {
			// Git has more reasons to refuse than "no repository": an owner it does not
			// trust, a broken configuration. Those keep Git's own words.
			const detail = firstLine(found.stderr);
			throw new Failure(/not a git repository/i.test(detail) || detail === "" ? "Not a Git repository" : detail);
		}
		const [top = "", gitDir = ""] = found.stdout.split("\n");
		// Staging everything is only safe when "everything" is the vault itself.
		if ((await realpath(top)) !== (await realpath(this.dir))) {
			throw new Failure("The vault is not the top folder of a Git repository");
		}
		return gitDir;
	}

	private async blocker(gitDir: string): Promise<void> {
		for (const [name, reason] of MARKERS) {
			if (await exists(join(gitDir, name))) throw new Skip(reason);
		}
	}

	private async round(now: () => Date): Promise<Outcome> {
		const gitDir = await this.gitDir();
		await this.blocker(gitDir);

		// The one status call of the round: the whole tree at once, never per file.
		const status = summarizeStatus((await this.git("status", ["--porcelain=v1", "-z"])).stdout);
		if (status.changed === 0) return { kind: "nothing" };
		if (status.conflicted) throw new Skip("unresolved conflicts");

		// Status can take seconds in a large vault: look again before writing.
		await this.blocker(gitDir);
		const stageAll = status.staged === 0;
		if (stageAll) {
			await this.git("add", ["--all"]);
			// Changes that Git cannot stage (a nested repository with edits) leave the index as it was.
			const staged = await this.git("diff", ["--cached", "--quiet"], [1]);
			if (staged.code === 0) return { kind: "nothing" };
		}

		const at = now();
		const message = commitMessage(at);
		try {
			await this.blocker(gitDir);
			await this.git("commit", ["--quiet", "--message", message]);
		} catch (error) {
			// Take our own staging back, or the next round would mistake it for the
			// user's and commit a stale snapshot. The index was equal to the last
			// commit before `add`, so this restores it; the files are not touched.
			if (stageAll) await this.git("reset", ["--quiet"]).catch(() => undefined);
			throw error;
		}
		const hash = (await this.git("rev-parse", ["--short", "HEAD"])).stdout.trim();
		return { kind: "committed", hash, message, at };
	}
}
