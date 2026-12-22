// What the user gets to see for an outcome, free of Obsidian so it is tested.
import { formatClock } from "./format.ts";
import type { Outcome } from "./commit.ts";
import type { PushOutcome } from "./push.ts";

export interface Shown {
	/** The last commit, or null when unknown; kept so the status bar can show it again. */
	lastAt: Date | null;
	/** The last error of an automatic round, so the same notice is not repeated every round. */
	lastError: string;
}

export interface Report {
	/** Status bar text; null leaves it as it is. */
	status: string | null;
	/** Notice text; null shows none. */
	notice: string | null;
	shown: Shown;
}

export function lastCommitText(at: Date | null, now: Date): string {
	return at === null ? "No commit yet" : `Last commit ${formatClock(at, now)}`;
}

/**
 * `manual` is true for the command. An automatic round stays quiet unless
 * something went wrong, and reports the same error only once in a row.
 */
export function report(outcome: Outcome, manual: boolean, shown: Shown, now: Date): Report {
	switch (outcome.kind) {
		case "committed": {
			const next = { lastAt: outcome.at, lastError: "" };
			return { status: lastCommitText(outcome.at, now), notice: manual ? `Committed ${outcome.hash}` : null, shown: next };
		}
		case "nothing":
			return {
				status: lastCommitText(shown.lastAt, now),
				notice: manual ? "No changes to commit" : null,
				shown: { lastAt: shown.lastAt, lastError: "" },
			};
		case "skipped": {
			const text = `Commit skipped: ${outcome.reason}`;
			return { status: text, notice: manual ? text : null, shown: { lastAt: shown.lastAt, lastError: "" } };
		}
		case "busy":
			return { status: null, notice: manual ? "A commit is already running" : null, shown };
		case "error": {
			const text = `Commit failed: ${outcome.message}`;
			const repeat = !manual && shown.lastError === outcome.message;
			return { status: text, notice: repeat ? null : text, shown: { lastAt: shown.lastAt, lastError: outcome.message } };
		}
	}
}

export interface PushReport {
	/** Notice text; null shows none. */
	notice: string | null;
	/** The last push error, so an automatic push does not repeat the same notice. */
	lastError: string;
}

/**
 * `manual` is true for **Push now**. An automatic push is silent when it works
 * or when HEAD is on another branch, and shows a failure once in a row.
 */
export function pushReport(outcome: PushOutcome, manual: boolean, remote: string, branch: string, lastError: string): PushReport {
	switch (outcome.kind) {
		case "pushed":
			return { notice: manual ? `Pushed to ${remote}/${branch}` : null, lastError: "" };
		case "up-to-date":
			return { notice: manual ? `${remote}/${branch} is up to date` : null, lastError: "" };
		case "other-branch":
			return { notice: manual ? `Not pushed: on ${outcome.current}, not ${branch}` : null, lastError };
		case "busy":
			return { notice: manual ? "A push is already running" : null, lastError };
		case "error": {
			const repeat = !manual && lastError === outcome.message;
			return { notice: repeat ? null : `Push to ${remote} failed: ${outcome.message}`, lastError: outcome.message };
		}
	}
}
