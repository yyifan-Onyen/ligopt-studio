// The five stages describe the project workflow. Each tool has one display group,
// even when its records support decisions at multiple stages.
// Images refer to cells in the 6 by 3 sprite. The last cell is for unknown tools.
export const stages = [
  {
    en: "Predict structure",
    zh: "结构预测",
    note: "Existing target records",
    noteZh: "已有靶点资料",
    image: 1,
    tools: [
      [
        "read_pdb_entry",
        1,
        "PDB structure",
        "PDB 结构",
        "Read the deposited structure record and its experimental metadata.",
        "查看已收录的结构及相关实验信息。",
      ],
      [
        "read_alphafold_db",
        15,
        "AlphaFold DB",
        "AlphaFold 数据库",
        "Check the predicted structure reference and confidence metadata.",
        "查看预测结构的来源与置信度信息。",
      ],
      [
        "read_uniprot_record",
        4,
        "UniProt record",
        "UniProt 条目",
        "Check the protein name, organism and accession recorded for a target.",
        "核对靶点的蛋白名称、物种和编号。",
      ],
      [
        "read_uniref90_cluster",
        3,
        "UniRef90 cluster",
        "UniRef90 聚类",
        "Read the archived protein cluster membership.",
        "查看归档的蛋白聚类成员信息。",
      ],
      [
        "read_mmseqs_alignments",
        14,
        "MMseqs2 alignments",
        "MMseqs2 比对",
        "Review the sequence alignment records available in a saved snapshot.",
        "查看已有快照中的序列比对记录。",
      ],
      [
        "read_string_partners",
        8,
        "STRING associations",
        "STRING 关联",
        "Review recorded protein associations and confidence values.",
        "查看已有的蛋白关联及置信度记录。",
      ],
    ],
  },
  {
    en: "Select site",
    zh: "位点选择",
    note: "Predefined site",
    noteZh: "任务已指定结合位点",
    image: 6,
    tools: [
      [
        "get_task_state",
        6,
        "Task status",
        "任务状态",
        "Review the constraints and budget for a task with a predefined binding site.",
        "查看已指定位点的任务约束和剩余预算。",
      ],
    ],
  },
  {
    en: "Generate candidates",
    zh: "候选生成",
    note: "Ligand edits and history",
    noteZh: "配体编辑与历史记录",
    image: 9,
    tools: [
      [
        "inspect_ligand",
        0,
        "Ligand inspection",
        "配体检查",
        "Inspect the recorded identity and properties of a candidate molecule.",
        "查看候选分子的身份和性质记录。",
      ],
      [
        "edit_ligand",
        9,
        "Ligand edits",
        "配体编辑",
        "Identify when a batch of proposed edits entered the run.",
        "查看每批编辑提案进入工作流的时间点。",
      ],
      [
        "get_history",
        12,
        "Run history",
        "运行历史",
        "Read earlier events for this run.",
        "查看本次运行中较早的事件。",
      ],
    ],
  },
  {
    en: "Rank candidates",
    zh: "候选排序",
    note: "Scoring and submission",
    noteZh: "计算评分与提交",
    image: 5,
    tools: [
      [
        "evaluate_candidate",
        5,
        "Candidate scoring",
        "候选评分",
        "Review which candidates received a computational evaluation.",
        "查看哪些候选接受了计算评估。",
      ],
      [
        "inspect_contact_evidence",
        7,
        "Contact inspection",
        "接触检查",
        "Review the geometric contact evidence recorded for a pose.",
        "查看构象的几何接触记录。",
      ],
      [
        "inspect_pose_agreement",
        13,
        "Pose comparison",
        "构象比较",
        "Check the recorded agreement between poses of the same molecule.",
        "查看同一分子的不同构象之间的一致性。",
      ],
      [
        "review_failures",
        16,
        "Failure review",
        "失败复盘",
        "Review errors and unsuccessful attempts recorded during the run.",
        "查看运行中的错误和未成功的尝试。",
      ],
      [
        "check_candidate_assay",
        10,
        "Threshold check",
        "阈值检查",
        "Check whether a computational score met the recorded criterion. This check uses no experimental measurements.",
        "核对计算评分是否达到预设标准。此检查不读取实验测量值。",
      ],
      [
        "submit_candidate",
        11,
        "Submission",
        "提交记录",
        "Locate the final selection in the recorded workflow.",
        "查看工作流最终选择的提交记录。",
      ],
    ],
  },
  {
    en: "Test binding",
    zh: "结合实验",
    note: "Prior assays only",
    noteZh: "仅查询历史测定",
    image: 2,
    tools: [
      [
        "search_assay_evidence",
        2,
        "Assay evidence",
        "测定证据",
        "Look up prior measurements in the training records. This lookup does not test the submitted candidate.",
        "查询训练集中的历史测定记录。查询不会对提交的候选进行结合实验。",
      ],
    ],
  },
]

export const catalog = stages.flatMap(({ tools }, stage) =>
  tools.map(([key, image, en, zh, description, explanation]) => ({
    key,
    image,
    stage,
    en,
    zh,
    description,
    explanation,
  })),
)

export function toolInfo(key) {
  return (
    catalog.find((item) => item.key === key) ?? {
      key,
      image: 17,
      stage: -1,
      en: key,
      zh: key,
      description: "Additional tool in the imported report.",
      explanation: "导入报告中的其他工具。",
    }
  )
}

export function matchesTool(key, query, stage) {
  const item = toolInfo(key)
  return (
    (stage === "all" || String(item.stage) === stage) &&
    [item.en, item.zh, key].some((name) => name.toLowerCase().includes(query.trim().toLowerCase()))
  )
}

// Keep a stable reading order even when a report lists enabled tools in a different order.
// Unknown tools are visible separately without assigning them a workflow stage.
export function groupTools(keys) {
  const remaining = new Set(keys)
  const groups = stages.map((_, stage) => ({ stage, keys: [] }))
  for (const item of catalog) {
    if (remaining.delete(item.key)) groups[item.stage].keys.push(item.key)
  }
  if (remaining.size) groups.push({ stage: -1, keys: [...remaining] })
  return groups.filter((group) => group.keys.length)
}
