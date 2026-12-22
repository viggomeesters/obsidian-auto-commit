// One push of the configured branch, free of Obsidian so it is tested against
// real repositories. It runs Git the same way as a commit round: same program,
// same folder, same environment, so a Git directory outside the vault (a `.git`
// file or GIT_DIR) works the same.
import { GitError, pushArgs, runGit, validName } from "./git.ts";

export type PushOutcome =
	| { kind: "pushed" }
	/** The remote already had this commit. */
	| { kind: "up-to-date" }
	/** HEAD is not the configured branch; nothing was pushed. */
	| { kind: "other-branch"; current: string }
	/** A push of this plugin is still running. */
	| { kind: "busy" }
	| { kind: "error"; message: string };

function firstLine(text: string): string {
	const line = text.split("\n").find((part) => part.trim() !== "") ?? "";
	return line.trim().replace(/^(fatal|error): /, "").slice(0, 140);
}

/** Git's `--porcelain` output has one line per ref: a flag, the refspec and a summary. */
function rejection(stdout: string): string {
	for (const line of stdout.split("\n")) {
		const [flag, , summary = ""] = line.split("\t");
		if (flag === "!") return summary.replace(/^\[rejected\] /, "rejected ").trim();
	}
	return "";
}

function describe(error: unknown): PushOutcome {
	if (error instanceof GitError) {
		if (error.failure === "not-found") return { kind: "error", message: "Git not found" };
		if (error.failure === "timeout") return { kind: "error", message: "git push took too long" };
		const detail = firstLine(error.stderr);
		return { kind: "error", message: detail === "" ? `git ${error.command} failed` : detail };
	}
	return { kind: "error", message: error instanceof Error ? error.message : String(error) };
}

export class Pusher {
	private readonly dir: string;
	private readonly binary: string;
	private running = false;

	/** `dir` is the vault folder; `binary` is only replaced in tests. */
	constructor(dir: string, binary = "git") {
		this.dir = dir;
		this.binary = binary;
	}

	get busy(): boolean {
		return this.running;
	}

	/** Pushes `branch` to the same branch on `remote`, if HEAD is that branch. Never forced. */
	async push(remote: string, branch: string): Promise<PushOutcome> {
		if (this.running) return { kind: "busy" };
		if (!validName(remote)) return { kind: "error", message: `Invalid remote name "${remote}"` };
		if (!validName(branch)) return { kind: "error", message: `Invalid branch name "${branch}"` };
		this.running = true;
		try {
			const head = await runGit(this.binary, this.dir, "rev-parse", ["--symbolic-full-name", "HEAD"], [128]);
			if (head.code !== 0) return { kind: "error", message: firstLine(head.stderr) || "Not a Git repository" };
			const ref = head.stdout.trim();
			if (ref !== `refs/heads/${branch}`) {
				return { kind: "other-branch", current: ref.startsWith("refs/heads/") ? ref.slice(11) : "a detached HEAD" };
			}
			// Exit code 1 with a rejected ref is still an answer from the remote.
			const result = await runGit(this.binary, this.dir, "push", pushArgs(remote, branch), [1]);
			if (result.code !== 0) {
				const reason = rejection(result.stdout) || firstLine(result.stderr);
				return { kind: "error", message: reason === "" ? "git push failed" : reason };
			}
			const upToDate = result.stdout.split("\n").some((line) => line.startsWith("=\t"));
			return upToDate ? { kind: "up-to-date" } : { kind: "pushed" };
		} catch (error) {
			return describe(error);
		} finally {
			this.running = false;
		}
	}
}
