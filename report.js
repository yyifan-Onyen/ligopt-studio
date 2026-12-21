const defined = (ok) => {
  if (!ok) throw new Error("Invalid report")
}
const count = (x) => Number.isSafeInteger(x) && x >= 0 && x <= 1000000000
const score = (x) => Number.isFinite(x) && Math.abs(x) < 10000
const validTool = (n) => typeof n === "string" && /^[a-z_0-9]{1,60}$/.test(n)
const id = (v, r) => typeof v === "string" && r.test(v)
export const difference = (s) => s.baseline - s.selected

// Reject unrelated files, impossible totals and non-computational claims.
// Reconstruct from a whitelist so unrecognized JSON never reaches the download.
export function readReport(raw) {
  const {
    format,
    pdb,
    uniprot,
    method,
    scoring,
    baseline,
    selected,
    seed,
    threshold,
    steps,
    dockings,
    available,
  } = raw
  defined(format === "ligopt-review-1" && raw.experimentally_validated === false)
  defined(pdb === null || id(pdb, /^[A-Za-z0-9]{4}$/))
  defined(uniprot === null || id(uniprot, /^[A-Z0-9]{6}([A-Z0-9]{4})?$/))
  defined(id(method, /^[a-z_]{1,32}$/) && id(scoring, /^[a-z0-9_]{1,16}$/))
  defined([baseline, selected].every((v) => id(v, /^c\d{1,12}$/)))
  defined([steps, dockings].every(count) && Number.isSafeInteger(seed) && score(threshold))
  defined(
    Array.isArray(available) &&
      available.length <= 100 &&
      available.every(validTool) &&
      new Set(available).size === available.length,
  )
  const series = ({ baseline: a, selected: b, passed }) => {
    defined(score(a) && score(b) && typeof passed === "boolean")
    if (passed) defined(baseline !== selected && a - b >= threshold - 1e-8)
    if (baseline === selected) defined(a === b)
    return { baseline: a, selected: b, passed }
  }
  const search = series(raw.search)
  let review = null,
    dataset = null
  if (raw.review !== null) {
    defined(Number.isSafeInteger(raw.review.seed) && raw.review.seed !== seed)
    review = { ...series(raw.review), seed: raw.review.seed }
  }
  defined(Array.isArray(raw.calls) && raw.calls.length <= 5000)
  const calls = raw.calls.map(({ tool, error }) => {
    defined(validTool(tool) && typeof error === "boolean")
    defined(error || available.includes(tool))
    return { tool, error }
  })
  const pickCounts = (data, keys) =>
    Object.fromEntries(
      keys.map((k) => {
        defined(count(data[k]))
        return [k, data[k]]
      }),
    )
  const evidence = pickCounts(raw.evidence, ["train", "hits", "ligands", "groups"])
  defined(evidence.ligands <= evidence.hits && evidence.groups <= evidence.hits)
  if (evidence.hits) {
    defined(evidence.train > 0 && evidence.ligands > 0 && evidence.groups > 0)
    defined(calls.some((c) => c.tool === "search_assay_evidence" && !c.error))
  }
  if (raw.dataset !== null) {
    const d = raw.dataset
    dataset = {
      counts: pickCounts(d.counts, ["train", "validation", "test"]),
      overlaps: pickCounts(d.overlaps, ["molecules", "compounds", "scaffolds"]),
      ...pickCounts(d, ["groups", "scaffolds", "molecules"]),
    }
    const n = Object.values(dataset.counts).reduce((a, b) => a + b, 0)
    defined(
      dataset.counts.train === evidence.train &&
        n > 0 &&
        dataset.groups > 0 &&
        dataset.groups <= n &&
        dataset.molecules > 0 &&
        dataset.molecules <= n &&
        dataset.scaffolds > 0 &&
        dataset.scaffolds <= dataset.molecules &&
        dataset.overlaps.scaffolds <= dataset.scaffolds &&
        dataset.overlaps.molecules <= dataset.molecules &&
        dataset.overlaps.compounds <= n,
    )
  }
  let insights
  if (raw.insights !== undefined) {
    defined(raw.insights.model === "gpt-4.1-mini")
    const sections = {}
    for (const k of [
      "result_en",
      "result_zh",
      "evidence_en",
      "evidence_zh",
      "training_en",
      "training_zh",
    ]) {
      const line = raw.insights.sections[k]
      defined(typeof line === "string" && line.length <= 800 && !/sk-|https?:|[<>]/i.test(line))
      sections[k] = line
    }
    insights = { model: raw.insights.model, sections }
  }
  return {
    insights,
    format,
    pdb,
    uniprot,
    method,
    scoring,
    baseline,
    selected,
    seed,
    threshold,
    steps,
    dockings,
    available,
    search,
    review,
    calls,
    evidence,
    dataset,
    experimentally_validated: false,
  }
}
