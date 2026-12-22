import test from "node:test"
import assert from "node:assert/strict"
import { contexts, findEntries, fromSource, library, papers } from "../library.js"
import { catalog, stages, toolInfo } from "../tools.js"

test("The library shares the original lookups without extending the run registry", () => {
  assert.equal(new Set(library.map((tool) => tool.key)).size, library.length)
  assert.deepEqual(
    findEntries("", "all", "ligopt").map(({ key }) => key),
    catalog.map(({ key }) => key),
  )
  assert.equal(library.filter((item) => item.local && item.refs.length).length, 6)
  assert.equal(toolInfo("RFdiffusion3").stage, -1)
  for (const item of library) {
    assert.ok(stages[item.stage])
    assert.ok(Number.isInteger(item.image) && item.image >= 0 && item.image < 17)
    for (const key of ["en", "zh", "description", "explanation"]) assert.ok(item[key].trim())
    assert.ok(item.local || item.refs.length)
    assert.equal(item.refs.length, new Set(item.refs.map((ref) => ref.source)).size)
    for (const { source, page, context } of item.refs) {
      assert.ok(papers[source].url.startsWith("https://"))
      assert.ok(contexts[context])
      assert.ok(Number.isInteger(page) && page > 0 && page <= { nvidia: 41, claude: 69 }[source])
    }
  }
})

test("The inventory includes NVIDIA Table 1, Figure 1 and the Claude methods list", () => {
  const expected = {
    nvidia: [
      "Paper2Agent", "PaperClip", "Proteina-Complexa", "RFD4-Proteina", "Protein Hunter",
      "PXDesign", "AlphaFold2", "AlphaFold-Multimer", "Protenix v2", "Boltz-2", "OpenFold3",
      "RoseTTAFold3", "AlloGen", "ESM3ΔG", "TMol", "Hotspot consensus", "Assay Builder",
      "PubMed", "Semantic Scholar", "UniProt", "RCSB PDB", "AlphaFold DB", "STRING",
    ],
    claude: [
      "RFdiffusion", "RFdiffusion3", "FreeBindCraft", "BoltzGen", "PXDesign", "Proteina-Complexa",
      "Genie 3", "Mosaic", "ESMFold2 Inversion", "FoldCraft", "BoltzDesign1", "Protein Hunter",
      "SolubleMPNN", "Multistate SolubleMPNN", "SolubleCaliby", "ESMFold2-Fast", "ESMFold2",
      "Protenix v2", "ipSAE", "DockQ / scDockQ", "MMseqs2", "UniRef90", "US-align", "TM-align",
    ],
  }
  for (const [source, names] of Object.entries(expected)) {
    const items = findEntries("", "all", source)
    for (const name of names) assert.equal(items.filter((item) => item.en === name).length, 1, name)
  }
  const shared = findEntries("", "all", "both")
  assert.deepEqual(shared, library.filter((t) => fromSource(t, "nvidia") && fromSource(t, "claude")))
})

test("Search handles aliases, punctuation, translation and stage", () => {
  for (const [q, name] of [
    [" Protenix-v2 ", "Protenix v2"], ["af2", "AlphaFold2"], ["ESM3dG", "ESM3ΔG"],
    ["ESM3Δ𝐺", "ESM3ΔG"], ["scDockQ", "DockQ / scDockQ"], ["RFD4-Complexa", "RFD4-Proteina"],
    ["UniProtKB", "UniProt"], ["read_uniprot_record", "UniProt"], ["测定证据", "Assay evidence"],
  ]) assert.ok(findEntries(q, "all", "all").some((t) => t.en === name), q)
  assert.equal(findEntries("RFdiffusion3", "0", "claude").length, 0)
  assert.equal(findEntries("RFdiffusion3", "2", "claude").length, 1)
  assert.equal(findEntries("Protenix v2", "0", "both").length, 1)
})

test("Optional interfaces and background mentions are scoped to each paper", () => {
  const direct = (q, source) => findEntries(q, "all", source, true).map((item) => item.en)
  assert.deepEqual(direct("BoltzGen", "nvidia"), [])
  assert.deepEqual(direct("BoltzGen", "claude"), ["BoltzGen"])
  assert.deepEqual(direct("BoltzGen", "both"), [])
  assert.deepEqual(direct("TMol", "nvidia"), [])
  assert.deepEqual(direct("Protenix v2", "both"), ["Protenix v2"])
  assert.deepEqual(direct("RoseTTAFold3", "all"), [])
})
