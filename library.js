// Bibliographic entries are deliberately separate from the report tool registry.
// Page numbers refer to the PDF files, including their title pages.
import { catalog } from "./tools.js"

export const papers = {
  nvidia: {
    name: "NVIDIA BindClaw",
    short: "NVIDIA",
    url: "https://research.nvidia.com/labs/dbr/assets/pages/bindclaw/assets/bindclaw-paper.pdf?v=30d876408f",
  },
  claude: {
    name: "Anthropic Claude",
    short: "Claude",
    url: "https://assets.claude.com/31ac578806cffd8b3d92d8affe6edc4c04d502e1.pdf",
  },
}

export const contexts = {
  methods: ["Study methods", "研究方法"],
  resource: ["Reference data", "参考数据"],
  module: ["Workflow component", "工作流组件"],
  benchmark: ["Benchmark", "基准比较"],
  optional: ["Available interface", "可选接口"],
  background: ["Related work", "相关工作"],
  citation: ["Bibliography", "参考文献"],
  metric: ["Reported metric", "文中指标"],
  lab: ["Experimental method", "实验方法"],
}
const nv = (page, context = "methods") => ({ source: "nvidia", page, context })
const an = (page, context = "methods") => ({ source: "claude", page, context })

// Reuse the six LigOpt lookups for their underlying resources. A paper reference
// names the resource, never the local function that reads an archived record.
const resources = {
  read_pdb_entry: ["RCSB PDB", [nv(2, "resource"), an(29, "resource")], "Protein Data Bank"],
  read_alphafold_db: ["AlphaFold DB", [nv(2, "resource"), an(29, "resource")], "AFDB"],
  read_uniprot_record: ["UniProt", [nv(2, "resource"), an(20, "resource")], "UniProtKB"],
  read_uniref90_cluster: ["UniRef90", [an(21, "resource")], "UniRef"],
  read_mmseqs_alignments: ["MMseqs2", [an(21)], "MMseqs"],
  read_string_partners: ["STRING", [nv(25, "resource")], "STRING DB"],
}

const local = catalog.map((tool) => {
  const [name, refs = [], alias] = resources[tool.key] ?? []
  return {
    ...tool,
    local: true,
    en: name ?? tool.en,
    zh: name ?? tool.zh,
    refs,
    aliases: [tool.en, tool.zh, alias].filter(Boolean),
  }
})

function entry(stage, image, name, refs, description, explanation, ...aliases) {
  return { key: name, en: name, zh: name, stage, image, refs, description, explanation, aliases }
}

export const profiles = [
  "Claude Opus 4.7", "Claude Opus 4.8", "GPT 5.6 Sol", "GPT 5.6 Terra", "GPT 5.6 Luna",
  "Kimi K3", "Nemotron 3 Super v3", "DeepSeek V4 Pro", "Gemini 3.8 Flash", "Qwen3 Next 80B A3B",
]

const references = [
  // Structure models and records
  entry(0, 1, "AlphaFold2", [nv(20)],
    "Structure prediction model listed separately from the AlphaFold database.",
    "结构预测模型，与收录预测结果的 AlphaFold 数据库分列。", "AF2", "AlphaFold 2"),
  entry(0, 14, "AlphaFold-Multimer", [nv(20), an(17, "citation")],
    "The multimer model appears in NVIDIA’s model inventory and a reference cited by Anthropic.",
    "多链复合物预测模型。NVIDIA 将其列入模型清单，Anthropic 在参考文献中提及。", "AlphaFold2-Multimer", "AF2 Multimer", "AF-Multimer"),
  entry(0, 1, "Boltz-2", [nv(20)],
    "Biomolecular structure predictor in the BindClaw model inventory.",
    "BindClaw 模型清单中的生物分子结构预测器。"),
  entry(0, 1, "ESMFold2", [an(5)],
    "One of three structure predictors named in the Claude study.",
    "Claude 论文列出的三种结构预测器之一。"),
  entry(0, 1, "ESMFold2-Fast", [an(5)],
    "The Claude study reports the Fast variant separately from ESMFold2.",
    "Claude 论文单独列出的 ESMFold2 快速版。"),
  entry(0, 13, "OpenFold3", [nv(20)],
    "Structure prediction model in the BindClaw inventory, which also documents the preview release.",
    "BindClaw 收录的结构预测模型，清单还注明了预览版本。", "OF3", "OpenFold3-preview"),
  entry(0, 14, "Protenix v2", [nv(20), an(5)],
    "Both papers describe this structure predictor. NVIDIA spells its name Protenix-v2.",
    "两篇论文均提到的结构预测模型。NVIDIA 原文写作 Protenix-v2。", "Protenix-v2"),
  entry(0, 1, "RoseTTAFold3", [nv(20, "optional")],
    "NVIDIA lists this prediction interface as available without confirming use in a particular run.",
    "NVIDIA 将其列为可选结构预测接口，未据此确认某次研究实际调用过该模型。", "RF3", "RosettaFold-3", "Foundry"),
  entry(0, 1, "AlphaFold 3", [nv(2, "background")],
    "Structure predictor discussed in NVIDIA’s introduction to earlier work.",
    "NVIDIA 在引言中介绍前人研究时提到的结构预测模型。", "AF3"),
  entry(0, 13, "AtomWorks", [nv(14, "citation")],
    "Biomolecular modeling software named in the reference for RF3.",
    "RF3 参考文献中提到的生物分子建模软件。"),
  entry(0, 4, "BLOSUM62", [an(20, "resource")],
    "A substitution matrix cited in the supplementary sequence analysis.",
    "补充材料中序列比对引用的氨基酸替换矩阵。"),
  entry(0, 1, "PyRosetta", [an(17, "citation")],
    "Modeling software mentioned in the cited description of FreeBindCraft.",
    "FreeBindCraft 的参考文献说明中提及的分子建模软件。"),

  // Literature, evidence and research systems
  entry(1, 15, "Paper2Agent", [nv(19)],
    "Document conversion and evidence extraction software in the BindClaw inventory.",
    "BindClaw 工具表中的论文格式转换与证据提取软件。"),
  entry(1, 15, "PaperClip", [nv(19)],
    "Literature search and full-text retrieval software. The inventory also uses the spelling Paperclip.",
    "用于文献检索和全文获取的软件。原文工具表也写作 Paperclip。", "gxl-paperclip"),
  entry(1, 3, "PubMed", [nv(25, "resource")],
    "Biomedical literature index named in NVIDIA’s evidence sources.",
    "NVIDIA 在证据来源中列出的生物医学文献索引。"),
  entry(1, 15, "Semantic Scholar", [nv(25, "resource")],
    "Research literature search service cited alongside PubMed.",
    "与 PubMed 一同列为文献来源的学术搜索服务。"),
  entry(1, 7, "Hotspot consensus", [nv(4, "module")],
    "BindClaw’s name for the component that compares proposed sites. Figure 7 compares language model profiles.",
    "BindClaw 用于比较位点提议的内部模块。图 7 比较了不同语言模型配置。", "热点共识", ...profiles),
  entry(1, 7, "Structural Analyst AI", [nv(3, "module")],
    "Figure 1 names a structural analysis role. The appendix refers to the Analyst.",
    "图 1 所列的结构分析角色，附录称其为 Analyst。", "Analyst"),
  entry(1, 7, "HotspotSearcher", [nv(26, "module")],
    "A named search role in NVIDIA’s comparison of site annotations.",
    "NVIDIA 比较位点标注时列出的检索角色。"),
  entry(1, 15, "PaperclipSearcher", [nv(26, "module")],
    "Literature search role in BindClaw, distinct from the PaperClip software.",
    "BindClaw 中的文献检索角色，使用的检索软件另列为 PaperClip。", "Literature LLM"),
  entry(1, 8, "BindClaw", [nv(3, "module")],
    "NVIDIA’s research system. Figure 1 labels Intake, Target ID, Strategist, Design loop, Binding and Mechanism of action.",
    "NVIDIA 的研究系统。图 1 标注了 Intake、Target ID、Strategist、Design loop、Binding 和 Mechanism of action 等角色。",
    "Intake", "Target ID", "Strategist", "Design loop", "Binding agent", "Mechanism of action"),
  entry(1, 8, "Claude Science", [an(4, "module")],
    "Anthropic’s research environment for the internal model described in the report.",
    "Anthropic 论文中内部研究模型使用的工作环境。"),
  entry(1, 12, "Autoresearch", [nv(4, "module")],
    "The name NVIDIA gives to its iterative research component.",
    "NVIDIA 为其迭代研究模块使用的名称。"),
  entry(1, 8, "Virtual Lab", [nv(2, "background"), an(3, "background")],
    "An earlier multi-agent research system discussed by both papers.",
    "两篇论文均讨论过的早期多智能体研究系统。"),
  entry(1, 8, "T-REX", [nv(2, "background")],
    "An earlier agent system cited in NVIDIA’s introduction.",
    "NVIDIA 在引言中引用的智能体系统。"),
  entry(1, 8, "AutoBinder", [nv(2, "background")],
    "Research agent cited in NVIDIA’s overview of related systems.",
    "NVIDIA 综述相关系统时引用的研究智能体。", "AutoBinder Agent"),
  entry(1, 8, "Agent Rosetta", [nv(2, "background")],
    "An agent system mentioned in NVIDIA’s review of earlier studies.",
    "NVIDIA 回顾前人工作时提到的智能体系统。"),
  entry(1, 8, "muni.bio", [nv(2, "background"), an(17, "citation")],
    "Earlier agent research cited in both reports. NVIDIA also references the muni CLI.",
    "两篇论文引用的智能体研究，NVIDIA 还引用了 muni CLI。", "muni CLI"),
  entry(1, 8, "Latent-Y", [an(17, "citation")],
    "Autonomous research agent named in Anthropic’s bibliography.",
    "Anthropic 参考文献中列出的自主研究智能体。"),
  entry(1, 8, "ProteinMCP", [an(17, "citation")],
    "An agent framework in Anthropic’s references.",
    "Anthropic 参考文献中提到的智能体框架。"),

  // Candidate models and related methods
  entry(2, 9, "RFD4-Proteina", [nv(19)],
    "Generator listed in NVIDIA’s Table 1. The diagram in Figure 1 uses the label RFD4-Complexa.",
    "NVIDIA 表 1 所列生成模型。图 1 中相应位置的标注为 RFD4-Complexa。", "RFD4-Complexa"),
  entry(2, 14, "Proteina-Complexa", [nv(19), an(5)],
    "A generative model in both methods sections. NVIDIA’s inventory cites BioNeMo.",
    "两篇论文的方法部分均列出的生成模型。NVIDIA 工具表还注明了 BioNeMo 来源。"),
  entry(2, 7, "Protein Hunter", [nv(19), an(5)],
    "A design system named in both the NVIDIA inventory and Claude’s set of generators.",
    "NVIDIA 工具表和 Claude 的生成工具列表均收录了这套设计系统。"),
  entry(2, 9, "PXDesign", [nv(20, "benchmark"), an(5)],
    "A comparison model in NVIDIA’s benchmark and a generator in the Claude study.",
    "NVIDIA 基准比较中的对照模型，也是 Claude 研究列出的生成模型。"),
  entry(2, 1, "RFdiffusion", [nv(17, "citation"), an(5)],
    "Protein structure generation model. Anthropic lists it separately from RFdiffusion3.",
    "蛋白质结构生成模型。Anthropic 将其与 RFdiffusion3 分列。", "RFDiffusion 1"),
  entry(2, 1, "RFdiffusion3", [an(5)],
    "A distinct generation model in the Claude methods list.",
    "Claude 方法清单中单独列出的第三代生成模型。", "RFD3"),
  entry(2, 9, "FreeBindCraft", [an(5)],
    "A BindCraft variant identified by name in the Claude study.",
    "Claude 研究使用的 BindCraft 衍生工具。"),
  entry(2, 0, "BoltzGen", [nv(1, "background"), an(5)],
    "A generator in Claude’s study and a related method in NVIDIA’s introduction.",
    "Claude 研究中的生成模型，NVIDIA 在引言中将其列为相关方法。"),
  entry(2, 1, "Genie 3", [an(5)],
    "The protein design model cited as reference 53 in the Claude report.",
    "Claude 报告参考文献 53 所指的蛋白质设计模型。"),
  entry(2, 13, "Mosaic", [an(5)],
    "Design software in the Claude methods list, attributed to Escalante Bio.",
    "Claude 方法清单中的设计软件，论文引用了 Escalante Bio 的项目。"),
  entry(2, 13, "ESMFold2 Inversion", [an(5)],
    "The report gives this design method a separate name from the ESMFold2 predictor.",
    "Claude 报告将这一设计方法和 ESMFold2 预测器分开列出。"),
  entry(2, 9, "FoldCraft", [an(5)],
    "One of the design methods listed by Anthropic, cited as reference 56.",
    "Anthropic 方法清单中的设计工具，对应参考文献 56。"),
  entry(2, 0, "BoltzDesign1", [nv(1, "background"), an(5)],
    "A Claude design method also cited in NVIDIA’s overview of previous work.",
    "Claude 的设计方法之一，NVIDIA 回顾相关工作时也有提及。"),
  entry(2, 4, "SolubleMPNN", [an(5)],
    "Sequence design model named in the Claude methods section.",
    "Claude 论文方法部分列出的序列设计模型。"),
  entry(2, 4, "Multistate SolubleMPNN", [an(20)],
    "The supplement distinguishes the multistate variant from standard SolubleMPNN.",
    "补充材料中与标准 SolubleMPNN 分列的多状态版本。", "多状态 SolubleMPNN"),
  entry(2, 4, "SolubleCaliby", [an(5)],
    "A Caliby variant named in the report’s sequence design methods.",
    "Claude 论文在序列设计部分列出的 Caliby 变体。"),
  entry(2, 4, "Caliby", [an(5, "background")],
    "The related sequence model cited as the basis for SolubleCaliby.",
    "论文介绍 SolubleCaliby 时提到的基础序列模型。"),
  entry(2, 4, "ProteinMPNN", [nv(14, "citation"), an(17, "citation")],
    "A protein sequence design model in both bibliographies.",
    "两篇论文参考文献中均出现的蛋白质序列设计模型。"),
  entry(2, 9, "BindCraft", [nv(1, "background"), an(17, "citation")],
    "An earlier design method referenced by both papers. Claude names FreeBindCraft in its methods.",
    "两篇论文都引用了这一早期设计方法。Claude 的方法清单中列出的是 FreeBindCraft。"),
  entry(2, 9, "BindCraft2", [an(14, "background")],
    "A related design suite discussed by Anthropic.",
    "Anthropic 在讨论部分提到的设计软件套件。"),
  entry(2, 14, "Odin-Multi", [an(14, "background")],
    "A related model discussed alongside BindCraft2.",
    "Claude 论文讨论部分与 BindCraft2 一同提及的相关模型。"),
  entry(2, 9, "Rosetta", [nv(7, "background")],
    "Molecular modeling suite mentioned in a prior study reviewed by NVIDIA.",
    "NVIDIA 回顾既往研究时提到的分子建模软件套件。"),
  entry(2, 13, "esm", [nv(20), an(18, "citation")],
    "The ESM software package appears in the NVIDIA inventory and the Claude references.",
    "NVIDIA 工具清单和 Claude 参考文献均提到的 ESM 软件包。", "esm inference package"),

  // Evaluation and analysis
  entry(3, 6, "Assay Builder", [nv(4, "module")],
    "BindClaw’s internal component for defining computational assessments. Its output is the BindClaw executable assay.",
    "BindClaw 定义计算评估的内部模块，输出为可执行的计算测定（BindClaw executable assay）。", "BindClaw executable assay", "计算测定"),
  entry(3, 5, "AlloGen", [nv(20)],
    "Scoring model for state selectivity in the NVIDIA inventory.",
    "NVIDIA 工具清单中的状态选择性评分模型。"),
  entry(3, 5, "ESM3ΔG", [nv(20)],
    "Stability annotation model in Table 1, abbreviated to ESM3 in Figure 1.",
    "表 1 中的稳定性注释模型，在图 1 中简称 ESM3。", "ESM3dG", "ESM3 delta G"),
  entry(3, 0, "TMol", [nv(3, "optional")],
    "Figure 1 labels TMol as an energy proxy. The diagram alone does not establish use in a run.",
    "图 1 将 TMol 列为能量估算工具。仅凭架构图无法确认具体使用记录。"),
  entry(3, 5, "ipSAE", [nv(21, "metric"), an(5, "metric")],
    "An interface confidence metric discussed by both studies. It is a computational score.",
    "两篇论文均提及的界面置信度指标，属于计算评分。"),
  entry(3, 13, "DockQ / scDockQ", [an(5, "metric")],
    "DockQ measures structural agreement. The report calls the self-consistency comparison scDockQ.",
    "DockQ 衡量结构的一致性。论文将自洽性比较记作 scDockQ。", "DockQ v2"),
  entry(3, 14, "US-align", [an(21)],
    "Structural alignment tool in Table S1. The authors report partial coverage for this check.",
    "表 S1 中的结构比对工具。论文说明这项检查只覆盖了部分设计。", "TM-score"),
  entry(3, 14, "TM-align", [an(25)],
    "Structural comparison software cited in Anthropic’s supplementary analysis.",
    "Anthropic 补充分析中提到的结构比对软件。", "TM-score"),
  entry(3, 4, "Biopython", [an(41)],
    "Bioinformatics library credited in the notes to Table S17 for sequence property analysis.",
    "表 S17 的序列性质分析中注明使用的生物信息学程序库。"),
  entry(3, 4, "EMBOSS", [an(62, "resource")],
    "Source of the reference values cited in the supplementary analysis of protein charge.",
    "补充材料中分析蛋白质电荷时引用的参考数值来源。"),
  entry(3, 5, "pLDDT", [nv(5, "metric"), an(21, "metric")],
    "A model confidence metric for local structure, reported by both studies.",
    "两篇论文均报告的局部结构预测置信度指标。"),
  entry(3, 13, "PAE", [nv(20, "metric")],
    "Predicted aligned error, a measure of uncertainty in relative positions.",
    "预测对齐误差，描述相对位置的不确定性。", "minIPAE", "interface PAE"),
  entry(3, 5, "ipTM", [nv(20, "metric"), an(18, "citation")],
    "Interface confidence score in NVIDIA’s report, also named in Anthropic’s bibliography.",
    "NVIDIA 论文中的界面置信度指标，Anthropic 的参考文献中也有提及。", "pTM"),
  entry(3, 13, "RMSD / scRMSD", [nv(29, "metric"), an(66, "metric")],
    "Geometric deviation between structures. Both reports discuss a self-consistency measure.",
    "衡量结构间几何偏差的指标，两篇论文均提到自洽性比较。", "root mean square deviation", "均方根偏差"),

  // Experimental techniques and instruments
  entry(4, 2, "SPR", [nv(35, "lab"), an(22, "lab")],
    "Surface plasmon resonance. The Claude report names the Carterra LSA-XT instrument.",
    "表面等离子体共振。Claude 论文注明仪器为 Carterra LSA-XT。", "HT-SPR", "Carterra LSA-XT"),
  entry(4, 10, "BLI", [nv(29, "lab"), an(22, "lab")],
    "Biolayer interferometry. NVIDIA mentions Gator Bio. Anthropic lists Gator Bio Pivot and Octet HTX.",
    "生物层干涉技术。NVIDIA 提到 Gator Bio，Anthropic 列出了 Gator Bio Pivot 和 Octet HTX。", "reverse BLI", "Gator Bio Pivot", "Octet HTX"),
  entry(4, 2, "BVP ELISA", [an(22, "lab")],
    "An immunoassay reported in Anthropic’s analysis of polyreactivity.",
    "Anthropic 在多反应性分析中报告的酶联免疫吸附测定。"),
  entry(4, 10, "Split-GFP", [nv(29, "lab"), an(22, "lab")],
    "A fluorescence-based quantification method in both experimental supplements.",
    "两篇论文实验附录中均提到的分体绿色荧光蛋白定量方法。", "GFP11"),
  entry(4, 2, "SEC", [an(22, "lab")],
    "Size-exclusion chromatography, reported as a sample quality measurement.",
    "体积排阻色谱，论文将其列为样品质量测定方法。"),
  entry(4, 10, "CE-SDS", [an(22, "lab")],
    "Capillary electrophoresis method named in the supplementary sample quality table.",
    "补充材料样品质量表中列出的毛细管电泳方法。"),
  entry(4, 10, "SDS-PAGE", [an(28, "resource")],
    "Electrophoresis method mentioned in descriptions of supplier purity data.",
    "论文引用供应商纯度数据时提到的凝胶电泳方法。"),
]

export const library = [...local, ...references]
export const sources = ["all", "ligopt", "nvidia", "claude", "both"]

export function fromSource(item, source) {
  if (source === "all") return true
  if (source === "ligopt") return item.local === true
  if (source === "both") return item.refs.length === 2
  return item.refs.some((ref) => ref.source === source)
}

const normalize = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s._/‐‑–-]+/gu, "")

// For a single paper, only consider how that paper refers to the item.
export function inStudy(item, source) {
  if (item.local && (source === "all" || source === "ligopt")) return true
  const direct = (ref) => !["citation", "background", "optional"].includes(ref.context)
  return source === "both"
    ? item.refs.length === 2 && item.refs.every(direct)
    : item.refs.some((ref) => (source === "all" || source === ref.source) && direct(ref))
}

export function findEntries(query, stage, source, studyOnly = false) {
  const term = normalize(query)
  const items = library.filter((item) =>
    fromSource(item, source) &&
    (stage === "all" || String(item.stage) === stage) &&
    (!studyOnly || inStudy(item, source)),
  )
  if (!term) return items
  // Prefer names and aliases so mentions in a different tool's description
  // don't crowd out the matching model. Fall back to text for topical queries.
  const includes = (value) => normalize(value).includes(term)
  const named = items.filter((item) => [item.key, item.en, item.zh, ...item.aliases].some(includes))
  return named.length ? named : items.filter((item) => includes(item.description) || includes(item.explanation))
}
