#!/bin/sh
# The one check: locally and in the pre-push hook.
# After publishing a release: ./scripts/check.sh --release also checks the GitHub release.
exec "$(dirname "$0")/check-obsidian.sh" "$@"
