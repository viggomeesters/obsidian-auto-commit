import { FileSystemAdapter, Notice, Plugin } from "obsidian";
import { Committer } from "./commit.ts";
import { lastCommitText, report } from "./report.ts";
import type { Report, Shown } from "./report.ts";

const INTERVAL_MS = 5 * 60 * 1000;
/** A round that is still running after this long says so in the status bar. */
const SLOW_MS = 3000;

export default class AutoCommitPlugin extends Plugin {
	private committer: Committer | null = null;
	private statusEl: HTMLElement | null = null;
	private shown: Shown = { lastAt: null, lastError: "" };
	private reported = false;

	onload(): void {
		this.statusEl = this.addStatusBarItem();
		const adapter = this.app.vault.adapter;
		if (adapter instanceof FileSystemAdapter) this.committer = new Committer(adapter.getBasePath());

		this.addCommand({
			id: "commit",
			name: "Commit changes",
			callback: () => void this.run(true),
		});
		this.registerInterval(window.setInterval(() => void this.run(false), INTERVAL_MS));
		this.app.workspace.onLayoutReady(() => void this.showLastCommit());
	}

	private async showLastCommit(): Promise<void> {
		if (!this.committer) return;
		const last = await this.committer.lastCommit();
		// A commit round that finished in the meantime knows better.
		if (this.reported) return;
		if (last.kind === "error") {
			this.show(report(last, false, this.shown, new Date()));
		} else {
			this.shown = { lastAt: last.at, lastError: "" };
			this.statusEl?.setText(lastCommitText(last.at, new Date()));
		}
	}

	private show(result: Report): void {
		this.shown = result.shown;
		if (result.status !== null) this.statusEl?.setText(result.status);
		if (result.notice !== null) new Notice(result.notice);
	}

	private async run(manual: boolean): Promise<void> {
		if (!this.committer) return;
		if (this.committer.busy) {
			this.show(report({ kind: "busy" }, manual, this.shown, new Date()));
			return;
		}
		// The first commit of a large vault takes minutes.
		const slow = window.setTimeout(() => this.statusEl?.setText("Committing…"), SLOW_MS);
		let outcome;
		try {
			outcome = await this.committer.commit();
		} finally {
			window.clearTimeout(slow);
		}
		this.reported = true;
		this.show(report(outcome, manual, this.shown, new Date()));
	}
}
