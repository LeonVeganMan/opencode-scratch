import { expect, test } from "bun:test"
import { homedir } from "node:os"
import { join } from "node:path"
import { expandHome, parseConfig } from "./config"

test("the config defaults to ~/scratch and ~/work", () => {
  expect(parseConfig(null)).toEqual({ root: join(homedir(), "scratch"), work: join(homedir(), "work") })
  expect(parseConfig({})).toEqual(parseConfig(null))
})

test("~ is expanded and relative fields are replaced by the defaults", () => {
  expect(expandHome("~")).toBe(homedir())
  expect(expandHome("~/ideas")).toBe(join(homedir(), "ideas"))
  expect(expandHome("/srv/scratch")).toBe("/srv/scratch")
  expect(parseConfig({ root: "~/ideas", work: 3 })).toEqual({
    root: join(homedir(), "ideas"),
    work: join(homedir(), "work"),
  })
})
