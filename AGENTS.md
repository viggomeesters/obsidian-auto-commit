# Agent notes

- Obsidian plugin in TypeScript, bundled with esbuild into `main.js` (not tracked). Desktop only.
- The one check: `./scripts/check.sh` (shared `check-obsidian.sh`: manifest, versions, build, `node --test`, official lint). The pre-push hook runs it too.
- One purpose: commit the vault to its local Git repository every five minutes and on a command, and optionally push each commit to one remote (maintainer's decision, December 2026, #16). The only settings are that push: on/off (default off), remote, branch. No views, no history, no diff. Do not add any.
- Never pull or fetch. Push only as `git push --porcelain <remote> refs/heads/<branch>:refs/heads/<branch>`, in the background with a time limit, only when that branch is checked out; never forced. `runGit` refuses every other push. `reset` is only used without a mode, to take back the plugin's own staging after a refused commit; never `--hard`. `src/git.ts` is the only file that starts a process, runs `git` with an argument list (no shell) and allows a fixed list of subcommands; `test/local-only.test.ts` guards this, down to the words in `src/`.
- No runtime dependencies and no Git library: `dependencies` in `package.json` stays empty.
- Never remove `index.lock` or any other file in the Git directory. A running Git operation means: skip this round.
- One `git status` per round for the whole tree; never a Git call per file. All Git calls are asynchronous. Measured times at 190,000 files are in `docs/how-it-works.md`; measure again before changing the round.
- The commit logic lives in `src/commit.ts` and `src/report.ts`, free of Obsidian, and is tested in `test/` against real temporary repositories under `~/.cache/obsidian-auto-commit/test/`. See `docs/how-it-works.md`.
- UI text in English. No network access other than the optional push, no telemetry.
- Work goes Issue → branch → pull request → merge. GitHub Actions is not in use: merge on a green local `./scripts/check.sh` and say so in the pull request. Add no workflows.
- Releases and the community submission only on the maintainer's instruction, with `scripts/release-local.sh`: `RELEASING.md`. A published version is never replaced.
