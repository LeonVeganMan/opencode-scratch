import plugin from "@opencode/plugin"

// Desktop counterpart of the TUI scratch commands. The GUI sandbox has no
// node:fs and Workspace is confined to the active workspace, while scratch
// folders live outside it, so filesystem work goes through supervised
// processes and session work through the server HTTP API. Folder naming
// (slug) and config (~/.config/opencode/opencode-scratch.json) match the TUI.
export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Sessions = ctx.GetService("Sessions")
  const Tabs = ctx.GetService("Tabs")
  const Dialog = ctx.GetService("Dialog")
  const Toast = ctx.GetService("Toast")
  const Process = ctx.GetService("Process")

  let cached: { root: string; work: string } | undefined

  const sh = (script: string) => Process.RunAsync({ program: "sh", args: ["-c", script], timeout: 60 })
  const q = (path: string) => `'${path.replaceAll("'", "'\\''")}'`

  /** Folder name for an idea: lowercase ASCII, dashes, at most 40 characters. */
  function slugify(text: string): string {
    return text
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "")
  }

  function isInside(root: string, directory: string): boolean {
    const base = root.endsWith("/") ? root.slice(0, -1) : root
    return directory.startsWith(`${base}/`)
  }

  const baseName = (path: string) => path.replace(/\/+$/, "").split("/").pop() ?? path
  const unwrap = (value: any) => (Array.isArray(value) ? value : value?.data ?? value)
  const idOf = (value: any) => value?.id ?? value?.data?.id

  async function loadConfig() {
    if (cached) return cached
    const home = (await sh(`printf %s "$HOME"`)).stdout.trim()
    const expand = (path: string) => (path === "~" ? home : path.startsWith("~/") ? `${home}/${path.slice(2)}` : path)
    let root = `${home}/scratch`
    let work = `${home}/work`
    try {
      const raw = JSON.parse((await sh("cat ~/.config/opencode/opencode-scratch.json 2>/dev/null")).stdout || "{}")
      if (typeof raw.root === "string" && raw.root.trim()) root = expand(raw.root.trim())
      if (typeof raw.work === "string" && raw.work.trim()) work = expand(raw.work.trim())
    } catch {}
    cached = { root, work }
    return cached
  }

  async function api(method: string, path: string, body?: any) {
    const res = (await Server.RequestAsync(method as any, path, body)) as any
    if (!res?.ok) throw new Error(`${method} ${path} failed (${res?.status ?? "?"})`)
    return res.json
  }

  async function createIn(name: string, directory: string): Promise<string> {
    const made = await sh(`mkdir -p ${q(directory)}`)
    if (!made.ok) throw new Error(`mkdir failed: ${made.stderr || made.error || "?"}`)
    const sessionID = idOf(await api("POST", "/api/session", { title: name, location: { directory } }))
    if (!sessionID) throw new Error("session.create returned no id")
    return sessionID
  }

  async function listSessions(directory?: string): Promise<any[]> {
    const query = directory ? `?directory=${Server.EncodeUri(directory)}&limit=1000&order=desc` : "?limit=1000&order=desc"
    const value = unwrap(await api("GET", `/api/session${query}`))
    return Array.isArray(value) ? value : []
  }

  function latestIn(sessions: any[], directory: string) {
    return sessions
      .filter((session) => session.location?.directory === directory && !String(session.id).startsWith("ses_aut_"))
      .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0]
  }

  async function openScratch(input?: string) {
    const config = await loadConfig()
    const name =
      (input ?? "").trim() || (await Dialog.PromptAsync({ title: "Scratch chat", placeholder: "idea name" }))?.trim()
    if (!name) return
    // One folder per idea, no git: the folder itself is the project.
    const directory = `${config.root}/${slugify(name) || "untitled"}`
    const sessionID = await createIn(name, directory)
    Tabs.Open({ sessionId: sessionID })
    Toast.Success(`Scratch: ${directory}`)
  }

  async function listScratch() {
    const config = await loadConfig()
    const found = await sh(`find ${q(config.root)} -mindepth 1 -maxdepth 1 -type d -not -name '.*' 2>/dev/null`)
    const dirs = found.stdout.split("\n").map((line) => line.trim()).filter(Boolean)
    if (!dirs.length) {
      Toast.Info(`No scratch chats in ${config.root}`)
      return
    }
    const sessions = await listSessions()
    const entries = dirs
      .map((directory) => ({ name: baseName(directory), directory, latest: latestIn(sessions, directory) }))
      .sort((a, b) => (b.latest?.time?.updated ?? 0) - (a.latest?.time?.updated ?? 0) || a.name.localeCompare(b.name))
    const choice = await Dialog.SelectAsync({
      title: "Scratch chats",
      placeholder: "Search scratch chats",
      options: entries.map((entry) => ({
        value: entry.directory,
        label: entry.name,
        description: entry.latest?.title ?? "no sessions",
      })),
    })
    if (!choice) return
    const entry = entries.find((item) => item.directory === choice)
    if (!entry) return
    Tabs.Open({ sessionId: entry.latest?.id ?? (await createIn(entry.name, entry.directory)) })
  }

  function routedScratch(): { id: string; directory: string } | undefined {
    const routed = Sessions.Routed() as { id: string; directory: string } | null | undefined
    return routed?.id ? routed : undefined
  }

  async function promote() {
    const routed = routedScratch()
    if (!routed) {
      Toast.Info("No session open")
      return
    }
    const config = await loadConfig()
    const from = routed.directory
    if (!isInside(config.root, from)) {
      Toast.Info("Not a scratch session")
      return
    }
    const fallback = baseName(from)
    const name = (await Dialog.PromptAsync({ title: "Promote to project", placeholder: fallback, initial: fallback }))?.trim()
    if (!name) return
    const target = `${config.work}/${slugify(name) || "untitled"}`
    if ((await sh(`test -e ${q(target)}`)).ok) {
      Toast.Error(`${target} already exists`)
      return
    }
    await sh(`mkdir -p ${q(config.work)}`)
    const moved = await sh(`mv ${q(from)} ${q(target)}`)
    if (!moved.ok) {
      // Different filesystem: copy then drop the scratch folder.
      const copied = await sh(`cp -r ${q(from)} ${q(target)} && rm -rf ${q(from)}`)
      if (!copied.ok) throw new Error(`move failed: ${copied.stderr || copied.error || "?"}`)
    }
    const git = await Process.RunAsync({ program: "git", args: ["init"], cwd: target })
    await api("POST", `/api/session/${routed.id}/move`, { directory: target })
    Tabs.Open({ sessionId: routed.id })
    if (git.ok) Toast.Success(`Promoted: ${target}`)
    else Toast.Info(`Promoted without git: ${target}`)
  }

  async function removeScratch() {
    const routed = routedScratch()
    if (!routed) {
      Toast.Info("No session open")
      return
    }
    const config = await loadConfig()
    const from = routed.directory
    if (!isInside(config.root, from)) {
      Toast.Info("Not a scratch session")
      return
    }
    const sessions = await listSessions(from).catch(() => [])
    const ids = new Set(sessions.filter((session) => !String(session.id).startsWith("ses_aut_")).map((s) => s.id))
    ids.add(routed.id)
    const ok = await Dialog.ConfirmAsync({
      title: "Delete scratch chat",
      body: `Delete ${from} and ${ids.size} session${ids.size === 1 ? "" : "s"}?`,
      confirmLabel: "Delete",
      destructive: true,
    })
    if (!ok) return
    for (const id of ids) {
      await api("DELETE", `/api/session/${id}`).catch(() => {})
    }
    const tab = Tabs.List().find((item) => item.sessionId === routed.id)
    await sh(`rm -rf ${q(from)}`)
    if (tab) Tabs.Close(tab.id)
    Toast.Success(`Deleted ${from}`)
  }

  async function guarded(label: string, action: () => Promise<void>) {
    try {
      await action()
    } catch (error) {
      Toast.Error(`${label} failed`, String(error))
    }
  }

  ctx.AddCommand({
    id: "new",
    title: "Scratch: New scratch chat",
    group: "Session",
    slash: { name: "scratch" },
    run: (input?: string) => void guarded("Scratch", () => openScratch(input)),
  })
  ctx.AddCommand({
    id: "list",
    title: "Scratch: List scratch chats",
    group: "Session",
    slash: { name: "scratch-list" },
    run: () => void guarded("List", listScratch),
  })
  ctx.AddCommand({
    id: "promote",
    title: "Scratch: Promote to project",
    group: "Session",
    slash: { name: "scratch-promote" },
    run: () => void guarded("Promote", promote),
  })
  ctx.AddCommand({
    id: "delete",
    title: "Scratch: Delete chat",
    group: "Session",
    slash: { name: "scratch-delete" },
    run: () => void guarded("Delete", removeScratch),
  })
})
