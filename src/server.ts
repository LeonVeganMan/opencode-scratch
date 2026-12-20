import { Plugin } from "@opencode/plugin"

// The Desktop GUI half does its work through the server HTTP API and
// supervised processes; this part exists so the package registers as a
// server plugin (Desktop then loads its GUI part, the TUI its TUI part).
export default Plugin.define({
  id: "opencode-scratch",
  setup() {},
})
