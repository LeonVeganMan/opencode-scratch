import { expect, test } from "bun:test"
import { isInside } from "./paths"

test("a child directory is inside the root", () => {
  expect(isInside("/home/me/scratch", "/home/me/scratch/idea")).toBe(true)
  expect(isInside("/home/me/scratch", "/home/me/scratch/a/b")).toBe(true)
})

test("the root itself, a sibling and a parent are outside", () => {
  expect(isInside("/home/me/scratch", "/home/me/scratch")).toBe(false)
  expect(isInside("/home/me/scratch", "/home/me/scratch-other")).toBe(false)
  expect(isInside("/home/me/scratch", "/home/me")).toBe(false)
  expect(isInside("/home/me/scratch", "/tmp/scratch/idea")).toBe(false)
})
