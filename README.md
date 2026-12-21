# LigOpt Studio

[Open the interactive workspace](https://yyifan-onyen.github.io/ligopt-studio/)

Explore a protein, review a completed LigOpt run and check how its assay data was split. The interface supports English and Simplified Chinese.

## What you can do

- **Workspace** shows the [1IEP](https://www.rcsb.org/structure/1IEP) crystal reference and compares a recorded ABL1 search with a second calculation. Toggle a series to isolate it. Select the verdict to inspect both baselines and seeds.
- **New target** accepts a UniProt accession, a four-character PDB identifier or a local PDB text file. A UniProt lookup shows the species and linked structures. When a chain mapping is available, the viewer restricts its selection to the mapped chains. The viewer displays a Cα cartoon of the longest protein chain in the first model. Complete the self-reported checklist and download the project brief. A structure alone does not start a design job.
- **Tool trace** separates the enabled tool set from recorded calls and lets you filter by workflow stage.
- **Data audit** shows counts and cross-split overlaps for the bound target when the original assay file was checked.
- **Import run** reads a `ligopt-review-1` JSON file produced by the companion LigOpt CLI. [A sample report](assets/example.json) documents the format. The CLI and research archives are maintained separately.

The demonstration replays recorded decisions. Its repeat run used the same scoring engine with a different seed. Computational results alone cannot establish experimental activity. No new models are trained on the site.

## Privacy and publication

The browser keeps imported files and notes in memory. Export before switching projects or refreshing. Public lookup sends the entered identifier to UniProt or RCSB PDB. The local file picker does not send a file to that service.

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

## Sources

The structure file is a reduced extract of [RCSB PDB 1IEP](https://doi.org/10.2210/pdb1IEP/pdb), including chain A alpha carbons, secondary structure annotations and the crystallographic STI ligand. It does not show a proposed molecule. The input protein corresponds to [UniProt P00520](https://www.uniprot.org/uniprotkb/P00520). The measured-data counts are derived from [ChEMBL CHEMBL3099](https://www.ebi.ac.uk/chembl/explore/target/CHEMBL3099). The computational example uses the [AutoDock Vina tutorial](https://autodock-vina.readthedocs.io/en/latest/docking_basic.html).

[Lucide icon license](assets/lucide-license.txt) · [Inter font license](assets/inter-license.txt)
