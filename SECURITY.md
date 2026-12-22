# Security

## Supported versions

Only the latest release is supported.

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately through GitHub's **Report a vulnerability** button on the repository's [Security tab](https://github.com/viggomeesters/obsidian-auto-commit/security/advisories/new). You get a reply within a week.

## What the plugin does on your computer

It runs the `git` program that is installed on your computer, in the vault folder, with a fixed list of commands (`rev-parse`, `status`, `add`, `diff`, `commit`, `reset`, `log`, `push`) and no shell. It never pulls or fetches. `push` is only used when you turn on **Push after commit** or run **Push now**, and only in one form: one branch to the branch of the same name on the remote you set, never forced. That push is the only network access, through Git and your SSH or HTTPS setup. Git itself runs the hooks of your repository (such as `pre-commit`) when it commits.
