// The push settings: off by default, so the plugin stays local until you turn it on.
import { PluginSettingTab } from "obsidian";
import type { App, Plugin, SettingDefinitionItem } from "obsidian";
import { validName } from "./git.ts";

export interface Settings {
	pushAfterCommit: boolean;
	remote: string;
	branch: string;
}

export const DEFAULT_SETTINGS: Settings = { pushAfterCommit: false, remote: "legion", branch: "main" };

/** Saved data with anything missing or of the wrong type replaced by the default. */
export function readSettings(data: unknown): Settings {
	const saved = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
	const text = (value: unknown, fallback: string): string => (typeof value === "string" && validName(value) ? value : fallback);
	return {
		pushAfterCommit: typeof saved.pushAfterCommit === "boolean" ? saved.pushAfterCommit : DEFAULT_SETTINGS.pushAfterCommit,
		remote: text(saved.remote, DEFAULT_SETTINGS.remote),
		branch: text(saved.branch, DEFAULT_SETTINGS.branch),
	};
}

export interface SettingsHost extends Plugin {
	settings: Settings;
	saveSettings(): Promise<void>;
}

function checkName(kind: string): (value: string) => string | void {
	return (value) => (validName(value.trim()) ? undefined : `Not a valid ${kind} name`);
}

export class AutoCommitSettingTab extends PluginSettingTab {
	private readonly host: SettingsHost;

	constructor(app: App, host: SettingsHost) {
		super(app, host);
		this.host = host;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Push after commit",
				desc: "After each commit, push the branch below to the remote below, in the background. Only when that branch is checked out; never forced, and it never pulls.",
				control: { type: "toggle", key: "pushAfterCommit", defaultValue: DEFAULT_SETTINGS.pushAfterCommit },
			},
			{
				name: "Remote",
				desc: "The name of a remote of the vault's repository, as in git remote.",
				control: { type: "text", key: "remote", placeholder: DEFAULT_SETTINGS.remote, validate: checkName("remote") },
			},
			{
				name: "Branch",
				desc: "Pushed to the branch of the same name on the remote.",
				control: { type: "text", key: "branch", placeholder: DEFAULT_SETTINGS.branch, validate: checkName("branch") },
			},
		];
	}

	getControlValue(key: string): unknown {
		return this.host.settings[key as keyof Settings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		this.host.settings = readSettings({ ...this.host.settings, [key]: typeof value === "string" ? value.trim() : value });
		await this.host.saveSettings();
	}
}
