import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { catalog, toolInfo, matchesTool } from "../tools.js"
import { readReport } from "../report.js"

const example = readReport(JSON.parse(readFileSync("assets/example.json", "utf8")))

test("Every built-in tool has its own illustration and accessible name in each language", () => {
  assert.deepEqual(catalog.map((item) => item.key).sort(), [...example.available].sort())
  assert.deepEqual(
    catalog.map((item) => item.image).sort((a, b) => a - b),
    Array.from({ length: 17 }, (_, i) => i),
  )
  for (const entry of catalog) {
    for (const field of ["en", "zh", "description", "explanation"]) assert.ok(entry[field].trim())
    assert.equal(toolInfo(entry.key), entry)
  }
})
test("The workflow counts assigned calls, including repeated invocations", () => {
  const counts = [0, 1, 2, 3, 4].map(
    (stage) => example.calls.filter((c) => matchesTool(c.tool, "", String(stage))).length,
  )
  assert.deepEqual(counts, [2, 3, 2, 6, 1])
  assert.equal(
    counts.reduce((a, b) => a + b),
    example.calls.length,
  )
})
test("Search by translated name or key and combine with a stage", () => {
  for (const text of ["配体检查", " ligand inspeCtion ", "inspect_ligand"]) {
    assert.ok(matchesTool("inspect_ligand", text, "all"))
    assert.ok(matchesTool("inspect_ligand", text, "0"))
    assert.equal(matchesTool("inspect_ligand", text, "1"), false)
  }
})
test("A new tool in an imported run keeps its name and uses the spare atom image", () => {
  const entry = toolInfo("new_tool")
  assert.equal(entry.image, 17)
  assert.equal(entry.stage, -1)
  assert.equal(entry.en, "new_tool")
  assert.equal(entry.zh, "new_tool")
  assert.ok(matchesTool(entry.key, "NEW", "all"))
})
