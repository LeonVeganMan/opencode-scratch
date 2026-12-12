import { execFile } from "node:child_process"
import { cp, mkdir, readFile, rename, rm, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, join } from "node:path"
import { promisify } from "node:util"
import { Plugin } from "@opencode/plugin/tui"
import { parseConfig, type Config } from "./src/config"
import { isInside } from "./src/paths"
import { scratchDirs } from "./src/scratch"
import { slug } from "./src/slug"

const CONFIG_PATH = join(homedir(), ".config/opencode/opencode-scratch.json")
const exec = promisify(execFile)

export default Plugin.define({
  id: "opencode-scratch",
  setup(context) {
    let config: Config = parseConfig(null)
    // Read once per TUI run, like the session-titles plugin.
    const loaded = readFile(CONFIG_PATH, "utf8")
      .then((raw) => {
        config = parseConfig(JSON.parse(raw))
      })
      .catch(() => {})

    const exists = (path: string) => stat(path).then(() => true, () => false)

    function show(sessionID: string) {
      context.ui.router.navigate({ type: "session", sessionID })
      if (context.ui.tabs.enabled()) context.ui.tabs.focus(sessionID)
    }

    async function createIn(name: string, directory: string): Promise<string> {
      await mkdir(directory, { recursive: true })
      const created = (await context.client.session.create({ title: name, location: { directory } })) as {
        id?: string
        data?: { id?: string }
      }
      const sessionID = created.id ?? created.data?.id
      if (!sessionID) throw new Error("session.create returned no id")
      return sessionID
    }

    async function open(input?: string) {
      await loaded
      const name =
        (input ?? "").trim() ||
        (await context.ui.dialog.prompt({ title: "Scratch chat", placeholder: "idea name" }))?.trim()
      if (!name) return

      // One folder per idea, no git: the folder itself is the project, so the
      // title prefix and the project memory stay scoped to that idea.
      const directory = join(config.root, slug(name) || "untitled")
      const sessionID = await createIn(name, directory)
      show(sessionID)
      context.ui.toast.show({ message: `Scratch: ${directory}`, variant: "success" })
    }

    async function list() {
      await loaded
      const dirs = await scratchDirs(config.root, context.data.session.list())
      if (!dirs.length) {
        context.ui.toast.show({ message: `No scratch chats in ${config.root}`, variant: "warning" })
        return
      }
      const choice = await context.ui.dialog.select({
        title: "Scratch chats",
        options: dirs.map((dir) => ({
          title: dir.name,
          value: dir.directory,
          description: dir.latest?.title ?? "no sessions",
        })),
        // Match the folder name and the latest chat title; order stays by recency.
        search: (query, options) => {
          const q = query.trim().toLowerCase()
          if (!q) return options
          return options.filter((option) => {
            const description = (option as { description?: string }).description ?? ""
            return option.title.toLowerCase().includes(q) || description.toLowerCase().includes(q)
          })
        },
      })
      if (!choice) return
      const entry = dirs.find((dir) => dir.directory === choice)
      if (!entry) return
      // Resume the newest chat in that folder; create one when it has none.
      show(entry.latest?.id ?? (await createIn(entry.name, entry.directory)))
    }

    async function removeScratch() {
      await loaded
      const route = context.ui.router.current()
      if (route.type !== "session") {
        context.ui.toast.show({ message: "No session open", variant: "warning" })
        return
      }
      const from = context.data.session.get(route.sessionID)?.location?.directory
      if (!from || !isInside(config.root, from)) {
        context.ui.toast.show({ message: "Not a scratch session", variant: "warning" })
        return
      }
      // Ask the server, not the TUI cache: sessions created in an earlier TUI
      // run may not be cached, and they would survive the folder removal.
      const response = (await context.client.session.list({
        directory: from,
        limit: "1000",
        order: "desc",
      })) as unknown as Array<{ id: string }> | { data: Array<{ id: string }> }
      const sessions = Array.isArray(response) ? response : response.data
      const ids = new Set(
        sessions.filter((session) => !session.id.startsWith("ses_aut_")).map((session) => session.id),
      )
      ids.add(route.sessionID)
      const ok = await context.ui.dialog.confirm({
        title: "Delete scratch chat",
        message: `Delete ${from} and ${ids.size} session${ids.size === 1 ? "" : "s"}?`,
        label: { confirm: "Delete", cancel: "Cancel" },
      })
      if (!ok) return

      context.ui.router.navigate({ type: "home" })
      for (const id of ids) {
        await context.client.session.remove({ sessionID: id }).catch(() => {})
        context.data.session.invalidate?.(id)
      }
      await rm(from, { recursive: true, force: true })
      context.ui.toast.show({ message: `Deleted ${from}`, variant: "success" })
    }

    async function promote() {
      await loaded
      const route = context.ui.router.current()
      if (route.type !== "session") {
        context.ui.toast.show({ message: "No session open", variant: "warning" })
        return
      }
      const sessionID = route.sessionID
      const from = context.data.session.get(sessionID)?.location?.directory
      if (!from) throw new Error("session directory unknown")
      if (!isInside(config.root, from)) {
        context.ui.toast.show({ message: "Not a scratch session", variant: "warning" })
        return
      }

      const fallback = basename(from)
      const name = (
        await context.ui.dialog.prompt({
          title: "Promote to project",
          placeholder: fallback,
          value: fallback,
        })
      )?.trim()
      if (!name) return

      const target = join(config.work, slug(name) || "untitled")
      if (await exists(target)) {
        context.ui.toast.show({ message: `${target} already exists`, variant: "error" })
        return
      }

      await mkdir(config.work, { recursive: true })
      try {
        await rename(from, target)
      } catch {
        // Different filesystem: copy then drop the scratch folder.
        await cp(from, target, { recursive: true })
        await rm(from, { recursive: true, force: true })
      }

      let git = true
      try {
        await exec("git", ["init"], { cwd: target })
      } catch (error) {
        git = false
        console.error("scratch: git init:", String(error))
      }

      await context.client.session.move({ sessionID, directory: target })
      show(sessionID)
      context.ui.toast.show({
        message: git ? `Promoted: ${target}` : `Promoted without git: ${target}`,
        variant: git ? "success" : "warning",
      })
    }

    // A failed command must never take the TUI down.
    async function guarded(label: string, action: () => Promise<void>) {
      try {
        await action()
      } catch (error) {
        context.ui.toast.show({ message: `${label} failed: ${String(error)}`, variant: "error" })
        console.error("scratch:", String(error))
      }
    }

    context.keymap.layer(() => ({
      mode: "global" as const,
      commands: [
        {
          id: "opencode-scratch.new",
          title: "New scratch chat",
          group: "Session",
          palette: true,
          bind: "ctrl+alt+n",
          slash: { name: "scratch", arguments: true },
          run: (input?: string) => guarded("Scratch", () => open(input)),
        },
        {
          id: "opencode-scratch.promote",
          title: "Promote scratch chat",
          group: "Session",
          palette: true,
          slash: { name: "scratch-promote" },
          run: () => guarded("Promote", promote),
        },
        {
          id: "opencode-scratch.list",
          title: "List scratch chats",
          group: "Session",
          palette: true,
          slash: { name: "scratch-list" },
          run: () => guarded("List", list),
        },
        {
          id: "opencode-scratch.delete",
          title: "Delete scratch chat",
          group: "Session",
          palette: true,
          slash: { name: "scratch-delete" },
          run: () => guarded("Delete", removeScratch),
        },
      ],
    }))
  },
})
