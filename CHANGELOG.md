# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-22

### Added

- Optional push: the setting **Push after commit** (off by default) pushes the branch you set (default `main`) to the remote you set (default `legion`) after each commit, in the background. Only when that branch is checked out, never forced and never a pull; SSH gets a five-second connect timeout, keepalives and no password prompt, and a push stops after ten minutes. A failure shows one notice and is retried in the next round (#16).
- The command **Push now** (`auto-commit:push`) (#16).

## [0.1.0] - 2026-12-14

The first release.

### Added

- A commit of the vault every five minutes, with the message `vault backup: YYYY-MM-DD HH:mm:ss` in local time, only when something changed (#1).
- The command **Commit changes** (`auto-commit:commit`) to commit at once (#1).
- The last commit, a skipped round or an error in the status bar; errors also as a notice, at startup too (#1).
- What is already staged is committed as it is; with nothing staged, all changes are staged and committed (#1).
- A round is skipped while another Git operation is going on: an `index.lock`, a merge, rebase, cherry-pick, revert or bisect (#1).
- A commit that Git refuses leaves no staging of the plugin behind (#1).
- Large vaults: staging may take up to an hour, so the first commit of a vault of 190,000 files can finish, and a round that takes longer than three seconds shows "Committing…" in the status bar (#3).
- Needs Obsidian 1.15.1 or later, the version it was tested on (#5).
