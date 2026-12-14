# Security

## Supported versions

The plugin has no release yet. Once it has, only the latest release is supported.

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately through GitHub's **Report a vulnerability** button on the repository's [Security tab](https://github.com/viggomeesters/obsidian-auto-commit/security/advisories/new). You get a reply within a week.

## What the plugin does on your computer

It runs the `git` program that is installed on your computer, in the vault folder, with a fixed list of local commands (`rev-parse`, `status`, `add`, `diff`, `commit`, `reset`, `log`) and no shell. It has no network access and never pushes, pulls or fetches. Git itself runs the hooks of your repository (such as `pre-commit`) when it commits.
