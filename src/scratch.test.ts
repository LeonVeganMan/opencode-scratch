import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { latestIn, scratchDirs } from "./scratch"

test("the latest session in a directory wins", () => {
  const sessions = [
    { id: "old", location: { directory: "/s/a" }, time: { updated: 1 } },
    { id: "new", location: { directory: "/s/a" }, time: { updated: 5 } },
    { id: "other", location: { directory: "/s/b" }, time: { updated: 9 } },
  ]
  expect(latestIn(sessions, "/s/a")?.id).toBe("new")
  expect(latestIn(sessions, "/s/c")).toBeUndefined()
})

test("hidden automation sessions are not resumable chats", () => {
  const sessions = [
    { id: "ses_aut_123", location: { directory: "/s/a" }, time: { updated: 99 } },
    { id: "ses_real", location: { directory: "/s/a" }, time: { updated: 1 } },
  ]
  expect(latestIn(sessions, "/s/a")?.id).toBe("ses_real")
})

test("only visible subdirectories are listed, most recently used first", async () => {
  const root = await mkdtemp(join(tmpdir(), "scratch-dirs-"))
  await mkdir(join(root, "alpha"))
  await mkdir(join(root, "beta"))
  await mkdir(join(root, ".hidden"))
  const sessions = [
    { id: "a", location: { directory: join(root, "alpha") }, time: { updated: 1 } },
    { id: "b", location: { directory: join(root, "beta") }, time: { updated: 2 } },
  ]
  const dirs = await scratchDirs(root, sessions)
  expect(dirs.map((dir) => dir.name)).toEqual(["beta", "alpha"])
  expect(dirs[0].latest?.id).toBe("b")
  await rm(root, { recursive: true, force: true })
})

test("a missing root has no scratch chats", async () => {
  expect(await scratchDirs("/nonexistent/scratch", [])).toEqual([])
})
