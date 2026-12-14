# Releasing

There is no release yet. A release is made only by the maintainer, or by an agent the maintainer asked to release.

GitHub Actions is not in use, so a release is built locally from a clean clone of `origin/main`, never from a working tree:

1. Set the same version in `manifest.json` and `package.json`, add it to `versions.json` with its `minAppVersion`, and move the `[Unreleased]` notes in `CHANGELOG.md` under the new version and date.
2. Run `./scripts/check.sh` and merge the change through a pull request.
3. In a fresh clone of `origin/main` under `~/.cache/obsidian-auto-commit/release/`: run `npm ci` and `./scripts/check.sh`, tag the commit with exactly the version (no `v`), push the tag and create the release with `main.js` and `manifest.json` (there is no `styles.css`).
4. Read the release back with `./scripts/check.sh --release`.

There is no build attestation. A published version stays as it is; a fix gets a new version.

## Community plugins

Submitting to the community directory is a separate decision of the maintainer, after `./scripts/check.sh --release` is green for a release and the id `auto-commit` is still free.
