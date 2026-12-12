import { homedir } from "node:os"
import { join } from "node:path"

export interface Config {
  /** Where scratch chats live. */
  root: string
  /** Where promoted projects are created. */
  work: string
}

export const DEFAULTS: Config = { root: "~/scratch", work: "~/work" }

export function expandHome(path: string): string {
  if (path === "~") return homedir()
  if (path.startsWith("~/")) return join(homedir(), path.slice(2))
  return path
}

export function parseConfig(raw: unknown): Config {
  const value = (raw ?? {}) as Partial<Config>
  const pick = (input: unknown, fallback: string) =>
    typeof input === "string" && input.trim() ? expandHome(input.trim()) : expandHome(fallback)
  return { root: pick(value.root, DEFAULTS.root), work: pick(value.work, DEFAULTS.work) }
}
