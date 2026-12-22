# How it works

## One round

Every five minutes, and when you run **Commit changes**, the plugin does one round in the vault folder. All Git calls are asynchronous, so Obsidian stays responsive while Git works.

| Step | Git call | Result |
| --- | --- | --- |
| 1 | `git rev-parse --show-toplevel --absolute-git-dir` | Not a repository, or the vault is not its top folder: an error. |
| 2 | none: a look in the Git directory | `index.lock`, a merge, rebase, cherry-pick, revert or bisect in progress: the round is skipped. |
| 3 | `git status --porcelain=v1 -z` | No changes: the round ends. Unresolved conflicts: skipped. |
| 4 | `git add --all`, then `git diff --cached --quiet` | Only when nothing was staged. |
| 5 | `git commit --quiet --message "vault backup: …"` | The commit. If Git refuses it after step 4, `git reset --quiet` takes the staging of step 4 back; your files are not touched. |
| 6 | `git rev-parse --short HEAD` | The short hash for the notice. |

A round without changes costs steps 1 to 3: one `git status` for the whole vault, never a call per file. `git status` runs with `GIT_OPTIONAL_LOCKS=0`, so it does not take the index lock that another Git program may be waiting for. The price: files whose timestamp changed but whose content did not (a sync tool can do that) are compared again every round until the next commit.

The look of step 2 is repeated right before step 4 and before step 5, because `git status` can take seconds in a large vault.

When Obsidian starts, one `git log -1` reads the time of the last commit for the status bar.

## Push (optional)

Off by default. With **Push after commit** on, a round that made a commit (or a round without changes after a push that failed) starts a push in the background; the next round does not wait for it.

| Step | Git call | Result |
| --- | --- | --- |
| 1 | `git rev-parse --symbolic-full-name HEAD` | Not `refs/heads/<branch>`: nothing is pushed, silently; the command says which branch is checked out. |
| 2 | `git push --porcelain <remote> refs/heads/<branch>:refs/heads/<branch>` | Pushed, up to date, or an error. |

The push uses the same `git` program, folder and environment as the commit, so a Git directory outside the vault (a `.git` file, or `GIT_DIR`) works the same. It gets `GIT_SSH_COMMAND="ssh -o ConnectTimeout=5 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o BatchMode=yes"` unless you set `GIT_SSH_COMMAND` yourself; that replaces a `core.sshCommand` from your Git configuration, so keep keys and host settings in `~/.ssh/config` or your SSH agent. A push is stopped after ten minutes. Two pushes never run at the same time: a commit made while one runs is pushed right after it.

| Situation | Notice |
| --- | --- |
| Pushed or up to date, after a commit | none |
| Another branch checked out, after a commit | none |
| Failed (unreachable, refused, no such remote) | `Push to <remote> failed: …`, once; the same failure again only after a push worked |
| **Push now** | always: `Pushed to legion/main`, `legion/main is up to date`, `Not pushed: on draft, not main`, or the failure |

## What gets committed

- **Something is staged** (you ran `git add` yourself, in a terminal or another tool): exactly that is committed. Other changes stay as they are, also later edits to a file you staged.
- **Nothing is staged**: every change in the vault is staged and committed: new, changed and deleted files, minus what `.gitignore` excludes.
- **Nothing changed**: no commit. The plugin never makes an empty commit.

The message is `vault backup: ` followed by the local date and time as `YYYY-MM-DD HH:mm:ss`. Git's own configuration applies: your name and email, commit signing and the hooks of the repository.

## When a round is skipped

The plugin never removes a lock or any other file in the Git directory. It skips the round, says why in the status bar and tries again five minutes later, or when you run the command.

| Found in the Git directory | Status bar |
| --- | --- |
| `index.lock` | Commit skipped: another Git process is running |
| `MERGE_HEAD` | Commit skipped: merge in progress |
| `rebase-merge` or `rebase-apply` | Commit skipped: rebase in progress |
| `CHERRY_PICK_HEAD` | Commit skipped: cherry-pick in progress |
| `REVERT_HEAD` | Commit skipped: revert in progress |
| `sequencer` | Commit skipped: cherry-pick or revert in progress |
| `BISECT_LOG` | Commit skipped: bisect in progress |
| files with unresolved conflicts | Commit skipped: unresolved conflicts |

A lock that appears between the look and the commit makes Git itself refuse; that also counts as skipped. A lock left behind by a crashed Git program keeps every round skipped until you remove it yourself.

Two rounds never run at the same time. The command during a running round answers "A commit is already running"; an automatic round during a running one does nothing.

## Messages

| Situation | Status bar | Notice |
| --- | --- | --- |
| Commit by the timer | Last commit 14:05 | none |
| Commit by the command | Last commit 14:05 | Committed 3f2a1bc |
| No changes, timer | Last commit 14:05 | none |
| No changes, command | Last commit 14:05 | No changes to commit |
| Skipped | Commit skipped: … | only for the command |
| Error | Commit failed: … | yes; the same error from the timer only once in a row |
| A round that runs longer than three seconds | Committing… | none; the command meanwhile answers "A commit is already running" |

The time has a date in front when the last commit was not today. Errors include "Not a Git repository", "The vault is not the top folder of a Git repository", "Git not found" and whatever Git itself reports, for example a hook that refuses the commit.

## Limits

- Desktop only, Obsidian 1.15.1 or later: that is the version the plugin was tested on; older versions are not supported. The plugin runs the `git` program found on the `PATH` that Obsidian got from the system.
- The vault folder must be the top folder of the repository, so that "stage everything" can never reach files outside the vault.
- The interval, the message and the date format are fixed. The only settings are the optional push: on or off, remote and branch.
- No pull or fetch, no history and no diff view. `src/git.ts` allows only `rev-parse`, `status`, `add`, `diff`, `commit`, `reset`, `log` and `push`, and refuses any push but `--porcelain <remote> refs/heads/<branch>:refs/heads/<branch>`; tests pin that list and fail when the source names a command that receives from another repository.
- A Git call that takes too long is stopped and reported as an error: staging after an hour, the commit after ten minutes, every other call after two minutes. Staging gets that long because the first commit of a large vault takes minutes (see below). On Windows a stopped Git can leave `index.lock` behind, which you then remove yourself. Not tested on Windows or macOS.
- When Git refuses the first commit of a large vault (no name and email set, or a hook that says no), the staging is taken back and the next round stages everything again, which takes minutes each time. Solve the refusal first; the status bar names it.
- One file that Git cannot stage (unreadable, or a folder with a fresh `git init` and no commits) makes `git add` fail, and nothing is committed until that is solved. The status bar says so every round; the notice comes once.
- A folder inside the vault that is a Git repository of its own is recorded as a pointer to its current commit, as Git does; edits inside it are not part of the vault's backups.
- On a detached HEAD the plugin commits as usual. Those commits belong to no branch.

## Measured at real size

Measured on 14 December 2026 with the plugin's own code on a copy of a real vault: 192,895 files and 16 GB on disk, of which 97,681 files are tracked after `.gitignore`. Linux laptop with an SSD, Git 2.56, the measuring process at low priority.

| Round | Total | `git status` | `git add` | `git commit` |
| --- | --- | --- | --- | --- |
| First commit of the whole vault | 2 min 19 s | 0.004 s | 2 min 17 s | 1.6 s |
| No changes (three rounds) | 0.35 to 0.40 s | 0.34 to 0.38 s | not run | not run |
| 8 changed files | 1.1 s | 0.38 s | 0.45 s | 0.17 s |
| No changes, 2,000 files with a new timestamp | 1.0 to 1.1 s | 1.0 to 1.1 s | not run | not run |

- The round you get every five minutes costs about 0.4 seconds, a round with a handful of changes about a second. Both are far from the limit of two minutes for a reading call.
- The first commit of a vault without history is the only slow one, and it is why staging gets an hour instead of two minutes: with two minutes it was stopped before it finished. The status bar says "Committing…" meanwhile.
- Files with a new timestamp and the same content keep costing extra every round until the next commit, as described under "One round".

In Obsidian 1.15.1 on the same copy (101,442 files in Obsidian's index, only this plugin enabled) a timer of 10 ms ran in the window during the rounds. Its longest delay was 20 ms while idle, 38 to 82 ms in rounds without changes and 150 ms once in a round that committed: no freeze you would notice.
