import { isAbsolute, relative, resolve } from "node:path"

/** True when `directory` is strictly below `root` (the root itself is not inside). */
export function isInside(root: string, directory: string): boolean {
  const rel = relative(resolve(root), resolve(directory))
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel)
}
