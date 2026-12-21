import { readReport } from "./report.js"

const checkKeys = ["identity", "preparation", "region", "starting_material", "agreement"]
const digest = /^[0-9a-f]{64}$/
const sources = [
  "protocol",
  "summary",
  "candidates",
  "calls",
  "review",
  "evidence",
  "references",
  "splits",
  "report",
]
export const objectives = ["scope", "review", "training", "experiment"]
export const idPattern = /^(?:[0-9][A-Z0-9]{3}|[A-Z0-9]{6}|[A-Z0-9]{10})$/
const valid = (ok) => {
  if (!ok) throw Error("invalid")
}
const text = (v, limit) => {
  valid(typeof v === "string" && [...v].length <= limit)
  return v
}
const nullable = (v, limit) => (v == null ? null : text(v, limit))
function readBrief(b) {
  valid(b?.format === "ligopt-intake-1" && b.computation_started === false)
  valid(b.pdb == null || (typeof b.pdb === "string" && /^[A-Z0-9]{4}$/.test(b.pdb)))
  valid(
    b.uniprot == null ||
      (typeof b.uniprot === "string" && /^[A-Z0-9]{6}([A-Z0-9]{4})?$/.test(b.uniprot)),
  )
  valid(
    b.structure_sha256 == null ||
      (typeof b.structure_sha256 === "string" && digest.test(b.structure_sha256)),
  )
  valid(Array.isArray(b.confirmations) && b.confirmations.length === 5)
  valid(text(b.target, 180).trim())
  valid(objectives.includes(b.objective ?? "scope"))
  valid(typeof (b.rights ?? false) === "boolean" && typeof (b.examples ?? false) === "boolean")
  return {
    format: b.format,
    target: b.target,
    pdb: b.pdb ?? null,
    uniprot: b.uniprot ?? null,
    chain: nullable(b.chain, 1),
    structure_sha256: b.structure_sha256 ?? null,
    protein: nullable(b.protein, 1000),
    organism: nullable(b.organism, 300),
    question: text(b.question, 3000),
    objective: b.objective ?? "scope",
    criteria: text(b.criteria ?? "", 1000),
    constraints: text(b.constraints ?? "", 1000),
    sources: text(b.sources ?? "", 1000),
    decision: text(b.decision ?? "", 2000),
    rights: b.rights ?? false,
    examples: b.examples ?? false,
    confirmations: b.confirmations.map((c) => {
      valid(typeof c.confirmed === "boolean")
      return { topic: text(c.topic, 250), confirmed: c.confirmed }
    }),
    computation_started: false,
  }
}
export function makeBrief(target, chain, topics) {
  return readBrief({
    ...Object.fromEntries(
      [
        "pdb",
        "uniprot",
        "protein",
        "organism",
        "structure_sha256",
        "criteria",
        "constraints",
        "sources",
        "decision",
        "objective",
        "rights",
        "examples",
      ].map((k) => [k, target[k]]),
    ),
    format: "ligopt-intake-1",
    target: target.name,
    chain: chain ?? target.chain ?? null,
    question: target.notes,
    confirmations: topics.map((topic, i) => ({ topic, confirmed: target.checks[i] })),
    computation_started: false,
  })
}
export function restoreTarget(brief, provenance = {}) {
  const { target: name, question: notes, confirmations, ...rest } = brief
  return { ...rest, name, notes, checks: confirmations.map((c) => c.confirmed), provenance }
}
export function matchIdentity(brief, report) {
  const shared = []
  for (const key of ["pdb", "uniprot"]) {
    if (!brief[key] || !report[key]) continue
    if (brief[key] !== report[key].toUpperCase()) throw Error("mismatch")
    shared.push(key)
  }
  if (!shared.length) throw Error("no_match")
  return shared
}
export function matchingReports(brief, records) {
  const matches = []
  for (const record of records) {
    if (record.raw?.format !== "ligopt-review-1") throw Error("need_report")
    const parsed = readReport(record.raw)
    try {
      matchIdentity(brief, parsed)
    } catch (error) {
      if (records.length === 1) throw error
      continue
    }
    matches.push({ file: record.file, parsed })
  }
  if (!matches.length) throw Error("no_match")
  return matches
}
// Keep this projection in sync with ligand_opt.project.assess_project. No imported verdict is trusted.
export function assessProject(b, report) {
  const matched_fields = report ? matchIdentity(b, report) : []
  const issues = []
  if (!b.question.trim()) issues.push("question")
  if (!b.criteria.trim()) issues.push("criteria")
  if (b.objective === "scope") {
    if (!(b.pdb || b.uniprot || b.structure_sha256)) issues.push("reference")
    b.confirmations.forEach((c, i) => {
      if (!c.confirmed) issues.push(checkKeys[i])
    })
  } else if (b.objective === "experiment") issues.push("external_test")
  else if (!report) issues.push("archive")
  if (b.objective === "training") {
    const dataset = report?.dataset
    if (!dataset) issues.push("split_audit")
    else {
      if (Object.values(dataset.counts).some((n) => !n)) issues.push("incomplete_split")
      if (Object.values(dataset.overlaps).some((n) => n)) issues.push("overlap")
    }
    if (!b.sources.trim()) issues.push("sources")
    if (!b.rights) issues.push("rights")
    if (!b.examples) issues.push("examples")
    if (!b.decision.trim()) issues.push("decision")
  }
  if (report && b.objective === "review") {
    if (!report.review) issues.push("repeat_missing")
    else if (!report.search.passed || !report.review.passed) issues.push("not_reproduced")
    if (report.calls.some((c) => c.error)) issues.push("call_errors")
  }
  return {
    status:
      b.objective === "experiment"
        ? "external_required"
        : issues.length
          ? "needs_review"
          : "for_expert_review",
    issues,
    matched_fields,
  }
}
export function makeProject(brief, report = null, provenance = {}) {
  const assessment = assessProject(brief, report)
  const fingerprints = {}
  valid(provenance && typeof provenance === "object" && !Array.isArray(provenance))
  for (const key of sources)
    if (Object.hasOwn(provenance, key)) {
      valid(report && typeof provenance[key] === "string" && digest.test(provenance[key]))
      fingerprints[key] = provenance[key]
    }
  return { format: "ligopt-project-1", brief, report, provenance: fingerprints, assessment }
}
export function readProject(raw) {
  if (raw?.format === "ligopt-intake-1") return makeProject(readBrief(raw))
  valid(raw?.format === "ligopt-project-1")
  return makeProject(
    readBrief(raw.brief),
    raw.report === null ? null : readReport(raw.report),
    raw.provenance,
  )
}
export async function fingerprint(file) {
  const result = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
  return Array.from(new Uint8Array(result), (b) => b.toString(16).padStart(2, "0")).join("")
}
