# Contributing

Open an issue first for anything larger than a small fix, so we can agree on the approach. The plugin does one thing; proposals for settings, views or anything that talks to a remote will be declined.

## Check

One command runs everything a change must pass: the manifest and version rules, the build, the tests and the official Obsidian lint.

```bash
npm ci
./scripts/check.sh
```

To try a build, run `npm run build` and copy `main.js` and `manifest.json` to `<a test vault>/.obsidian/plugins/auto-commit/`.

Enable the pre-push hook once per clone so the check runs before every push:

```bash
git config core.hooksPath .githooks
```

GitHub Actions is not in use for this repository. A pull request merges when `./scripts/check.sh` is green on its head commit, and says so in its description.

The tests create real Git repositories under `~/.cache/obsidian-auto-commit/test/` and remove them afterwards. They need `git` on the `PATH`.

## Rules

- No pull or fetch, push only as the optional non-forced push of one branch, and no runtime dependencies: see [how it works](docs/how-it-works.md).
- `src/git.ts` is the only file that starts a process; a new Git subcommand is added to its list on purpose, with a test.
- The commit logic stays free of Obsidian (`src/commit.ts`, `src/report.ts`) so it can be tested against real repositories.
- UI text is English. No network access other than that optional push, no telemetry.

## Screenshots

The screenshots in `docs/images/` are real captures from a test vault with made-up notes, and `hero.svg` is drawn by hand; see [docs/screenshots.md](docs/screenshots.md) to make them again.
