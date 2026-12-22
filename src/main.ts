import { FileSystemAdapter, Notice, Plugin } from "obsidian";
import { Committer } from "./commit.ts";
import { Pusher } from "./push.ts";
import { lastCommitText, pushReport, report } from "./report.ts";
import type { Report, Shown } from "./report.ts";
import { AutoCommitSettingTab, readSettings } from "./settings.ts";
import type { Settings } from "./settings.ts";

const INTERVAL_MS = 5 * 60 * 1000;
/** A round that is still running after this long says so in the status bar. */
const SLOW_MS = 3000;

export default class AutoCommitPlugin extends Plugin {
	settings: Settings = readSettings(null);
	private committer: Committer | null = null;
	private pusher: Pusher | null = null;
	private statusEl: HTMLElement | null = null;
	private shown: Shown = { lastAt: null, lastError: "" };
	private reported = false;
	private lastPushError = "";
	/** The last push failed, so a round without a new commit tries again. */
	private pushPending = false;
	/** A commit came in while a push was running: push once more when it ends. */
	private pushAgain = false;

	async onload(): Promise<void> {
		this.settings = readSettings(await this.loadData());
		this.statusEl = this.addStatusBarItem();
		const adapter = this.app.vault.adapter;
		if (adapter instanceof FileSystemAdapter) {
			this.committer = new Committer(adapter.getBasePath());
			this.pusher = new Pusher(adapter.getBasePath());
		}

		this.addCommand({
			id: "commit",
			name: "Commit changes",
			callback: () => void this.run(true),
		});
		this.addCommand({
			id: "push",
			name: "Push now",
			callback: () => void this.push(true),
		});
		this.addSettingTab(new AutoCommitSettingTab(this.app, this));
		this.registerInterval(window.setInterval(() => void this.run(false), INTERVAL_MS));
		this.app.workspace.onLayoutReady(() => void this.showLastCommit());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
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
		// In the background: the next round does not wait for the remote.
		const retry = outcome.kind === "nothing" && this.pushPending;
		if (this.settings.pushAfterCommit && (outcome.kind === "committed" || retry)) void this.push(false);
	}

	private async push(manual: boolean): Promise<void> {
		if (!this.pusher) return;
		const { remote, branch } = this.settings;
		const outcome = await this.pusher.push(remote, branch);
		if (outcome.kind === "busy") {
			// The running push may have started before the newest commit.
			this.pushAgain = true;
			if (manual) new Notice(pushReport(outcome, manual, remote, branch, this.lastPushError).notice ?? "");
			return;
		}
		if (outcome.kind === "error") this.pushPending = true;
		if (outcome.kind === "pushed" || outcome.kind === "up-to-date") this.pushPending = false;
		const result = pushReport(outcome, manual, remote, branch, this.lastPushError);
		this.lastPushError = result.lastError;
		if (result.notice !== null) new Notice(result.notice);
		if (this.pushAgain) {
			this.pushAgain = false;
			void this.push(false);
		}
	}
}
