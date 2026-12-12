import { readdir } from "node:fs/promises"
import { join } from "node:path"

export interface SessionRef {
  id: string
  title?: string
  location?: { directory?: string }
  time?: { updated?: number }
}

export interface ScratchDir {
  name: string
  directory: string
  latest?: SessionRef
}

/** The newest session whose directory is exactly `directory`. */
export function latestIn(sessions: SessionRef[], directory: string): SessionRef | undefined {
  return sessions
    .filter((session) => session.location?.directory === directory && !session.id.startsWith("ses_aut_"))
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0]
}

/** Visible subdirectories of the scratch root, most recently used first. */
export async function scratchDirs(root: string, sessions: SessionRef[]): Promise<ScratchDir[]> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => {
      const directory = join(root, entry.name)
      return { name: entry.name, directory, latest: latestIn(sessions, directory) }
    })
    .sort(
      (a, b) =>
        (b.latest?.time?.updated ?? 0) - (a.latest?.time?.updated ?? 0) || a.name.localeCompare(b.name),
    )
}
