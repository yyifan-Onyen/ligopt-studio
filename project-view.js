import { objectives } from "./project.js"
import { stages, toolInfo } from "./tools.js"
import { difference } from "./report.js"

export function projectView({ t, esc, icon, button, picture, checks, rows }) {
  const goalNames = () => ({
    scope: t("Scope a new project", "评估新项目"),
    review: t("Check a completed run", "复查已有结果"),
    training: t("Assess data for fine-tuning", "评估微调数据"),
    experiment: t("Check experimental evidence", "核实实验依据"),
  })
  const label = (key) => goalNames()[key]
  const goalSelect = (id, selected) => `<label class="form-label">${t("Review goal", "审查目标")}
  <span class="select"><select id="${id}">${objectives.map((key) => `<option value="${key}" ${key === selected ? "selected" : ""}>${label(key)}</option>`).join("")}</select>${icon("chevron-down", 16)}</span></label>`
  function setup() {
    return `<form id="project-form" class="brief-form">
  <label class="form-label">${t("Project name", "项目名称")}<input id="project-name" required maxlength="120" placeholder="${t("Name this study", "为项目命名")}"></label>
  ${goalSelect("start-goal", "scope")}
  <label class="form-label">${t("PDB or UniProt ID · optional", "PDB 或 UniProt 编号 · 可选")}<input id="start-id" autocomplete="off" maxlength="10" spellcheck="false" placeholder="${t("For lookup and report matching", "用于查询和关联报告")}"></label>
  <label class="form-label">${t("Research question", "研究问题")}<textarea id="start-question" required maxlength="3000" placeholder="${t("What decision should this review inform?", "这次审查要帮助团队做出什么决定？")}"></textarea></label>
  <span id="setup-error" role="alert" class="warn"></span>
  <button type="submit" class="primary">${t("Create project", "创建项目")}${icon("chevron-right", 16)}</button></form>`
  }
  function reference(target) {
    return `<section class="card pad project-reference">${picture(1)}
   <h2>${t("Project reference", "项目参照")}</h2>
   <p>${target.structure_sha256 ? t("Reopen the original local file. Its fingerprint must match the saved project.", "请打开与保存项目指纹一致的原始本地文件。") : target.pdb ? t("Open the public reference on demand. Saved projects contain no coordinates.", "可按需查看公开参照结构，项目文件不保存坐标。") : target.uniprot ? t("Load the public record to view linked structures.", "载入公开蛋白记录可查看关联结构。") : t("Add a public identifier to match archived results, or keep a question-only brief.", "添加公开编号可关联归档结果，也可只记录研究问题。")}</p>
   ${target.structure_sha256 ? `<label class="file">${icon("upload")}${t("Reopen local structure", "重新打开本地结构")}<input type="file" id="restore-file" accept=".pdb,.ent"></label>` : target.pdb || target.uniprot ? button("restore", "globe", target.pdb ? t("Open from RCSB", "从 RCSB 载入") : t("Look up UniProt", "查询 UniProt")) : ""}
   ${!target.pdb && !target.uniprot ? button("identify", "fingerprint", t("Add identifier", "添加编号")) : ""}
   <div id="problem" class="warn" role="status"></div></section>`
  }
  const field = (id, name, placeholder, limit, v) =>
    `<label class="form-label">${name}<textarea id="${id}" maxlength="${limit}" placeholder="${placeholder}">${esc(v)}</textarea></label>`
  function intake(target, report, viewer, hasModel) {
    return `<div class="split intake-grid">${viewer}
   <section class="card pad project-form">
     <h2>${icon("clipboard-check", 20)}${t("Research brief", "研究需求")}</h2>
     ${goalSelect("objective", target.objective || "scope")}
     ${field("notes", t("Research question", "研究问题"), t("Which question should the team answer?", "团队需要回答什么问题？"), 3000, target.notes)}
     ${field("criteria", t("Decision criteria", "判断标准"), t("What evidence would support the decision?", "需要哪些证据才能做出判断？"), 1000, target.criteria)}
     <div class="project-controls">
      ${report ? `<span class="badge">${icon("circle-check", 15)}${t("Run linked", "已关联报告")}</span>` : button("import", "upload", t("Link report", "关联报告"), "bare accent")}
     </div>
   </section></div>
   ${report ? `<div class="project-controls project-id"><span class="sub">${t("Linked report", "已关联报告")} · ${esc([report.pdb, report.uniprot].filter(Boolean).join(" · "))}</span>${button("detach", "x", t("Unlink report", "取消关联"), "bare accent")}</div>` : target.structure_sha256 && !target.uniprot && !target.pdb && hasModel ? button("identify", "fingerprint", t("Add identifier", "添加靶点编号"), "project-id") : ""}
   <div class="support case-details">
   <section class="card pad intake"><h2>${icon("list-ordered", 20)}${t("Expert checklist", "专家确认")}<span id="count"></span></h2>
     <p class="sub">${t("For project scoping. Confirm these items with the scientist.", "用于新项目评估。请与领域专家核对以下各项。")}</p>
     ${checks()
       .map(
         (v, i) =>
           `<label class="check"><input type="checkbox" data-check="${i}" ${target.checks[i] ? "checked" : ""}>${v}</label>`,
       )
       .join("")}
     <div class="status" id="status" role="status"></div>
   </section>
   <section class="card pad project-form"><h2>${icon("library-big", 20)}${t("Evidence & decisions", "证据与决策")}</h2>
     ${field("constraints", t("Constraints", "研究约束"), t("Scope, exclusions and unresolved assumptions", "适用范围、排除项和待核实的假设"), 1000, target.constraints)}
     ${field("sources", t("Evidence sources", "证据来源"), t("Dataset versions, publications or reference IDs", "数据版本、文献或记录编号"), 1000, target.sources)}
     ${field("decision", t("Expert decision", "专家意见"), t("Decision, rationale and limitations", "结论、理由和局限性"), 2000, target.decision)}
     <div id="training-fields" ${target.objective === "training" ? "" : "hidden"}>
       <label class="check"><input id="rights" type="checkbox" ${target.rights ? "checked" : ""}>${t("Data reuse permissions confirmed", "已核实数据使用许可")}</label>
       <label class="check"><input id="examples" type="checkbox" ${target.examples ? "checked" : ""}>${t("Expert-reviewed training examples exist", "已有专家审核的训练样本")}</label>
     </div>
   </section></div>
   <section class="project-footer"><span>${icon("shield-check", 16)}${t("Save the brief before leaving. Design runs are managed separately.", "离开前请保存需求。计算任务在配体设计页单独管理。")}</span>
   ${button("review", "scan", t("Review project", "审查项目"), "primary")}</section>`
  }
  function issues() {
    return {
      question: t("Record the research question.", "填写研究问题。"),
      criteria: t("Specify what evidence would justify a decision.", "填写判断标准，说明需要什么证据。"),
      reference: t("Identify the target or provide a local structure.", "补充靶点编号或本地结构。"),
      identity: t("Confirm target identity and species with the scientist.", "请专家核对靶点和物种。"),
      preparation: t(
        "Record the expert’s assessment of the supplied structure.",
        "记录专家对已有结构的审核情况。",
      ),
      region: t("Confirm the assigned region with the project owner.", "请负责人确认已选定的区域。"),
      starting_material: t(
        "Confirm the project’s starting material is documented.",
        "核实起始材料记录。",
      ),
      agreement: t(
        "Confirm that the team agrees on scope and decision criteria.",
        "与团队确认研究范围和判断标准。",
      ),
      external_test: t(
        "A new binding measurement requires external experimental evidence. Neither a score nor a historical lookup establishes binding for the submission.",
        "提交候选的结合情况需要外部实测证据。计算评分和历史检索都无法确认其结合活性。",
      ),
      archive: t(
        "Link a completed report with a matching PDB or UniProt identifier.",
        "关联一份 PDB 或 UniProt 编号匹配的完整报告。",
      ),
      repeat_missing: t(
        "No repeat calculation is recorded. Reproducibility is unresolved.",
        "缺少重复计算记录，无法判断结果是否可复现。",
      ),
      not_reproduced: t(
        "At least one comparison missed the recorded criterion.",
        "至少一轮比较未达到记录中的标准。",
      ),
      call_errors: t("Review the failed tool calls in the timeline.", "查阅时间线中出错的调用。"),
      split_audit: t(
        "No split audit is attached. Include the original split CSV in the archive review.",
        "没有数据划分审查结果。请在本地审查时提供原始划分 CSV。",
      ),
      incomplete_split: t("At least one dataset split is empty.", "至少一个数据集划分为空。"),
      overlap: t(
        "Cross-split overlap was detected. Inspect the data audit.",
        "发现跨集合重复，请查看数据审查。",
      ),
      sources: t("Document source records and versions.", "记录数据来源和版本。"),
      rights: t("Confirm permissions for the intended use.", "核实数据使用许可。"),
      examples: t(
        "Obtain expert-reviewed examples for the intended training task.",
        "确认是否有适用于训练目标的专家审核样本。",
      ),
      decision: t("Record an expert decision and its rationale.", "记录专家意见及判断依据。"),
    }
  }
  function review(project) {
    const { brief: b, report: r, provenance, assessment: a } = project
    const messages = issues()
    const pending = a.issues.length
    const title =
      a.status === "external_required"
        ? t("External evidence required", "需要外部实测证据")
        : pending
          ? t("Open questions", "待核实事项")
          : t("Ready for expert review", "可交专家复核")
    const summarize = {
      scope: t(
        "This checks the information supplied by the project team. Scientific feasibility requires expert review.",
        "本次核对项目组提供的信息，科学可行性仍需专家判断。",
      ),
      review: !r
        ? t(
            "Attach a matching run to compare the saved outcomes.",
            "关联匹配的报告后可比较已记录的结果。",
          )
        : !r.review
          ? t("Only the initial calculation is available.", "仅有首轮计算记录。")
          : r.search.passed && r.review.passed
            ? t(
                "All recorded comparisons met the computational criterion.",
                "所有比较均达到报告中的评分标准。",
              )
            : t(
                "The recorded result does not establish a repeatable improvement.",
                "现有结果未证实改善可以重复。",
              ),
      training: t(
        "Split checks cover one target. Permissions and reviewed examples are self-reported. No training is authorized or started here.",
        "划分检查仅覆盖当前靶点。许可和样本审核由用户确认，本页不会批准或启动训练。",
      ),
      experiment: t("This project can document existing evidence only.", "此处仅能记录与审查已有证据。"),
    }
    const metric = r
      ? `<div class="review-metrics">${[
          [t("Tool calls", "工具调用"), r.calls.length],
          [t("Search Δ", "搜索 Δ"), difference(r.search).toFixed(3)],
          [r.review?.trials ? t("Lowest repeat Δ", "最小复核 Δ") : t("Repeat Δ", "复核 Δ"), r.review ? difference(r.review).toFixed(3) : "—"],
          [t("Training records", "训练记录"), r.evidence.train],
        ]
          .map(([n, v]) => `<div><small>${n}</small><b>${v}</b></div>`)
          .join("")}</div>`
      : ""
    const ids = [b.uniprot, b.pdb, b.chain ? t("Chain ", "链 ") + b.chain : ""].filter(Boolean)
    const proof = { ...provenance, ...(b.structure_sha256 ? { structure: b.structure_sha256 } : {}) }
    return `<article class="case-review">
   <div class="review-intro card pad"><div>
     <small>${label(b.objective)} · ${esc(b.target)}</small>
     <h1>${title}${pending ? ` <span class="total">${pending}</span>` : ""}</h1>
     <p>${summarize[b.objective]}</p>
     <div class="project-controls">${button("print", "file-down", t("Print / Save PDF", "打印或保存 PDF"), "primary")}${!r ? button("import", "upload", t("Link report", "关联报告")) : button("tools", "list-ordered", t("View trace", "查看记录"))}</div>
    </div>${picture(pending ? 7 : 6)}
   </div>
   ${metric}
   <div class="support">
    <section class="card pad"><h2>${icon("clipboard-check", 20)}${t("Research brief", "研究需求")}</h2>
     ${[
       [t("Reference", "参照"), ids.join(" · ")],
       [t("Question", "研究问题"), b.question],
       [t("Decision criteria", "判断标准"), b.criteria],
       [t("Constraints", "研究约束"), b.constraints],
       [t("Sources", "证据来源"), b.sources],
       [
         t("Checklist · self-reported", "人工确认"),
         b.objective === "scope" ? b.confirmations.filter((c) => c.confirmed).length + " / 5" : "",
       ],
       [t("Expert decision", "专家意见"), b.decision],
     ]
       .filter(([, v]) => v)
       .map(([k, v]) => `<div class="brief-line"><small>${k}</small><div>${esc(v)}</div></div>`)
       .join("")}
    </section>
    <section class="card pad"><h2>${icon("scan", 20)}${t("Review findings", "审查发现")}</h2>
      ${pending ? `<ul class="findings">${a.issues.map((k) => `<li>${messages[k]}</li>`).join("")}</ul>` : `<p>${t("No missing items for this review goal. Ask the scientist to evaluate the evidence against the stated criteria.", "本次审查所需信息已齐，请专家对照判断标准审核证据。")}</p>`}
      ${r ? `<p class="sub">${t("Matched by", "匹配依据")} ${a.matched_fields.map((k) => (k === "pdb" ? "PDB" : "UniProt")).join(" + ")}${t(". Check the construct, chain and research question separately.", "。仍需另行核对构建体、链及研究问题。")}</p>` : ""}
      ${button("home", "clipboard-check", t("Edit brief", "编辑需求"), "bare accent")}
    </section>
   </div>
   <section class="card pad case-stages"><h2>${icon("workflow", 20)}${t("Evidence by stage", "五阶段证据")}</h2>
     ${stages
       .map((stage, i) => {
         const calls = r?.calls.filter((c) => toolInfo(c.tool).stage === i)
         const note = [
           b.pdb || b.uniprot || b.structure_sha256
             ? t("Reference recorded", "已记录参照")
             : t("Reference missing", "缺少参照"),
           b.confirmations[2].confirmed
             ? t("Site confirmed by user", "用户已确认位点")
             : t("Site unconfirmed", "位点未确认"),
           r
             ? t(`${r.steps} recorded proposal batches`, `记录了 ${r.steps} 批提案`)
             : t("No run attached", "未关联运行"),
           !r
             ? t("No run attached", "未关联运行")
             : !r.review
               ? t("No repeat recorded", "没有复核记录")
               : r.review.passed
                 ? t("Repeat passed", "复核通过")
                 : t("Repeat failed", "复核未通过"),
           t("No new binding measurement", "没有新的结合测量"),
         ][i]
         return `<div class="case-stage">${picture(stage.image)}<div><strong>0${i + 1} · ${t(stage.en, stage.zh)}</strong><small>${note}</small></div>${calls ? button("stage", "", t(`${calls.length} ${calls.length === 1 ? "call" : "calls"}`, `${calls.length} 次调用`) + icon("chevron-right", 14), "bare accent", `data-stage="${i}"`) : ""}</div>`
       })
       .join("")}
    </section>
    ${
      r
        ? `<div class="support archive-pair"><section class="card pad"><h2>${t("Recorded results", "归档结果")}</h2>${rows(
            [
              [t("Report ID", "报告靶点"), esc([r.pdb, r.uniprot].filter(Boolean).join(" / "))],
              [t("Method", "方法"), esc(r.method)],
              [t("Engine", "引擎"), esc(r.scoring)],
              [t("Search / repeat seeds", "搜索与复核种子"), r.seed + " / " + (r.review?.trials?.map(v => v.seed).join(", ") ?? r.review?.seed ?? "—")],
              [t("Selection", "提交项"), esc(r.selected)],
              [t("Required Δ", "改善阈值"), r.threshold + " kcal/mol"],
              [t("Search Δ", "搜索 Δ"), difference(r.search).toFixed(3) + " kcal/mol"],
              [r.review?.trials ? t("Lowest repeat Δ", "最小复核 Δ") : t("Repeat Δ", "复核 Δ"), r.review ? difference(r.review).toFixed(3) + " kcal/mol" : "—"],
            ],
          )}${button("scores", "table-2", t("Score table", "评分表"), "bare accent")}</section>
    <section class="card pad"><h2>${t("Data quality", "数据质量")}</h2>${rows([
      [t("Retrieved records", "检索命中"), r.evidence.hits],
      [t("Errors in the trace", "调用错误"), r.calls.filter((c) => c.error).length],
      [
        t("Train / validation / test", "训练 / 验证 / 测试"),
        r.dataset ? Object.values(r.dataset.counts).join(" / ") : t("Not audited", "未审查"),
      ],
      [
        t("Cross-split overlap", "跨集合重复"),
        r.dataset
          ? Object.values(r.dataset.overlaps).some(Boolean)
            ? t("Detected", "有")
            : t("None detected", "未发现")
          : t("Unknown", "未知"),
      ],
      [
        t("Reuse permission", "使用许可"),
        b.rights ? t("Self-reported", "用户已确认") : t("Unconfirmed", "未确认"),
      ],
      [
        t("Reviewed examples", "已审样本"),
        b.examples ? t("Self-reported", "用户已确认") : t("Unconfirmed", "未确认"),
      ],
    ])}${button("data", "database", t("View data audit", "查看数据审查"), "bare accent")}</section></div>`
        : ""
    }
    ${Object.keys(proof).length ? `<section class="card pad proofs"><h2>${t("File fingerprints", "文件指纹")} · SHA-256</h2><p class="sub">${t("Compare with original files. Imported digests do not authenticate the source.", "可与原文件比对，导入的摘要本身不能证明来源。")}</p>${rows(Object.entries(proof).map(([k, v]) => [esc(k), esc(v)]))}</section>` : ""}
    <p class="sub">${t("This review checks recorded evidence against the selected goal. It does not interpret free text or run a new design, experiment or training job.", "本页按选定目标核对记录，未对自由文本做语义判断，也没有启动新的设计、实验或训练。")}</p>
  </article>`
  }
  return { setup, reference, intake, review }
}
