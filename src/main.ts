import { FileSystemAdapter, Notice, Plugin } from "obsidian";
import { Committer } from "./commit.ts";
import { lastCommitText, report } from "./report.ts";
import type { Shown } from "./report.ts";

const INTERVAL_MS = 5 * 60 * 1000;

export default class AutoCommitPlugin extends Plugin {
	private committer: Committer | null = null;
	private statusEl: HTMLElement | null = null;
	private shown: Shown = { lastAt: null, lastError: "" };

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
		if (last.kind === "error") {
			this.statusEl?.setText(`Commit failed: ${last.message}`);
		} else {
			this.shown = { lastAt: last.at, lastError: "" };
			this.statusEl?.setText(lastCommitText(last.at, new Date()));
		}
	}

	private async run(manual: boolean): Promise<void> {
		if (!this.committer) return;
		const outcome = await this.committer.commit();
		const result = report(outcome, manual, this.shown, new Date());
		this.shown = result.shown;
		if (result.status !== null) this.statusEl?.setText(result.status);
		if (result.notice !== null) new Notice(result.notice);
	}
}
