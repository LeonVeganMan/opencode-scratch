import { expect, test } from "bun:test"
import { slug } from "./slug"

test("an idea becomes a folder name", () => {
  expect(slug("Karaoke Player!")).toBe("karaoke-player")
  expect(slug("  Città Nuova  ")).toBe("citta-nuova")
  expect(slug("API/v2 -- sync")).toBe("api-v2-sync")
})

test("empty or punctuation-only input has no slug", () => {
  expect(slug("")).toBe("")
  expect(slug("  ...  ")).toBe("")
})

test("the name is capped at 40 characters and never ends with a dash", () => {
  const long = slug("a".repeat(60))
  expect(long.length).toBe(40)
  expect(slug("x".repeat(39) + " y")).toBe("x".repeat(39))
})
