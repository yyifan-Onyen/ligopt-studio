import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { coveragePanel, pose, readDesign } from "../design.js"

const molecule = `
  fixture

  3  2  0  0  0  0  0  0  0  0999 V2000
    0.0000    1.0000    2.0000 C   0  0  0  0
    0.0000    1.0000    3.2000 O   0  0  0  0
    0.0000    1.0000    4.2000 H   0  0  0  0
  1  2  1  0
  2  3  1  0
M  END
$$$$`
function fixture() {
  const report = JSON.parse(readFileSync(new URL("../assets/example.json", import.meta.url)))
  const candidates = ["baseline", "selected"].map((key) => ({
    id: report[key],
    score: report.search[key],
    smiles: "CO",
    properties: { mw: 32, logp: 0, qed: 0.4 },
    sdf: molecule,
  }))
  return {
    format: "ligopt-design-1",
    report, candidates, backbone: "",
    source: {
      site: "estimated", source: "PDB", name: "PDB", seed_source: "screen", screen: ["CO", "CC", "CN", "C"].map((smiles, i) => ({ smiles, score: -5 + i, status: "ok" })),
      pocket: { center: [0, 0, 0], size: [20, 20, 20] },
    },
    total_dockings: report.dockings + 6,
    review_dockings: 2,
  }
}

test("Display explicit heavy-atom bonds and reject malformed poses", () => {
  const { atoms, bonds } = pose(molecule)
  assert.deepEqual(atoms, [[0, 1, 2], [0, 1, 3.2]])
  assert.deepEqual(bonds, [atoms])
  assert.throws(() => pose(molecule.replace("  1  2  1", "  1  9  1")))
  assert.throws(() => pose(molecule.replace("0.0000", "NaN   ")))
})

test("Sort by score without changing the selected ID or conflating repeat and search", () => {
  const d = readDesign(fixture())
  assert.equal(d.candidates[0].id, d.report.selected)
  assert.equal(d.report.search.passed, true)
  assert.equal(d.report.review.passed, false)
})

test("Reject altered scores, identities, invalid coordinates or inconsistent budgets", () => {
  for (const change of [
    (d) => d.candidates[0].score++,
    (d) => d.candidates[0].id = "c0002",
    (d) => d.source.pocket.center[2] = NaN,
    (d) => d.total_dockings--,
    (d) => d.source.screen[1].score = -7,
    (d) => d.source.pocket.size[1] = -1,
    (d) => d.report.review = null,
    (d) => d.report.experimentally_validated = true,
  ]) {
    const d = fixture()
    change(d)
    assert.throws(() => readDesign(d))
  }
})

function withTrials() {
  const data = fixture()
  const { seed, review } = data.report
  const trials = [1, -0.75, 0.7].map((gain, i) => ({
    baseline: -7, selected: -7 - gain, seed: seed + i + 1, passed: gain >= 0.5, rmsd: 2.1 + i,
  }))
  Object.assign(review, trials[1], { rule: "three-paired-seeds-v1", trials, search_rmsd: 1.9, exhaustiveness: 2 })
  data.review_dockings += 4
  data.total_dockings += 4
  return data
}

test("All three repeats must clear the threshold even when their median passes", () => {
  const { review } = readDesign(withTrials()).report
  assert.deepEqual(review.trials.map((x) => x.passed), [true, false, true])
  assert.equal(review.passed, false)
  assert.equal(review.seed, review.trials[1].seed)
})

test("A gain at the threshold passes and the full paired result survives export", () => {
  const d = withTrials()
  const r = d.report.review
  Object.assign(r.trials[1], { selected: -7.5, passed: true })
  Object.assign(r, r.trials[1])
  const saved = readDesign(d)
  assert.equal(saved.report.review.passed, true)
  assert.deepEqual(readDesign(JSON.parse(JSON.stringify(saved))).report, saved.report)
  d.report.seed = Number.MAX_SAFE_INTEGER
  r.trials.forEach((item, i) => item.seed = d.report.seed + i + 1)
  r.seed = r.trials[1].seed
  assert.throws(() => readDesign(d))
})

test("A report cannot hide a repeat, reuse seeds, change the worst pair or drop pose checks", () => {
  for (const change of [
    (r) => r.trials.pop(),
    (r) => { r.trials[1].seed = r.trials[0].seed },
    (r) => { r.trials[1].rmsd = null },
    (r) => { r.trials[1].passed = true },
    (r) => { r.search_rmsd = -1 },
    (r) => { r.baseline = -7.2 },
    (r) => Object.assign(r, r.trials[0]),
    (r) => { delete r.trials },
  ]) {
    const d = withTrials()
    change(d.report.review)
    assert.throws(() => readDesign(d))
  }
})

test("The diagnostic separation matches the two reported pocket centers", () => {
  const d = fixture()
  d.source.localization = {
    method: "peak6", alternative: "density9", centers: [[0, 0, 0]],
    alternative_center: [0, 3, 4], separation: 5,
  }
  assert.equal(readDesign(d).source.localization.separation, 5)
  d.source.localization.separation = 0
  assert.throws(() => readDesign(d))
})

function staged() {
  const d = withTrials()
  const r = d.report
  r.method = "funnel"
  r.steps = 1
  r.funnel = {
    rule: "diverse-pool-v1", proposed: 7, duplicates: 1, invalid: 1, constraints: 1, eligible: 4,
    proposal_cap: 64, shortlist_cap: 2, finalist_cap: 2, sites: 2, fragments: 2,
    shortlist: [{ id: "c0001", score: -13 }, { id: "c0002", score: r.search.selected }],
    selection_seed: r.seed + 4, selection_baseline: -8, selection_dockings: 3,
    finalists: [{ id: "c0001", score: -7 }, { id: "c0002", score: -9 }], chosen: r.selected,
  }
  d.proposals = 7
  d.total_dockings += 3
  d.candidates[1].parent = r.baseline
  d.candidates.push({ ...d.candidates[1], id: "c0001", score: -13, smiles: "CF" })
  return d
}

test("A second comparison can overrule the initial winner before the three repeats", () => {
  const data = readDesign(staged())
  assert.equal(data.candidates[0].id, "c0001")
  assert.equal(data.report.funnel.chosen, "c0002")
  assert.equal(data.report.review.passed, false)
  assert.deepEqual(readDesign(JSON.parse(JSON.stringify(data))).report.funnel, data.report.funnel)
})

test("Reject invalid attrition, a hidden finalist, reused seeds and inconsistent budgets", () => {
  for (const change of [
    (f) => f.eligible--,
    (f) => f.shortlist.pop(),
    (f) => f.shortlist[1].score++,
    (f) => f.finalists.reverse(),
    (f) => f.finalists.pop(),
    (f) => f.selection_seed--,
    (f) => f.finalists[0].score = -12,
    (f) => f.selection_dockings--,
    (f) => f.fragments = 9,
    (f) => f.chosen = "c0001",
  ]) {
    const d = staged()
    change(d.report.funnel)
    assert.throws(() => readDesign(d))
  }
  const d = staged()
  delete d.report.funnel
  assert.throws(() => readDesign(d))
})

function multi(backfill = false) {
  const d = staged()
  const r = d.report
  r.method = "iterative"
  r.steps = 2
  const parent = backfill ? r.baseline : "c0001"
  d.candidates[1].parent = parent
  Object.assign(r.funnel, {
    rule: "iterative-pool-v1", edit_caps: [32,20,12], dock_caps: [1,1,0],
    rounds: [
      { number: 1, parents: ["c0000"], proposed: backfill ? 6 : 1, eligible: backfill ? 4 : 1,
        picked: [{id:"c0001", parent:"c0000", origin:1}], leader:"c0001", remaining: backfill ? 3 : 0 },
      { number: 2, parents: ["c0001"], proposed: backfill ? 1 : 6, eligible: backfill ? 0 : 3,
        picked: [{id:"c0002", parent, origin:backfill ? 1 : 2}], leader:"c0002", remaining: 2 },
    ],
  })
  return d
}

test("Multi-round reports preserve generation separately from docking and strip extras", () => {
  for (const backfill of [true, false]) {
    const d = multi(backfill)
    d.report.funnel.rounds[0].internal = "omit"
    const result = readDesign(d)
    assert.deepEqual(result.report.funnel, multi(backfill).report.funnel)
    assert.deepEqual(readDesign(JSON.parse(JSON.stringify(result))).report, result.report)
  }
})

test("Reject hidden extra rounds, invalid parents, order, backfills and mismatched structure lineage", () => {
  for (const change of [
    f => f.rounds.pop(), f => f.rounds.push({}), f => f.rounds[0].number++,
    f => f.rounds[1].parents.reverse().push("c0000"), f => f.rounds[1].remaining++,
    f => f.rounds[1].picked[0].origin--, f => f.rounds[0].picked[0].id = "c0002",
    f => f.rounds[0].leader = "c0002", f => f.dock_caps.reverse(),
    f => f.rounds[0].picked[0].parent = "c0001", f => f.rounds[1].picked[0].origin = 9,
  ]) {
    const d = multi()
    change(d.report.funnel)
    assert.throws(() => readDesign(d))
  }
  const d = multi(true)
  d.candidates[1].parent = "c0001"
  assert.throws(() => readDesign(d))
})

test("Tool totals follow unique calls and successes, including legacy reports", () => {
  const data = fixture()
  const t = en => en
  const report = { available: ["get_history", "review_failures", "inspect_pose_agreement"], calls: [
    { tool: "get_history", error: true }, { tool: "get_history", error: false },
    { tool: "inspect_pose_agreement", error: true },
  ] }
  const render = d => coveragePanel(d, t, s => s)
  assert.match(render(data), /17 listed/)
  data.report = report
  data.tool_coverage = { enabled: 100, successful: 99, unavailable: {
    read_uniprot_record: "missing_reference", read_pdb_entry: "<img src=x>",
  } }
  const html = render(data)
  assert.match(html, /17 listed · 3 enabled · 2 called · 1 succeeded/)
  assert.match(html, /Partial success · 1\/2/)
  assert.match(html, /Failed · 0\/1/)
  assert.match(html, /Enabled, unused/)
  assert.match(html, /No matching snapshot/)
  assert.doesNotMatch(html, /<img/)
})
