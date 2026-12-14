# Screenshots

The images in `docs/images/` are captures of the running plugin in a throwaway vault with made-up notes, never of a personal vault.

| Image | Shows |
| --- | --- |
| `status-bar-dark.png` | The status bar after a commit, default dark theme |
| `committed-dark.png` | The notice after the command **Commit changes** |
| `skipped-light.png` | The status bar during a merge, default light theme |

`hero.svg` is the one designed image: drawn by hand, not a capture. Its text is the promise of the README; change both together and look at the result with `google-chrome-stable --headless --window-size=1280,640 --screenshot=$HOME/.cache/obsidian-auto-commit/hero.png docs/images/hero.svg`.

## Make them again

1. Create a vault with a few made-up notes, run `git init` in it and make a first commit. Build the plugin, copy `main.js` and `manifest.json` into the vault's `.obsidian/plugins/auto-commit/` and enable it. Turn the core plugin Sync off, so its status bar icon is not in the picture.
2. Start Obsidian on that vault with a DevTools port, for example `obsidian --user-data-dir=<empty folder> --remote-debugging-port=9451`, and open a note.
3. Bring the vault in the state to show (commit, or start a merge that conflicts and run the command) and capture:

```bash
node scripts/screenshot.mjs 9451 docs/images/status-bar-dark.png
node scripts/screenshot.mjs 9451 docs/images/skipped-light.png moonstone
```

The script sizes the page to 900 by 300, collapses the sidebars, captures it at double density and restores the theme. For `committed-dark.png` run the command right before the capture, so the notice is still on screen. Look at the images before committing them.
