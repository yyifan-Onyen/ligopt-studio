import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { parsePDB } from "../viewer.js"
import { readReport, difference } from "../report.js"
const demo = JSON.parse(readFileSync("assets/example.json", "utf8"))
test("Separate repeat outcomes from search and count only logged tools", () => {
  const r = readReport(demo)
  assert.equal(r.search.passed, true)
  assert.equal(r.review.passed, false)
  assert.equal(difference(r.review).toFixed(3), "-3.945")
  assert.equal(difference(r.search).toFixed(3), "2.169")
  assert.equal(r.available.length, 17)
  assert.equal(new Set(r.calls.map((c) => c.tool)).size, 12)
  assert.equal(r.calls.length, 14)
})
test("Keep missing review distinct from a failed review", () => {
  const other = readReport({ ...demo, review: null, dataset: null, insights: undefined })
  assert.equal(other.review, null)
  assert.equal(other.dataset, null)
  assert.equal(other.insights, undefined)
})
test("Ignore private fields and reject unsupported claims or malformed files", () => {
  assert.equal(readReport({ ...demo, private: "junk" }).private, undefined)
  for (const bad of [
    { format: "v0" },
    { method: "<test>" },
    { review: { ...demo.review, passed: true } },
    { review: { ...demo.review, seed: demo.seed } },
    { pdb: "../" },
    { experimentally_validated: true },
    { search: { ...demo.search, selected: Infinity } },
    { evidence: { ...demo.evidence, train: 0 } },
    { calls: [{ tool: "<img>", error: false }] },
    { insights: { model: "unknown" } },
  ])
    assert.throws(() => readReport({ ...demo, ...bad }))
})
test("Read the reference chain, annotated helices and strands, and the deposited STI bonds", () => {
  const file = readFileSync("assets/1iep.pdb", "utf8")
  const m = parsePDB(file, true)
  assert.equal(m.code, "1IEP")
  assert.equal(m.residues.length, 274)
  assert.equal(m.atoms.length, 37)
  assert.equal(m.bonds.length, 41)
  for (const key of ["h", "s", "l"]) assert.ok(m.residues.some((r) => r.type === key))
  assert.equal(parsePDB(file).atoms.length, 0)
  assert.throws(() => parsePDB("INVALID"))
})

test("Respect mapped chains instead of silently displaying a different protein", () => {
  const file = readFileSync("assets/1iep.pdb", "utf8")
  assert.equal(parsePDB(file, false, ["A", "B"]).chain, "A")
  assert.throws(() => parsePDB(file, false, ["B"]))
})
