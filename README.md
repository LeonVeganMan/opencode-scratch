# opencode-scratch

TUI commands for OpenCode: start a chat without creating a project, and promote it to one later.

OpenCode asks for a directory before it opens a session. Scratch gives you one folder per idea under
`~/scratch`, no git, and turns it into a real project when the idea survives.

## Install

```bash
opencode plugin add opencode-scratch
```

Then restart the TUI: TUI plugins live in the client process.

Requires OpenCode 2.5 or later. TUI only; there is no Desktop GUI part. Tested on Linux; the paths are
plain Node paths, so macOS should work and Windows is untested.

## Commands

- `/scratch <idea>` or `ctrl+alt+n` — create `~/scratch/<idea>` (no git), open a session there.
- `/scratch` without a name — ask for one.
- `/scratch-list` — pick an existing scratch chat; resumes its newest session, or creates one if the
  folder has none. Type to search by folder name or latest chat title; order stays by recency.
- `/scratch-promote` — move the current scratch chat into a real project: move the folder to
  `~/work/<idea>`, `git init`, move the session with `session.move`.
- `/scratch-delete` — delete the current scratch folder and its sessions, after a confirmation.

Only sessions below the scratch root can be promoted or deleted.

## Config

`~/.config/opencode/opencode-scratch.json`, read once per TUI run:

```json
{ "root": "~/scratch", "work": "~/work" }
```

Both fields are optional; `~` is expanded.

## Cleanup

`cleanup-projects.sh` removes project rows for scratch folders that no longer exist and have no
sessions. The OpenCode API has no project delete/archive, so this is the only cleanup and it works on
the database:

```bash
./cleanup-projects.sh            # dry run
./cleanup-projects.sh --apply    # writes a row-level .sql backup first
```

Restart the OpenCode service afterwards: the project list is cached in memory.

## Development

```bash
bun test
bun run build
```

Load it locally by symlinking this directory into `~/.opencode/plugins/opencode-scratch`, then
restart the TUI.
