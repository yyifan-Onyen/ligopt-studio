# LigOpt Studio

[Open the interactive workspace](https://yyifan-onyen.github.io/ligopt-studio/)

Start with a scientist's question or a protein record. LigOpt Studio keeps the question, evidence and review together in an editable local project. The interface supports English and Simplified Chinese.

## Review a project

1. Choose **Start with a question**, or load a reference. Enter the question and the evidence required for a decision. Add constraints, references and expert comments.
2. Choose a review goal. **Scope a new project** identifies missing information. **Check a completed run** compares archived search and repeat outcomes. **Assess data for fine-tuning** checks split coverage, overlap and self-reported permissions, examples and expert review. **Check experimental evidence** flags the need for external measurements.
3. **Link report** accepts one or more completed report files. At least one PDB or UniProt identifier must be shared. All shared identifiers must agree. Choose the run if several match. Check construct, chain and scientific relevance separately.
4. **Review project** displays findings by stage. Print or save a PDF, then use **Save project** to keep an editable JSON copy. **Open file** accepts a project, an earlier intake brief or a standalone run report. Local structures are reopened separately and checked against the saved file fingerprint.

Project review uses explicit rules. It does not interpret free text, run a new design job, validate experimental activity or train a model. Digests help compare source files. Imported reports and attestations still require independent verification.

With the companion LigOpt CLI, **Save brief** provides input for a local archive review. Supply an explicit completed run, or use `--library` to find one unambiguous target match among its immediate subdirectories. Omit `--assays` when the original split file is unavailable.

```sh
ligopt review-project ligopt-brief.json --run RUN_DIR --assays split.csv --output project.json
```

## What you can do

- **Workspace** starts with an empty target field. Enter a UniProt accession or a four-character PDB identifier, or drop one local `.pdb` or `.ent` file up to 10 MB. UniProt lookups show the species and linked structures. The viewer displays a Cα cartoon of the longest protein chain in the first model, restricted to mapped chains when available. Complete the self-reported checklist and download the project brief. A structure alone does not start a design job.
- **Try an example** opens the archived ABL1 run and its [1IEP](https://www.rcsb.org/structure/1IEP) crystal reference. Toggle a series to isolate it. Select the verdict to inspect both baselines and seeds. Typing `1IEP` yourself opens a fresh project without loading the example scores.
- **[Tool library](https://yyifan-onyen.github.io/ligopt-studio/#tools)** combines LigOpt’s 17 report tools with a bilingual index of research software, models, data resources, metrics and experimental methods. Select a source or a stage, search names and aliases, then open an entry to check the original paper and page. The illustrated shortcuts on the home page represent the 17 LigOpt tools.
- **Data audit** shows counts and cross-split overlaps for the bound target when the original assay file was checked.
- **Open file** reads `ligopt-intake-1`, `ligopt-project-1` and `ligopt-review-1` JSON files. [A sample report](assets/example.json) documents the last format. The CLI and research archives are maintained separately.

The demonstration replays recorded decisions. Its repeat run used the same scoring engine with a different seed. Computational results alone cannot establish experimental activity. No new models are trained on the site.

## Research references

The library contains 91 distinct entries. The [NVIDIA BindClaw index](https://yyifan-onyen.github.io/ligopt-studio/#tools/nvidia) has 50 mentions and the [Anthropic Claude index](https://yyifan-onyen.github.io/ligopt-studio/#tools/claude) has 53. [Both papers](https://yyifan-onyen.github.io/ligopt-studio/#tools/both) mention 23 entries. Six resources also have matching LigOpt lookup tools, so each appears once. Variants with separate roles have their own entries. Instrument names and language model profiles are searchable within their parent entries.

The counts include background citations and optional interfaces. **Hide citations and optional tools** hides entries that appear only in those contexts for the selected source. With **Both papers**, each paper must independently meet this condition. The page links refer to the [NVIDIA paper](https://research.nvidia.com/labs/dbr/assets/pages/bindclaw/assets/bindclaw-paper.pdf?v=30d876408f) and [Anthropic report](https://assets.claude.com/31ac578806cffd8b3d92d8affe6edc4c04d502e1.pdf). The library is a reference index. It does not install or run paper methods, change the enabled tools in a report or add calls to a trace.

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

The checked-in demo includes AI commentary edited for clarity and verified against the recorded scores. Repository maintainers can run **Deploy LigOpt** from the Actions tab on `main` with the AI refresh option enabled. One server-side request sends aggregate numbers to OpenAI and publishes the updated commentary as a Pages artifact. Ordinary pushes deploy the checked-in version. The repository secret `OPENAI_API_KEY` is available only to the generation step. Visitors cannot trigger a paid call through the site.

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

## Sources

The structure file is a reduced extract of [RCSB PDB 1IEP](https://doi.org/10.2210/pdb1IEP/pdb), including chain A alpha carbons, secondary structure annotations and the crystallographic STI ligand. It does not show a proposed molecule. The input protein corresponds to [UniProt P00520](https://www.uniprot.org/uniprotkb/P00520). The measured-data counts are derived from [ChEMBL CHEMBL3099](https://www.ebi.ac.uk/chembl/explore/target/CHEMBL3099). The computational example uses the [AutoDock Vina tutorial](https://autodock-vina.readthedocs.io/en/latest/docking_basic.html).

[Lucide icon license](assets/lucide-license.txt) · [Inter font license](assets/inter-license.txt) · [Newsreader font license](assets/newsreader-license.txt) · [Generated illustrations and prompts](ARTWORK.md)
