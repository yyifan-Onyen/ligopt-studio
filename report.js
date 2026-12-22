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
    if ("rule" in raw.review || "trials" in raw.review) {
      const { rule, trials, exhaustiveness, search_rmsd } = raw.review
      defined(rule === "three-paired-seeds-v1" && Array.isArray(trials) && trials.length === 3)
      defined(seed >= 0 && seed <= 2147483642)
      defined(count(exhaustiveness) && exhaustiveness >= 1 && exhaustiveness <= 128)
      defined(search_rmsd === null || (score(search_rmsd) && search_rmsd >= 0))
      const check = (item) => {
        const pair = series(item)
        defined(pair.passed === (baseline !== selected && difference(pair) >= threshold))
        return pair
      }
      check(search)
      const rows = trials.map((item, i) => {
        defined(item.seed === seed + i + 1)
        defined(search_rmsd === null ? item.rmsd === null : score(item.rmsd) && item.rmsd >= 0)
        return { ...check(item), seed: item.seed, rmsd: item.rmsd }
      })
      const worst = rows.reduce((a, b) => difference(b) < difference(a) ? b : a)
      for (const k of ["seed", "baseline", "selected", "passed"]) defined(worst[k] === review[k])
      Object.assign(review, { rule, exhaustiveness, search_rmsd, trials: rows })
    }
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
  const staged = method === "funnel" || method === "iterative"
  defined(staged === ("funnel" in raw))
  if (method === "iterative") defined(review?.trials && steps <= 6)
  if (method === "funnel") defined(review?.trials && steps === Math.ceil(raw.funnel.proposed / 16))
  return {
    ...(staged ? { funnel: readFunnel(raw.funnel, raw) } : {}),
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

// Recompute the pre-submission cutoffs and tie breaks from the archived pairs.
function readFunnel(data, r) {
  const { proposal_cap, shortlist_cap, finalist_cap, selection_seed, proposed, invalid,
    duplicates, constraints, eligible, sites, fragments, selection_dockings,
    selection_baseline, chosen, rule } = data
  const multi = r.method === "iterative"
  defined(rule === (multi ? "iterative-pool-v1" : "diverse-pool-v1") && proposal_cap === 64 && chosen === r.selected)
  if (!multi) defined(!("rounds" in data || "dock_caps" in data || "edit_caps" in data))
  defined([shortlist_cap, proposed, invalid, duplicates, constraints, eligible, sites,
    fragments, selection_dockings].every(count))
  defined(shortlist_cap > 0 && shortlist_cap <= 19 && finalist_cap === Math.min(shortlist_cap, 3))
  defined(selection_seed === r.seed + 4 && r.baseline === "c0000")
  defined(proposed <= 64 && proposed === eligible + invalid + duplicates + constraints)
  const parse = (row, allowMissing) => {
    defined(id(row.id, /^c[0-9]{4}$/) && +row.id.slice(1) > 0 && +row.id.slice(1) <= proposed)
    defined(score(row.score) || (allowMissing && row.score === null))
    return { id: row.id, score: row.score }
  }
  defined(Array.isArray(data.shortlist) && data.shortlist.length <= Math.min(shortlist_cap, eligible))
  if (!multi) defined(data.shortlist.length === Math.min(shortlist_cap, eligible))
  const shortlist = data.shortlist.map(x => parse(x, true))
  const n = shortlist.length
  defined(r.dockings === n + 1 && new Set(shortlist.map(x => x.id)).size === n)
  defined(sites <= n && fragments <= Math.min(n, 7) && (!n || (sites && fragments)))
  const primary = shortlist.filter(x => x.score !== null)
  defined(!n || primary.length > 0)
  const order = (a,b) => a.score - b.score || Number(a.id.slice(1)) - Number(b.id.slice(1))
  const expected = primary.filter(x => r.search.baseline - x.score >= r.threshold)
    .sort(order).slice(0, finalist_cap)
  defined(Array.isArray(data.finalists) && data.finalists.length === expected.length)
  const finalists = data.finalists.map(x => parse(x, false))
  defined(finalists.every((x,i) => x.id === expected[i].id))
  defined(selection_dockings === (expected.length ? expected.length + 1 : 0))
  defined(expected.length ? score(selection_baseline) : selection_baseline === null)
  const winner = expected.map((x,i) => ({ ...x, gain: Math.min(
    r.search.baseline - x.score, selection_baseline - finalists[i].score,
  )})).filter(x => x.gain >= r.threshold).sort((a,b) => b.gain - a.gain || order(a,b))[0]
  defined(chosen === (winner?.id ?? r.baseline))
  defined(r.search.selected === (winner?.score ?? r.search.baseline))
  return { ...(multi ? readRounds(data, shortlist, order, r.steps) : {}),
    rule, proposal_cap, shortlist_cap, finalist_cap, selection_seed, proposed, invalid,
    duplicates, constraints, eligible, sites, fragments, shortlist, selection_baseline,
    selection_dockings, finalists, chosen }
}

// Generation and docking can be several rounds apart when open slots are backfilled.
function readRounds(data, scores, order, steps) {
  const n = data.shortlist_cap
  const first = Math.ceil(n / 2), second = Math.round(5 * (n - first) / 8)
  const edit_caps = [32, 20, 12], dock_caps = [first, second, n - first - second]
  const equal = (a,b) => Array.isArray(a) && a.length === b.length && b.every((x,i) => a[i] === x)
  defined(equal(data.edit_caps, edit_caps) && equal(data.dock_caps, dock_caps))
  defined(Array.isArray(data.rounds) && data.rounds.length <= 3)
  const rounds = [], pending = [], ends = []
  let offset = 0, total = 0, parents = ["c0000"], minSteps = 0, maxSteps = 0
  for (const [i, limit] of dock_caps.entries()) {
    if (!limit || !parents.length) break
    const row = data.rounds[i]
    defined(row?.number === i + 1 && equal(row.parents, parents))
    const { number, proposed, eligible, leader, remaining } = row
    defined(count(proposed) && proposed <= edit_caps[i] && count(eligible) && eligible <= proposed)
    minSteps += Math.ceil(proposed / 16)
    maxSteps += Math.min(proposed, parents.length + Math.max(0, Math.floor((proposed - parents.length) / 16)))
    total += proposed
    ends.push(total)
    pending.push(eligible)
    const pool = pending.reduce((x,y) => x + y, 0)
    defined(Array.isArray(row.picked) && row.picked.length === Math.min(limit, pool))
    const start = offset
    const picked = row.picked.map(({ id, parent, origin }, k) => {
      defined(scores[offset++]?.id === id && count(origin) && origin >= 1 && origin <= number)
      defined(origin === ends.findIndex(last => +id.slice(1) <= last) + 1 && --pending[origin - 1] >= 0)
      defined((origin === number) === (k < eligible))
      defined((origin === number ? parents : rounds[origin - 1].parents).includes(parent))
      return { id, parent, origin }
    })
    const ranked = scores.slice(start, offset).filter(x => x.score !== null).sort(order)
    defined(!picked.length || ranked.length > 0)
    defined(leader === (ranked[0]?.id ?? null) && remaining === pool - picked.length)
    rounds.push({ number, parents, proposed, eligible, picked, leader, remaining })
    parents = ranked.slice(0, 2).map(x => x.id)
  }
  defined(rounds.length === data.rounds.length && total === data.proposed && offset === scores.length)
  defined(steps >= minSteps && steps <= maxSteps && rounds.reduce((s,r) => s + r.eligible, 0) === data.eligible)
  return { rounds, edit_caps, dock_caps }
}
