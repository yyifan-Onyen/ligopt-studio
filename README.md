# LigOpt Studio

[Open the interactive workspace](https://yyifan-onyen.github.io/ligopt-studio/)

Start with a scientist's question or a protein record. LigOpt Studio keeps the question, evidence and review together in an editable local project. The interface supports English and Simplified Chinese.

## Start a review on GitHub Pages

Enter a research question in English or Chinese and select **Run workflow**. You can add constraints, success criteria, a structure or data. The workflow opens a live evidence review. Ligand design has a separate entry point. No sign-in, installation or personal API key is required. Try “Which organism does P00520 refer to?” or open the [recorded example](https://yyifan-onyen.github.io/ligopt-studio/#research/public).

Select **Try 3K1K** to trace a PDB entry to its primary publication. A question can include a PDB ID, UniProt accession, PMID or DOI. The service can discover linked publication IDs from the entry. GPT-5.5 selects checks, receives results and can revise the plan. It writes an assessment citing successful events when evidence is available. Missing inputs or unsupported requests can stop at planning. Select an evidence number to highlight its entry in Agent activity. Export the trajectory to review the full event history.

The public service supports eight read-only checks covering UniProt or RCSB identity, PubMed citations, PubMed abstracts, Europe PMC articles, Crossref DOI metadata, comparison of publication IDs, CSV statistics and PDB file counts. Indexed abstracts can be incomplete. Sources describing the same paper are not independent confirmations. A valid citation points to a retrieved record, and the reader still needs to verify that it supports the model's interpretation. The tool library also lists reference material and tools available only in other environments.

Only submit public information. The service sends the question (including any success criteria), constraints, available checks and returned observations to OpenAI. Public IDs may be forwarded to the associated databases. CSV and PDB contents stay in the browser. Only aggregate counts are sent for file checks. The owner pays for all GPT-5.5 turns. Each accepted review reserves one slot even if a provider subsequently fails. The service stores pseudonymous usage counters and accepts up to 2 starts per minute per source and 30 per UTC day across the site.

The latest 20 reviews can be reopened in the same tab when session storage is enabled. Export the trajectory before closing the tab. Review IDs do not grant access to other visitors' questions. The [Protein Harness](https://yyifan-onyen.github.io/ligopt-studio/#harness) page also reads exported CLI summaries in the browser. Imported summaries are unverified.

## Companion research checkout

The sections below describe optional features in the separate research checkout. The hosted review works without this checkout.

## Design from one target

Run `ligopt studio` in the companion research checkout or `bash scripts/start_studio.sh` from its root. Open [Design on this computer](http://127.0.0.1:8765/#design). The optional `--web-root` flag accepts a separate checkout of this frontend.

1. Enter one PDB ID, UniProt accession or local library name, or choose a full-atom PDB file. Select **Run local design**. The server stores the submitted structure and the run on the same computer. Public identifiers may be looked up at UniProt and RCSB. Uploaded structures do not trigger public lookups.
2. Prepared development tasks supply their own box and starter. For new structures the workflow uses a single rigid protein chain. It proposes a site from a bound group or estimates a cavity, then screens four starters. For estimated sites, inspect the candidate centers and the separation between the two geometric estimates. Agreement cannot establish accuracy. Check chain selection and omitted waters, metals and cofactors before interpreting a ranking.
3. Choose a local search strategy. **Staged** generates up to 64 single edits, filters duplicates and constraint violations, then picks up to 16 new molecules for docking based on site, fragment and fingerprint diversity. **Smaller shortlist** caps this at 8. **Multi-round** is experimental. It splits up to 64 edits across three rounds (32, 20, 12) and allocates 8, 5 and 3 docking slots. The next round edits up to two top scorers from the previous round. Unscored eligible molecules from earlier rounds fill vacancies. All scored candidates compete together. Up to three candidates clearing the cutoff advance to a second seed with the same baseline. Each must clear the cutoff twice. The largest lower gain wins, with ties resolved by first gain then ID. If none qualifies, the starter stays. **Step by step** follows the current leader without a finalist stage. Staged and Multi-round allow 31 total dockings each, Smaller shortlist allows 23 and Step by step allows 15, including starter selection and review.
4. In **Search rounds**, check the generation and docking rounds separately. Select a parent, a scored molecule or a member of the final lineage to inspect its pose without changing the locked result. Open **Inspect exclusions and finalist scores** to see the counts and score comparisons. Molecules dropped before docking have no score. Select a molecule to rotate its search pose or download the corresponding SDF. After selection AutoDock Vina repeats the same comparison with three preselected seeds at fixed search effort. The summary shows the lowest repeat gain. The table shows each pair, the median and range, ranking reversals and starting-pose RMSD when a reference is available. A score pass requires a new molecule and gains meeting the cutoff in each applicable selection round and all three repeats. Binding remains experimentally unverified. Older single-repeat designs carry a separate label.
5. **Save with structures** downloads `design.json`, including the backbone, poses and SMILES. **Export report** downloads the limited `ligopt-review-1` summary. A static site can open saved results without a server. Running new calculations requires the local companion. Keep private results out of public assets.

The companion stores a separate `trajectory_index.json` with the local run. It records the policy, event counts, file digests and combined score verdict. The training label remains unset. A successful search can still fail the repeats.

## Review a project

1. Choose **Create a brief**. The question, constraints and success criteria carry over from the home page. Select **Run workflow** to check the evidence for the current brief and reference. Linked reports and optional records stay local.
2. Expand **Optional project records** to add expert notes, record sources or choose a summary goal. The workflow runs without the checklist. **Scope a new project** identifies missing information. **Check a completed run** compares archived search and repeat outcomes. **Assess data for fine-tuning** checks split coverage, overlap and self-reported permissions, examples and expert review. **Check experimental evidence** flags the need for external measurements.
3. **Link report** accepts one or more completed report files. At least one PDB or UniProt identifier must be shared. All shared identifiers must agree. Choose the run if several match. Check construct, chain and scientific relevance separately.
4. **Project summary** displays findings by stage. Print or save a PDF, then use **Save project** to keep an editable JSON copy. **Open file** accepts a project, an earlier intake brief or a standalone run report. Project briefs keep a fingerprint. Reopen the original structure to restore the project viewer.

Project review uses explicit rules. It does not interpret free text, run a new design job, validate experimental activity or train a model. Digests help compare source files. Imported reports and attestations still require independent verification.

With the companion LigOpt CLI, **Save brief** provides input for a local archive review. Supply an explicit completed run, or use `--library` to find one unambiguous target match among its immediate subdirectories. Omit `--assays` when the original split file is unavailable.

```sh
ligopt review-project ligopt-brief.json --run RUN_DIR --assays split.csv --output project.json
```

## What you can do

- **Workspace** starts with an empty target field. Enter a UniProt accession or a four-character PDB identifier, or drop one local `.pdb` or `.ent` file up to 10 MB. UniProt lookups show the species and linked structures. The viewer displays a Cα cartoon of the longest protein chain in the first model, restricted to mapped chains when available. **Open a structure** is a viewer only. Close it to return to your draft and attachments. It leaves the research question, project and design inputs unchanged.
- **Try an example** opens the archived ABL1 run and its [1IEP](https://www.rcsb.org/structure/1IEP) crystal reference. Toggle a series to isolate it. Select the verdict to inspect both baselines and seeds. Typing `1IEP` yourself opens a fresh project without loading the example scores.
- **[Tool library](https://yyifan-onyen.github.io/ligopt-studio/#tools)** combines LigOpt’s 17 report tools with a bilingual index of research software, models, data resources, metrics and experimental methods. Select a source or a stage, search names and aliases, then open an entry to check the original paper and page. The illustrated shortcuts on the home page represent the 17 LigOpt tools.
- **Open file** reads `ligopt-intake-1`, `ligopt-project-1` and `ligopt-review-1` JSON files. [A sample report](assets/example.json) documents the last format. The CLI and research archives are maintained separately.

The optional ABL1 example replays recorded decisions. Its repeat run used the same scoring engine with a different seed. Computational results alone cannot establish experimental activity. No new models are trained on the site.

## Research references

The library contains 91 distinct entries. The [NVIDIA BindClaw index](https://yyifan-onyen.github.io/ligopt-studio/#tools/nvidia) has 50 mentions and the [Anthropic Claude index](https://yyifan-onyen.github.io/ligopt-studio/#tools/claude) has 53. [Both papers](https://yyifan-onyen.github.io/ligopt-studio/#tools/both) mention 23 entries. Six resources also have matching LigOpt lookup tools, so each appears once. Variants with separate roles have their own entries. Instrument names and language model profiles are searchable within their parent entries.

The counts include background citations and optional interfaces. **Hide citations and optional tools** hides entries that appear only in those contexts for the selected source. With **Both papers**, each paper must independently meet this condition. The page links refer to the [NVIDIA paper](https://research.nvidia.com/labs/dbr/assets/pages/bindclaw/assets/bindclaw-paper.pdf?v=30d876408f) and [Anthropic report](https://assets.claude.com/31ac578806cffd8b3d92d8affe6edc4c04d502e1.pdf). The local desk distinguishes 17 run tools, two citation lookups and 72 reference entries. The library does not change the tools enabled in an archived report.

## Five workflow stages in the LigOpt example

Each tool appears once under its primary use. A lookup can support decisions across stages. The timeline preserves the original order and numbering of calls, including repeats. The **All tools** view groups the tools enabled in the imported report. Unrecognized tools appear under **Other tools**.

| Stage | Tools | Scope in LigOpt |
| --- | ---: | --- |
| 01 · Predict structure | 6 | Read existing structural, sequence and interaction records. |
| 02 · Select site | 1 | Review constraints for a site supplied with the task. |
| 03 · Generate candidates | 3 | Inspect ligands, edits and history. |
| 04 · Rank candidates | 6 | Review computational scores, pose evidence, failures, threshold checks and submission. |
| 05 · Test binding | 1 | Retrieve prior assay records only. The call count measures lookups. No new binding experiment occurs. |

## Privacy and publication

The browser keeps imported files and notes in memory. Export before switching projects or refreshing. Project files include your notes and any linked report. Review them for sensitive content before sharing. Public lookup sends the entered identifier to UniProt or RCSB PDB. Opening a local file does not send the file to that service.

The checked-in demo includes AI commentary edited for clarity and verified against the recorded scores. Repository maintainers can run **Deploy LigOpt** from the Actions tab on `main` with the AI refresh option enabled. One server-side request sends aggregate numbers to OpenAI and publishes the updated commentary as a Pages artifact. Ordinary pushes deploy the checked-in version. The GitHub Actions secret is available only to the optional demo refresh step. The interactive review service has its own encrypted runtime configuration and limits. No key is included in the Pages build.

To add commentary to a separate report locally, use Node 22 or newer, a securely configured environment variable, and a new output filename. This optional command sends the numeric summary to OpenAI. The output remains local.

```sh
node .github/scripts/interpret.mjs report.json reviewed.json
```

## Development

Serve this directory over HTTP and run the tests with Node 22. No package installation is required.

```sh
python3 -m http.server 8080 --bind 127.0.0.1
node --test tests/*.test.js
```

For the optional browser regression check, run `python3 tests/workspace.py` with Python Playwright and Chromium available while the local server is running on port 8080. It uses a local fixture for the RCSB response.

To exercise a real local job, start the companion server on port 8765. From this frontend directory run `python3 tests/design_browser.py ../data/demo/1iep_receptorH.pdb` with Playwright and Chromium. This checks the ligand-free path, reload during a job, pose download, result import and opening a score report.

## Sources

The structure file is a reduced extract of [RCSB PDB 1IEP](https://doi.org/10.2210/pdb1IEP/pdb), including chain A alpha carbons, secondary structure annotations and the crystallographic STI ligand. It does not show a proposed molecule. The input protein corresponds to [UniProt P00520](https://www.uniprot.org/uniprotkb/P00520). The measured-data counts are derived from [ChEMBL CHEMBL3099](https://www.ebi.ac.uk/chembl/explore/target/CHEMBL3099). The computational example uses the [AutoDock Vina tutorial](https://autodock-vina.readthedocs.io/en/latest/docking_basic.html).

[Lucide icon license](assets/lucide-license.txt) · [Inter font license](assets/inter-license.txt) · [Newsreader font license](assets/newsreader-license.txt) · [Generated illustrations and prompts](ARTWORK.md)
