# How it works

## One round

Every five minutes, and when you run **Commit changes**, the plugin does one round in the vault folder. All Git calls are asynchronous, so Obsidian stays responsive while Git works.

| Step | Git call | Result |
| --- | --- | --- |
| 1 | `git rev-parse --show-toplevel --absolute-git-dir` | Not a repository, or the vault is not its top folder: an error. |
| 2 | none: a look in the Git directory | `index.lock`, a merge, rebase, cherry-pick, revert or bisect in progress: the round is skipped. |
| 3 | `git status --porcelain=v1 -z` | No changes: the round ends. Unresolved conflicts: skipped. |
| 4 | `git add --all`, then `git diff --cached --quiet` | Only when nothing was staged. |
| 5 | `git commit --quiet --message "vault backup: …"` | The commit. |
| 6 | `git rev-parse --short HEAD` | The short hash for the notice. |

A round without changes costs steps 1 to 3: one `git status` for the whole vault, never a call per file. `git status` runs with `GIT_OPTIONAL_LOCKS=0`, so it does not take the index lock that another Git program may be waiting for.

When Obsidian starts, one `git log -1` reads the time of the last commit for the status bar.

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

The time has a date in front when the last commit was not today. Errors include "Not a Git repository", "The vault is not the top folder of a Git repository", "Git not found" and whatever Git itself reports, for example a hook that refuses the commit.

## Limits

- Desktop only. The plugin runs the `git` program found on the `PATH` that Obsidian got from the system.
- The vault folder must be the top folder of the repository, so that "stage everything" can never reach files outside the vault.
- The interval, the message and the date format are fixed. There are no settings.
- No push, pull or fetch, no history and no diff view. `src/git.ts` allows only `rev-parse`, `status`, `add`, `diff`, `commit` and `log`, and a test fails when the source mentions anything else.
- A Git call that takes longer than two minutes is stopped and reported as an error.
