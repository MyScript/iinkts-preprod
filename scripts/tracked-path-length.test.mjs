import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"

// Windows refuses paths over 260 characters (MAX_PATH) unless core.longpaths is set,
// and a clone folder such as C:\Users\<name>\Documents\projects\iink-ts\ already takes ~50.
const MAX_TRACKED_PATH_LENGTH = 150

test(`every tracked path is at most ${ MAX_TRACKED_PATH_LENGTH } characters so the repository clones on Windows`, () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean)
  const tooLong = tracked.filter((path) => path.length > MAX_TRACKED_PATH_LENGTH)
  assert.deepEqual(tooLong, [])
})
