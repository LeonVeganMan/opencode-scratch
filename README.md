# opencode-scratch

TUI commands for OpenCode: start a chat without creating a project, and promote it to one later.

OpenCode asks for a directory before it opens a session. Scratch gives you one folder per idea under
`~/scratch`, no git, and turns it into a real project when the idea survives.

![The /scratch-list dialog](https://raw.githubusercontent.com/LeonVeganMan/opencode-scratch/main/screen/scratch-list.png)

## Install

```bash
opencode plugin add opencode-scratch
```

Then restart the TUI: TUI plugins live in the client process.

This is a TUI-only plugin: it registers in `cli.json`, not in the server `plugins` list of
`opencode.json`. Put it in the wrong list and the server loader reports
"Plugin entrypoint not found".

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

Deleting a scratch chat removes its sessions and folder. The folder may linger in the project list
until the TUI restarts; after a restart it is gone. There is no project-delete API, and none is
needed.

## Config

`~/.config/opencode/opencode-scratch.json`, read once per TUI run:

```json
{ "root": "~/scratch", "work": "~/work" }
```

Both fields are optional; `~` is expanded.

## Development

```bash
bun test
bun run build
```

Load it locally by symlinking this directory into `~/.opencode/plugins/opencode-scratch`, then
restart the TUI.
