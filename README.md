![Auto Commit, a plugin for Obsidian: your vault, saved to Git every five minutes. Nothing leaves your computer. A timeline of backups five minutes apart ends in the status bar text "Last commit 14:15".](docs/images/hero.svg)

**[Get started](#get-started)** · A plugin for Obsidian · [Version 0.2.0](https://github.com/viggomeesters/obsidian-auto-commit/releases/latest) · Needs Obsidian 1.15.1 or later · Desktop only, tested on Linux

## See it

![A small Obsidian window with a daily note open; the status bar at the bottom reads "Last commit" with the time of the latest backup](docs/images/status-bar-dark.png)

The status bar shows when your vault was last saved.

![The same window after the command was used: a notice in the top corner says "Committed" with the short code of the new commit](docs/images/committed-dark.png)

Run **Commit changes** when you do not want to wait for the next round. The notice names the new commit.

![The same window in a light theme, the status bar reading "Commit skipped: merge in progress"](docs/images/skipped-light.png)

While you are in the middle of a merge or another Git job, the plugin waits and says so.

## Who it is for

You keep your vault in a Git repository as a safety net: a history you can go back to when a note is lost or an edit went wrong. You want that history to grow by itself while you write, and you do not want a plugin that also syncs, pulls or shows panels you never open.

- **It just happens.** Every five minutes your changes become a commit named `vault backup: 2026-12-13 14:05:02`. No changes, no commit.
- **It stays out of your way.** When you staged files yourself, it commits exactly those. When Git is busy with something else, it waits for the next round.
- **It stays local, unless you say otherwise.** Out of the box it never pushes, pulls or fetches. Turn on **Push after commit** and each new commit also goes to one remote, in the background.

## Get started

Your vault folder has to be a Git repository already (`git init` in the vault folder) and `git` has to be installed. The plugin needs Obsidian 1.15.1 or later, the version it was tested on.

1. In Obsidian, open *Settings → Community plugins*, turn on community plugins if they are off and choose **Browse**.
2. Search for **Auto Commit** and choose **Install**.
3. Choose **Enable**. The status bar shows the last commit.

The plugin is in Obsidian's [community plugin list](https://community.obsidian.md/plugins/auto-commit), so updates arrive through Obsidian. To install it by hand instead: download `main.js` and `manifest.json` from the [latest release](https://github.com/viggomeesters/obsidian-auto-commit/releases/latest), put both in a new folder `<your vault>/.obsidian/plugins/auto-commit/` and turn on **Auto Commit** under *Settings → Community plugins*.

There is nothing to set up. To commit with a key, give the command **Auto Commit: Commit changes** a hotkey under *Settings → Hotkeys*; its id is `auto-commit:commit`. The plugin sets no hotkey of its own.

### Push to a remote (optional)

Under *Settings → Auto Commit*, turn on **Push after commit** and fill in the remote (default `legion`) and branch (default `main`). After each commit, automatic or by the command, the plugin runs `git push <remote> refs/heads/<branch>:refs/heads/<branch>` in the background:

- Only when that branch is checked out; on another branch nothing is pushed.
- Never forced and never a pull: when the remote has commits you do not have, the push is refused and you sort it out in Git yourself.
- SSH gets a five-second connect timeout, keepalives and `BatchMode=yes`, so an unreachable remote fails within seconds and a dead link within a minute and never asks for a password; a push that is still running after ten minutes is stopped. Nothing waits for it. Use a key that needs no typing, set in `~/.ssh/config` or your SSH agent: these options go in through `GIT_SSH_COMMAND`, which replaces a `core.sshCommand` in your Git configuration (a `GIT_SSH_COMMAND` you set yourself is kept).
- A failure shows one notice; the same failure is not shown again until a push works. The next round tries again, also when nothing new was committed.

The command **Push now** (`auto-commit:push`) pushes at once and always says how it went.

## Under the hood

Each round asks Git once what changed in the whole vault and commits it; all of that happens in the background, also in a vault with a hundred thousand files.

**What gets committed.** If something is already staged, exactly that is committed and nothing is added to it. If nothing is staged, every change is staged and committed. If a `.git/index.lock` exists, or a merge, rebase, cherry-pick, revert or bisect is in progress, the round is skipped; the plugin never removes a lock.

- [How it works: the Git calls, what is committed, when a round is skipped, every message and the limits](docs/how-it-works.md)
- [Development](CONTRIBUTING.md)
- [Making the screenshots again](docs/screenshots.md)

## Status and privacy

Version 0.1.0 is the first release; see the [changelog](CHANGELOG.md). It is in Obsidian's community plugin list: installed from there, it gets its updates through Obsidian; installed by hand, updates do not arrive by themselves. The plugin has no history or diff view.

No telemetry. The plugin runs the `git` program on your computer in the vault folder, with a fixed list of commands and no shell. It reaches the network only through `git push`, and only when you turned on **Push after commit** or run **Push now**.

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
