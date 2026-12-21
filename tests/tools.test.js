import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { catalog, stages, toolInfo, groupTools, matchesTool } from "../tools.js"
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
test("Show each enabled tool once in the project's five stages", () => {
  const grouped = groupTools([...example.available].reverse())
  assert.deepEqual(
    stages.map((s) => s.zh),
    ["结构预测", "位点选择", "候选生成", "候选排序", "结合实验"],
  )
  assert.deepEqual(
    grouped.map((g) => g.keys.length),
    [6, 1, 3, 6, 1],
  )
  assert.deepEqual(
    grouped.flatMap((g) => g.keys),
    catalog.map((item) => item.key),
  )
  assert.deepEqual(grouped[1].keys, ["get_task_state"])
  assert.ok(grouped[3].keys.includes("submit_candidate"))
  assert.ok(grouped[3].keys.includes("check_candidate_assay"))
  assert.deepEqual(grouped[4].keys, ["search_assay_evidence"])
})
test("Partial reports keep stage numbers and put unrecognized tools in their own section", () => {
  assert.deepEqual(groupTools(["other_tool", "submit_candidate", "edit_ligand"]), [
    { stage: 2, keys: ["edit_ligand"] },
    { stage: 3, keys: ["submit_candidate"] },
    { stage: -1, keys: ["other_tool"] },
  ])
  assert.deepEqual(groupTools([]), [])
})
test("The workflow counts assigned calls, including repeated invocations", () => {
  const counts = [0, 1, 2, 3, 4].map(
    (stage) => example.calls.filter((c) => matchesTool(c.tool, "", String(stage))).length,
  )
  assert.deepEqual(counts, [2, 1, 3, 7, 1])
  assert.equal(
    counts.reduce((a, b) => a + b),
    example.calls.length,
  )
})
test("Search by translated name or key and combine with a stage", () => {
  for (const text of ["配体检查", " ligand inspeCtion ", "inspect_ligand"]) {
    assert.ok(matchesTool("inspect_ligand", text, "all"))
    assert.ok(matchesTool("inspect_ligand", text, "2"))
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
