import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { readReport } from "../report.js"
import {
  makeBrief,
  makeProject,
  readProject,
  restoreTarget,
  matchIdentity,
  matchingReports,
} from "../project.js"

const archive = JSON.parse(readFileSync("assets/example.json", "utf8"))
const report = readReport(archive)
const names = ["Identity", "Review", "Site", "Material", "Criteria"]
const brief = makeBrief(
  {
    name: "Study",
    pdb: "1IEP",
    uniprot: "P00520",
    notes: "Reproducible?",
    criteria: "Both pass",
    objective: "review",
    checks: Array(5).fill(false),
  },
  "A",
  names,
)

test("A restored project recomputes review failures and preserves the question", () => {
  const project = makeProject(brief, report, { summary: "8".repeat(64) })
  project.assessment = { status: "approved", issues: [] }
  const restored = readProject(JSON.parse(JSON.stringify(project)))
  assert.deepEqual(restored.assessment, {
    status: "needs_review",
    issues: ["not_reproduced"],
    matched_fields: ["pdb", "uniprot"],
  })
  assert.deepEqual(makeBrief(restoreTarget(brief), null, names), brief)
  assert.deepEqual(makeProject(brief, { ...report, review: null }).assessment.issues, ["repeat_missing"])
  assert.throws(() => readProject({ ...project, provenance: { summary: "bad" } }))
})
test("Only shared, nonconflicting identifiers are accepted even in batch selection", () => {
  const other = { ...archive, uniprot: "P53779" }
  assert.throws(() => matchIdentity(brief, other), /mismatch/)
  assert.throws(() => matchIdentity(brief, { uniprot: null, pdb: null }), /no_match/)
  const a = { raw: archive, file: "one" },
    b = { raw: other, file: "two" }
  assert.deepEqual(
    matchingReports(brief, [a, b]).map((x) => x.file),
    ["one"],
  )
  assert.equal(matchingReports(brief, [a, b, a]).length, 2)
  assert.throws(() => matchingReports(brief, [b]), /mismatch/)
  assert.throws(() => matchingReports(brief, [a, { raw: brief }]), /need_report/)
})
test("Fine-tuning needs permission, examples, a decision and split checks", () => {
  const training = { ...brief, objective: "training" }
  const findings = (b, r) => makeProject(b, r).assessment
  assert.deepEqual(findings(training, report).issues, ["sources", "rights", "examples", "decision"])
  const complete = {
    ...training,
    sources: "Registry",
    rights: true,
    examples: true,
    decision: "Reviewed",
  }
  assert.equal(findings(complete, report).status, "for_expert_review")
  assert.deepEqual(findings(complete, { ...report, dataset: null }).issues, ["split_audit"])
  const dataset = { ...report.dataset, overlaps: { compounds: 1 }, counts: { validation: 0 } }
  assert.deepEqual(findings(complete, { ...report, dataset }).issues, ["incomplete_split", "overlap"])
  assert.equal(findings({ ...brief, objective: "experiment" }, report).status, "external_required")
})
test("Legacy briefs remain editable and malformed acknowledgements do not pass", () => {
  const old = { ...brief, objective: undefined, criteria: undefined }
  assert.equal(readProject(old).brief.objective, "scope")
  assert.equal(readProject(old).assessment.issues.length, 6)
  for (const bad of [
    { rights: "false" },
    { examples: 1 },
    { computation_started: true },
    { confirmations: [] },
    { pdb: "../x" },
    { objective: "x" },
  ])
    assert.throws(() => readProject({ ...brief, ...bad }))
})
test("Incomplete traces and inconsistent audit counts cannot back a review", () => {
  assert.throws(() => readReport({ ...archive, available: [] }))
  assert.throws(() => readReport({ ...archive, calls: [] }))
  assert.throws(() =>
    readReport({
      ...archive,
      dataset: { ...archive.dataset, overlaps: { ...archive.dataset.overlaps, scaffolds: 9000 } },
    }),
  )
})
