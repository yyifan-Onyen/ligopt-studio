import { parsePDB, viewer } from "./viewer.js"
import { readReport, difference } from "./report.js"

const $ = (q) => document.querySelector(q)
const app = $("#app"),
  modal = $("#modal")
let zh = navigator.language.startsWith("zh")
try {
  zh = (localStorage.getItem("ligopt-language") ?? (zh ? "zh" : "en")) === "zh"
} catch {}
const t = (en, cn) => (zh ? cn : en)
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  )
const icon = (id, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="./assets/icons.svg#${id}"></use></svg>`
const button = (action, id, label, cls = "", extra = "") =>
  `<button type="button" data-act="${action}" class="${cls}" ${extra}>${id ? icon(id) : ""}${label}</button>`
const ib = (a, i, label) => button(a, i, "", "ib", `title="${label}" aria-label="${label}"`)
const link = (href, s) =>
  `<a href="${href}" target="_blank" rel="noopener noreferrer">${s}${icon("external-link", 14)}</a>`
const value = (x) => x.toFixed(3).replace("-", "−")
const delta = (x) => (x > 0 ? "+" : "") + value(x)
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)
const tally = (arr) => new Set(arr).size
let demo,
  demoModel,
  report,
  model,
  viewerHandle,
  tab = "home",
  target = null,
  style = "ribbon",
  ligand = true
let filter = "all",
  query = "",
  mode = "timeline",
  noticeTimer,
  request
function toast(msg) {
  const el = $("#notice")
  el.textContent = msg
  el.classList.add("show")
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => el.classList.remove("show"), 3800)
}
function download(data, name) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }),
  )
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
function show(title, body) {
  modal.innerHTML = `<div class="head"><h2>${title}</h2>${ib("close", "x", t("Close", "关闭"))}</div>${body}`
  if (!modal.open) modal.showModal()
}
function top() {
  document.documentElement.lang = zh ? "zh-CN" : "en"
  const active = tab
  $("#nav").innerHTML = `<div class="container nav">
 <button class="logo bare" data-act="demo" title="${t("Open demo", "打开演示")}"><img alt="" src="./assets/mark.svg">LigOpt</button>
 <nav>${[
   ["home", "layout-dashboard", t("Workspace", "工作台")],
   ["tools", "workflow", t("Tool trace", "工具记录")],
   ["data", "database", t("Data audit", "数据审查")],
 ]
   .map(([key, id, name]) =>
     button(key, id, name, active === key ? "active" : "", active === key ? 'aria-current="page"' : ""),
   )
   .join("")}</nav>
 <div class="actions">${button("lang", "globe", zh ? "EN" : "中文", "bare language")}${ib("help", "circle-help", t("Guide", "使用说明"))}<span class="sep"></span>${button("new", "plus", t("New target", "新靶点"), "primary")}</div></div>`
  $("#footer").innerHTML =
    `<div class="container foot"><span>${icon("shield-check", 16)}${t("Research use only · Computational evidence", "仅供研究使用 · 计算证据")}</span>${link("https://github.com/yyifan-Onyen/ligopt-studio", t("Source on GitHub", "GitHub 源码"))}</div>`
}
function heading() {
  const isDemo = report === demo && !target
  const name = target
    ? target.name
    : isDemo
      ? t("ABL1 kinase", "ABL1 激酶")
      : report.uniprot || report.pdb || t("Imported run", "导入记录")
  const pdb = target ? target.pdb : report.pdb,
    accession = target ? target.uniprot : report.uniprot
  const meta = [
    pdb ? link("https://www.rcsb.org/structure/" + pdb, "PDB " + pdb) : "",
    accession ? link("https://www.uniprot.org/uniprotkb/" + accession, "UniProt " + accession) : "",
    isDemo ? "<i>Mus musculus</i>" : target?.organism ? `<i>${esc(target.organism)}</i>` : "",
    model?.method
      ? model.method === "X-RAY DIFFRACTION"
        ? t("X-ray diffraction", "X 射线衍射")
        : esc(model.method)
      : "",
    model?.resolution ? esc(model.resolution) + " Å" : "",
  ].filter(Boolean)
  return `<section class="heading"><div><div class="title"><h1>${esc(name)}</h1>
 <span class="badge">${icon(target ? "clipboard-check" : isDemo ? "history" : "folder-open", 14)}${target ? t("Intake", "受理清单") : isDemo ? t("Demo replay", "演示回放") : t("Local report", "本地报告")}</span></div>
 <div class="meta">${meta.map((m) => `<span>${m}</span>`).join("")}</div></div>
 <div class="actions">${!isDemo ? button("demo", "rotate-ccw", t("Demo", "演示"), "bare") : ""}
 ${!target && report.insights ? button("ai", "sparkles", t("AI review", "AI 解读"), "ai") : ""}
 ${button("import", "upload", t("Import run", "导入记录"))}
 ${button("export", "download", target ? t("Export brief", "导出需求") : t("Export report", "导出报告"))}</div></section>`
}
function viewerPanel() {
  const title = t("Structure viewer", "结构查看器")
  if (!model && target?.uniprot) return proteinPanel()
  if (!model)
    return `<section class="card placeholder">${icon("box", 40)}<h2>${title}</h2><p>${t("The imported report contains no coordinates.", "导入的报告不含结构坐标。")}</p>${report.pdb ? button("load-structure", "globe", t("Load from RCSB", "从 RCSB 载入") + " · " + report.pdb) : ""}</section>`
  return `<section class="card viewer" id="viewer">
 <canvas tabindex="0" aria-label="${t("Protein. Drag or use arrow keys to rotate.", "蛋白质结构，拖动或用方向键旋转。")}"></canvas>
 <div class="head float"><h2>${icon("box", 20)}${title}</h2><div class="actions">
 <label class="select"><select id="style" aria-label="${t("Display style", "显示方式")}"><option value="ribbon">${t("Ribbon", "丝带")}</option><option value="trace" ${style === "trace" ? "selected" : ""}>${t("Backbone", "主链")}</option></select>${icon("chevron-down", 15)}</label>
 ${ib("expand", "maximize", t("Expand viewer", "放大视图"))}</div></div>
 <div class="viewer-buttons">${ib("in", "plus", t("Zoom in", "放大"))}${ib("out", "minus", t("Zoom out", "缩小"))}${ib("reset", "rotate-ccw", t("Reset view", "重置视图"))}</div>
 <div class="viewer-bottom"><span class="chain"><span class="swatch"></span>${t("Chain", "链")} ${esc(model.chain)}</span>
 ${model.atoms.length ? button("ligand", "", `<span class="dot gold"></span>${t("Reference", "参照配体")} · STI`, "bare", `aria-pressed="${ligand}"`) : ""}
 ${target?.options ? button("change-pdb", "layers", t("Other entries", "其他结构"), "bare") : `<span class="hint">${icon("move-3d", 16)}${t("Drag to rotate", "拖动旋转")}</span>`}</div>
 </section>`
}
function mountViewer() {
  if (!model || !$("canvas")) return
  viewerHandle = viewer($("canvas"), model)
  if (!ligand || style !== "ribbon") viewerHandle.set(style, ligand)
  $("#style").onchange = (e) => {
    style = e.target.value
    viewerHandle.set(style, ligand)
  }
}
function resultText() {
  const { search: s, review: r } = report
  if (!r)
    return [t("No review", "缺少复核"), t("Only search scores are available.", "仅有搜索阶段的评分。")]
  if (!r.passed)
    return [
      t("Review failed", "复核未通过"),
      difference(s) > 0 && difference(r) < 0
        ? t("The score gain reversed on re-docking.", "重新对接后，评分改善发生反转。")
        : t("The repeat run missed the computational criteria.", "重复计算未达到预设标准。"),
    ]
  return [
    t("Review passed", "复核通过"),
    t("The second run met the computational criteria.", "第二次计算达到预设标准。"),
  ]
}

function plot() {
  const { search, review } = report
  const sets = [search, review].filter(Boolean)
  const scores = sets.flatMap((s) => [s.baseline, s.selected])
  let low = Math.floor(Math.min(...scores)),
    high = Math.ceil(Math.max(...scores))
  if (high - low < 2) {
    low--
    high++
  }
  const step = Math.max(1, Math.ceil((high - low) / 6)),
    n = Math.ceil((high - low) / step)
  high = low + n * step
  const y = (v) => Math.round(24 + ((high - v) / (high - low)) * 127)
  const line = (s, i) => {
    const a = y(s.baseline),
      b = y(s.selected)
    const c = i ? "var(--purple)" : "var(--mint)"
    return `<g class="series line${i}" color="${c}">
   <path d="M92 ${a} L362 ${b}" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" fill="none" ${i ? 'stroke-dasharray="7 6"' : ""}/>
   ${[
     [92, a, s.baseline],
     [362, b, s.selected],
   ]
     .map(([x, h, score], j) => {
       const other = sets[1 - i]?.[j ? "selected" : "baseline"]
       let yy = h + (h > 132 || (h > 32 && other !== undefined && score > other) ? -13 : 23)
       if (other !== undefined && Math.abs(h - y(other)) < 36)
         yy = h + (score > other || (score === other && !i) ? -13 : 22)
       return `<circle cx="${x}" cy="${h}" r="6" fill="currentColor" stroke="#122033" stroke-width="2.5"/><text x="${x}" y="${yy}" text-anchor="middle" class="label" fill="currentColor">${value(score)}</text>`
     })
     .join("")}</g>`
  }
  return `<svg class="plot" viewBox="0 0 435 204" role="img" aria-label="${t("Docking scores in kcal/mol", "对接评分，单位 kcal/mol")}">
 ${Array.from({ length: n + 1 }, (_, i) => `<text x="34" y="${y(low + i * step) + 5}" text-anchor="end">${low + i * step}</text><path d="M48 ${y(low + i * step)}H432" stroke="#334054" stroke-dasharray="3 5"/>`).join("")}
 ${sets.map(line).join("")}
 <text x="92" y="194" text-anchor="middle">${t("Baseline", "起点")}</text>
 <text x="362" y="194" text-anchor="middle">${t("Submitted", "提交")}</text>
 </svg>`
}
function scorePanel() {
  const [status, detail] = resultText()
  const metric = (
    s,
    index,
  ) => `<button type="button" data-act="series" data-index="${index}" class="metric ${index ? "purple" : ""}" aria-pressed="true" ${s ? "" : "disabled"}>
  <span><i class="dash"></i>${index ? t("Review Δ", "复核 Δ") : t("Search Δ", "搜索 Δ")}</span>
  <strong>${s ? delta(difference(s)) : "—"}</strong></button>`
  return `<section class="card score">
 <div class="head"><h2>${icon("chart-spline", 21)}${t("Docking scores", "对接评分")}${ib("scores", "info", t("How to read scores", "评分说明"))}</h2><span class="unit">kcal/mol</span></div>
 <div class="metrics">${metric(report.search, 0)}${metric(report.review, 1)}</div>
 ${plot()}
 <button data-act="scores" class="result ${report.review?.passed ? "pass" : ""}">${icon(report.review?.passed ? "circle-check" : "triangle-alert", 18)}<span><b>${status}</b>${detail}</span>${icon("chevron-right", 16)}</button>
 </section>`
}
const stages = () => [
  ["scan", t("Inspection", "任务检查"), ["get_task_state", "inspect_ligand", "get_history"]],
  [
    "database",
    t("Evidence", "证据检索"),
    report.available.filter((n) => n.startsWith("read_") || n === "search_assay_evidence"),
  ],
  ["atom", t("Proposals", "候选提案"), ["edit_ligand"]],
  [
    "activity",
    t("Evaluation", "计算评估"),
    [
      "evaluate_candidate",
      "inspect_contact_evidence",
      "inspect_pose_agreement",
      "review_failures",
      "check_candidate_assay",
    ],
  ],
  ["clipboard-check", t("Submission", "提交"), ["submit_candidate"]],
]
const stageFor = (n) => stages().findIndex((a) => a[2].includes(n))
function workflow() {
  return `<section class="card workflow">
 <div class="head"><h2>${icon("workflow", 20)}${t("Workflow", "工作流程")} <span class="divider">${report.calls.length} ${t("tool calls", "次工具调用")}</span></h2>
 ${button("tools", "list-ordered", t("View trace", "查看记录"), "bare accent")}</div>
 <div class="stages">${stages()
   .map(([i, name, keys], k) => {
     const a = report.calls.filter((c) => keys.includes(c.tool))
     return `<button data-act="stage" data-stage="${k}"><span class="stage-icon">${icon(i, 23)}</span><span><b>${name}</b><small>${a.length} ${t(a.length === 1 ? "call" : "calls", "次调用")}${a.some((c) => c.error) ? " · !" : ""}</small></span></button>`
   })
   .join("")}</div>
 </section>`
}
function overview() {
  const { steps, dockings, evidence, calls, available } = report
  return `<div class="split">${viewerPanel()}${scorePanel()}</div>${workflow()}
 <div class="support"><section class="card pad">
 <div class="head"><h2>${icon("layers", 20)}${t("Run details", "运行详情")}</h2>${button("scores", "table-2", t("Score table", "评分表"), "bare accent")}</div>
 ${rows([
   [t("Method", "方法"), report === demo ? t("Recorded replay", "归档回放") : esc(report.method)],
   [t("Scoring engine", "评分引擎"), esc(report.scoring.toUpperCase())],
   [t("Proposal batches", "提案批次"), steps],
   [t("Search dockings", "搜索对接次数"), dockings],
   [
     t("Tools used / enabled", "已调用 / 可用工具"),
     tally(calls.map((c) => c.tool)) + " / " + available.length,
   ],
 ])}
 </section><section class="card pad">
 <div class="head"><h2>${icon("library-big", 20)}${t("Assay evidence", "测定证据")}</h2>${button("data", "database", t("Audit data", "审查数据"), "bare accent")}</div>
 ${rows([
   [t("Training records", "训练记录"), evidence.train],
   [t("Retrieved measurements", "命中测量记录"), evidence.hits],
   [t("Distinct molecules retrieved", "命中不同分子"), evidence.ligands],
   [t("Assay and endpoint groups retrieved", "命中测定及终点分组"), evidence.groups],
   [t("Experimental validation of submission", "提交候选的实验验证"), t("None", "无")],
 ])}
 </section></div>`
}
function rows(pairs) {
  return `<dl>${pairs.map(([name, v]) => `<div><dt>${name}</dt><dd>${v}</dd></div>`).join("")}</dl>`
}

function stats(items) {
  return `<div class="stats">${items.map(([n, v]) => `<div><small>${n}</small><strong>${v}</strong></div>`).join("")}</div>`
}
function trace() {
  return `<section class="card pad page">
 <div class="head"><h2>${icon("workflow", 21)}${t("Tool trace", "工具记录")}</h2>
 <div class="seg">${button("timeline", "", t("Timeline", "时间线"), mode === "timeline" ? "chosen" : "")}${button("catalog", "", t("All tools", "全部工具"), mode === "catalog" ? "chosen" : "")}</div></div>
 ${stats([
   [t("Enabled tools", "可用工具"), report.available.length],
   [t("Distinct tools used", "实际调用种类"), tally(report.calls.map((c) => c.tool))],
   [t("Calls", "调用次数"), report.calls.length],
   [t("Call errors", "调用报错"), report.calls.filter((c) => c.error).length],
 ])}
 <div class="filters"><label class="field">${icon("search")}<input type="search" id="query" aria-label="${t("Find tool", "查找工具")}" placeholder="${t("Find a tool", "查找工具")}" value="${esc(query)}"></label>
 <label class="select"><select id="filter" aria-label="${t("Workflow stage", "阶段")}"><option value="all">${t("All stages", "全部阶段")}</option>
 ${stages()
   .map((s, i) => `<option value="${i}" ${filter === String(i) ? "selected" : ""}>${s[1]}</option>`)
   .join("")}</select>${icon("chevron-down", 16)}</label></div>
 <div id="trace-table"></div>
 <p>${t("Each row counts a tool invocation. Docking evaluations and post-submission review are tracked separately.", "这里统计工具调用。实际对接次数和提交后的复核另行计数。")}</p>
 </section>`
}
function fillTrace() {
  const all = mode === "catalog"
  const records = (all ? report.available.map((tool) => ({ tool })) : report.calls).map((r, i) => ({
    ...r,
    index: i + 1,
  }))
  const shown = records.filter(
    ({ tool }) =>
      tool.includes(query.toLowerCase().trim()) &&
      (filter === "all" || String(stageFor(tool)) === filter),
  )
  $("#trace-table").innerHTML = shown.length
    ? `<div class="scroll"><table><thead><tr><th>#</th><th>${t("Tool", "工具")}</th><th>${t("Stage", "阶段")}</th><th>${all ? t("Calls", "次数") : t("Call status", "调用状态")}</th></tr></thead>
 <tbody>${shown
   .map(
     (r) => `<tr><td>${String(r.index).padStart(2, "0")}</td><td><code>${esc(r.tool)}</code></td>
 <td>${stages()[stageFor(r.tool)]?.[1] || "—"}</td>
 <td>${all ? report.calls.filter((c) => c.tool === r.tool).length : r.error ? `<span class="warn">${t("Error", "错误")}</span>` : `<span class="accent">${icon("check", 15)} ${t("Returned", "已返回")}</span>`}</td></tr>`,
   )
   .join("")}</tbody></table></div>`
    : `<p>${t("No tools match this filter.", "没有符合条件的工具。")}</p>`
}
function audit() {
  const d = report.dataset
  if (!d)
    return `<section class="card pad page"><h2>${t("Data audit unavailable", "暂无数据审查")}</h2><p>${t("This run has no split report. To check the original data, export again with the matching assay file when available.", "此记录没有数据划分报告。若运行已绑定测定文件，导出时请附上原始划分表。")}</p>${button("import", "upload", t("Import report", "导入报告"))}</section>`
  const total = sum(d.counts),
    pass = !sum(d.overlaps) && Object.values(d.counts).every((v) => v > 0)
  const sets = [t("Train", "训练"), t("Validation", "验证"), t("Test", "测试")]
  return `<section class="card page pad">
 <div class="head"><h2>${icon("database", 21)}${t("Assay dataset", "测定数据集")}</h2>${report === demo ? link("https://www.ebi.ac.uk/chembl/explore/target/CHEMBL3099", "ChEMBL · 3099") : ""}</div>
 ${stats([
   [t("Curated records", "清洗后记录"), total],
   [t("Unique molecules", "不同分子"), d.molecules],
   [t("Murcko scaffolds", "Murcko 骨架"), d.scaffolds],
   [t("Assay groups", "测定组"), d.groups],
 ])}
 <h3>${t("Data split", "数据划分")}</h3>
 <div class="bar" role="img" aria-label="${t("Dataset split by record", "按记录数划分")}">${Object.values(
   d.counts,
 )
   .map((v) => `<div style="width:${(v / total) * 100}%"></div>`)
   .join("")}</div>
 <div class="bar-labels">${Object.values(d.counts)
   .map(
     (v, i) =>
       `<span><i class="dot"></i>${sets[i]} <b>${v}</b> · ${((100 * v) / total).toFixed(1)}%</span>`,
   )
   .join("")}</div>
 <p>${report === demo ? t("The mouse ABL1 dataset contains 101 curated IC50 records from 121 source rows. The run could retrieve only the 83 training records.", "小鼠 ABL1 的 121 条原始 IC50 记录经清洗得到 101 条，运行时仅可检索 83 条训练记录。") : t("Only records from the bound training split are accessible to the run.", "本次运行仅可使用已绑定训练集中的记录。")}</p>
 </section>
 <div class="support"><section class="card pad"><h2>${icon("shield-check", 21)}${t("Cross-split overlap", "跨集合重复检查")}</h2>
 ${rows([
   [t("Compound IDs", "化合物编号"), d.overlaps.compounds],
   [t("Canonical molecules", "规范化分子"), d.overlaps.molecules],
   [t("Murcko scaffolds", "Murcko 骨架"), d.overlaps.scaffolds],
 ])}
 <p class="${pass ? "accent" : "warn"}">${pass ? t("No overlap detected for this target.", "此靶点未发现跨集合重复。") : t("Resolve overlaps or missing splits before evaluation.", "请先核对重复项或缺失的集合。")}</p></section>
 <section class="card pad"><h2>${icon("clipboard-check", 21)}${t("Fine-tuning readiness", "微调准备度")}</h2>
 <p>${t("These are assay measurements. A tool-use model still needs reviewed examples that pair questions, evidence, decisions and outcomes.", "这里是测定数据。工具调用模型仍需要经过审核的问题、证据、决策与结果配对样本。")}</p>
 <p>${t("Check data rights and assay comparability. Keep validation and test records out of training. A docking score alone cannot label experimental success.", "需核查数据使用权与测定可比性。验证和测试记录应隔离。不能只凭对接评分标注实验成功。")}</p>
 </section></div>`
}
const checks = () => [
  t("Target identity, species and construct confirmed", "已核对靶点、物种与构建体"),
  t("Receptor preparation reviewed", "已审核受体准备情况"),
  t("Binding region defined", "已明确结合区域"),
  t("Starting ligand available", "已有起始配体"),
  t("Constraints and success criteria agreed", "已商定约束和成功标准"),
]
function intake() {
  return `<div class="split">${viewerPanel()}<section class="card pad intake"><h2>${icon("clipboard-check", 20)}${t("Project intake", "项目受理")}<span id="count"></span></h2><p>${t("Confirm with the project scientist. These are self-reported checks.", "请与领域专家逐项确认。以下为人工核对项。")}</p>
 ${checks()
   .map(
     (v, i) =>
       `<label class="check"><input type="checkbox" data-check="${i}" ${target.checks[i] ? "checked" : ""}>${v}</label>`,
   )
   .join("")}
 <div class="status" id="status"></div>
 </section></div><section class="card pad notes"><h2>${t("Research question", "研究问题")}</h2>
 <p>${esc(model?.title)}</p><textarea maxlength="3000" id="notes" aria-label="${t("Research question", "研究问题")}" placeholder="${t("Describe the question, evidence and decision your team needs to make.", "描述研究问题、已有证据和团队需要作出的决定。")}">${esc(target.notes)}</textarea>
 <p>${t("Your notes and files stay in this tab. Export the brief before leaving. No design run has started.", "备注与文件只在当前页面中处理，离开前请导出需求。此页面没有启动设计任务。")}</p></section>`
}
function count() {
  const n = target.checks.filter(Boolean).length
  $("#count").textContent = n + " / 5"
  $("#status").textContent =
    n === 5
      ? t("Ready for expert review · No computation started", "可以交由专家复查 · 未启动计算")
      : t("Pending confirmations", "待确认事项") + " · " + (5 - n)
}
function render() {
  viewerHandle?.dispose()
  viewerHandle = null
  document.body.classList.remove("expanded")
  $("#nav").inert = false
  top()
  app.innerHTML =
    heading() +
    (target
      ? tab === "home"
        ? intake()
        : emptyTargetTab()
      : tab === "home"
        ? overview()
        : tab === "tools"
          ? trace()
          : audit())
  if (tab === "home") mountViewer()
  if (!target && tab === "tools") {
    fillTrace()
    $("#query").oninput = (e) => {
      query = e.target.value
      fillTrace()
    }
    $("#filter").onchange = (e) => {
      filter = e.target.value
      fillTrace()
    }
  }
  if (target && tab === "home") {
    count()
    $("#notes").oninput = (e) => (target.notes = e.target.value)
    document.querySelectorAll("[data-check]").forEach(
      (input) =>
        (input.onchange = () => {
          target.checks[+input.dataset.check] = input.checked
          count()
        }),
    )
  }
}
function navigate(dest) {
  request?.abort()
  request = null
  tab = dest
  render()
  window.scrollTo(0, 0)
}
function setReport(r) {
  request?.abort()
  request = null
  report = r
  target = null
  model = report.pdb === "1IEP" ? demoModel : null
  style = "ribbon"
  ligand = true
  filter = "all"
  mode = "timeline"
  query = ""
  modal.close()
  navigate("home")
}
function newTarget() {
  request?.abort()
  request = null
  show(
    t("New target", "新靶点"),
    `<p>${t("Look up a public protein or open a local PDB file to prepare a project brief.", "查找公开蛋白记录或打开本地 PDB 文件，整理项目需求。")}</p>
 <form id="pdb-form"><label for="pdb">${t("PDB or UniProt ID", "PDB 或 UniProt 编号")}</label><div class="line">
 <input id="pdb" placeholder="1IEP / P00520" pattern="[a-zA-Z0-9]{4}|[a-zA-Z0-9]{6}|[a-zA-Z0-9]{10}" required maxlength="10" autocomplete="off">
 <button class="primary" type="submit">${icon("search")}${t("Look up", "查询")}</button></div></form>
 <p class="sub">${t("Public lookups send only the ID to RCSB PDB (4 characters) or UniProt (6 or 10 characters).", "公开查询只发送编号。四位编号发往 RCSB PDB，六位或十位编号发往 UniProt。")}</p>
 <label class="file">${icon("file-up", 22)}${t("Open local PDB", "打开本地 PDB")}<input id="local-pdb" type="file" accept=".pdb,.ent"></label>
 <p class="sub">${t("PDB text up to 10 MB · 4–3,500 Cα positions in the displayed chain. Local files stay in your browser.", "PDB 文本上限 10 MB，显示链含 4–3500 个 Cα 坐标。本地文件仅在浏览器中处理。")}</p><p class="warn" id="problem" role="alert"></p>`,
  )
  $("#pdb-form").onsubmit = (e) => {
    e.preventDefault()
    const id = $("#pdb").value.toUpperCase()
    if (id.length === 4) loadStructure(id)
    else lookupProtein(id)
  }
  $("#local-pdb").onchange = (e) => {
    const file = e.target.files[0]
    if (file) loadStructure(null, file)
  }
}
async function lookupProtein(accession) {
  request?.abort()
  const controller = (request = new AbortController())
  const timeout = setTimeout(() => controller.abort(), 15000)
  const problem = $("#problem")
  problem.textContent = t("Looking up UniProt…", "正在查询 UniProt…")
  try {
    if (!/^[A-Z0-9]{6}([A-Z0-9]{4})?$/.test(accession)) throw Error()
    const url =
      "https://rest.uniprot.org/uniprotkb/" +
      accession +
      ".json?fields=accession,protein_name,organism_name,gene_primary,xref_pdb"
    const response = await fetch(url, { credentials: "omit", signal: controller.signal })
    if (!response.ok) throw Error()
    const record = await response.json()
    if (request !== controller) return
    if (record.primaryAccession !== accession || !record.organism?.scientificName) throw Error()
    const protein =
      record.proteinDescription?.recommendedName?.fullName?.value ||
      record.proteinDescription?.submissionNames?.[0]?.fullName?.value ||
      accession
    const options = (record.uniProtKBCrossReferences || [])
      .filter((ref) => ref.database === "PDB" && /^[A-Z0-9]{4}$/.test(ref.id))
      .map((ref) => {
        const props = Object.fromEntries((ref.properties || []).map((p) => [p.key, p.value]))
        const chains = (props.Chains || "")
          .split(",")
          .flatMap((group) => group.split("=")[0].trim().split("/"))
          .filter((c) => c.length === 1)
        return {
          code: ref.id,
          chains,
          label: [ref.id, props.Method, props.Resolution].filter((v) => v && v !== "-").join("  ·  "),
        }
      })
    target = {
      name: record.genes?.[0]?.geneName?.value || accession,
      protein,
      organism: record.organism.scientificName,
      uniprot: accession,
      pdb: null,
      options,
      notes: "",
      checks: Array(5).fill(false),
    }
    model = null
    style = "ribbon"
    ligand = true
    modal.close()
    navigate("home")
  } catch {
    if (request === controller)
      problem.textContent = t(
        "No matching UniProt entry. Check the primary accession or try a PDB identifier.",
        "未找到匹配的 UniProt 条目。请核对主编号或尝试 PDB 编号。",
      )
  } finally {
    clearTimeout(timeout)
  }
}
function proteinPanel() {
  const options = target.options
  return `<section class="card pad protein">
 <h2>${icon("dna", 22)}${t("Protein record", "蛋白记录")}</h2>
 <h3>${esc(target.protein)}</h3>
 ${rows([
   [t("Organism", "物种"), esc(target.organism)],
   ["UniProt", esc(target.uniprot)],
   [t("Linked PDB entries", "关联 PDB 记录"), options.length],
 ])}
 ${
   options.length
     ? `<p>${t("Choose a reference for visual inspection. The longest mapped chain in the first model is shown when chain information is available.", "请选择要查看的参照结构。有映射信息时显示首个模型中最长的匹配链。")}</p>
 <div class="line"><label class="select"><select id="linked" aria-label="${t("Linked PDB entries", "关联 PDB 记录")}">${options.map((o) => `<option value="${o.code}">${esc(o.label)}</option>`).join("")}</select>${icon("chevron-down", 16)}</label>${button("linked", "box", t("View structure", "查看结构"), "primary")}</div><p class="warn" id="problem" role="status"></p>`
     : `<p>${t("No linked four-character PDB entries were returned. You can still export the project brief.", "未返回关联的四位 PDB 编号。仍可整理并导出项目需求。")}</p>`
 }
 </section>`
}

async function fetchPDB(code, signal) {
  const res = await fetch("https://files.rcsb.org/download/" + code + ".pdb", {
    signal,
    credentials: "omit",
  })
  if (!res.ok || +res.headers.get("content-length") > 10000000) throw Error()
  const reader = res.body.getReader(),
    chunks = []
  let total = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    total += value.length
    if (total > 10000000) {
      await reader.cancel()
      throw Error()
    }
    chunks.push(value)
  }
  return new Blob(chunks).text()
}
async function loadStructure(code, file = null, attach = false, linked = null) {
  request?.abort()
  const controller = (request = new AbortController())
  const timeout = setTimeout(() => controller.abort(), 18000)
  const problem = $("#problem")
  if (problem) problem.textContent = t("Reading structure…", "正在读取结构…")
  try {
    if (file && file.size > 10000000) throw Error()
    const loaded =
      code === "1IEP" && (!linked?.chains.length || linked.chains.includes("A"))
        ? demoModel
        : parsePDB(
            file ? await file.text() : await fetchPDB(code, controller.signal),
            false,
            linked?.chains.length ? linked.chains : null,
          )
    if (request !== controller) return
    if (code && code !== loaded.code.toUpperCase()) throw Error()
    model = loaded
    style = "ribbon"
    ligand = true
    if (linked) {
      target.pdb = code
    } else if (!attach) {
      target = {
        pdb: code,
        name: code
          ? "PDB " + code
          : file.name.replace(/\.(pdb|ent)$/i, "").slice(0, 80) || t("Local structure", "本地结构"),
        notes: "",
        checks: Array(5).fill(false),
      }
    }
    modal.close()
    navigate("home")
  } catch {
    if (request !== controller) return
    const msg = t(
      "Could not read a protein chain. Check the ID, file size and PDB format, or try another local file.",
      "无法读取蛋白链。请核对编号、文件大小及 PDB 格式，或尝试其他本地文件。",
    )
    if (problem) problem.textContent = msg
    else toast(msg)
  } finally {
    clearTimeout(timeout)
  }
}
function importRun() {
  show(
    t("Import a run", "导入运行记录"),
    `<p>${t("Choose a LigOpt review JSON. The viewer reads it locally and discards it on refresh.", "选择 LigOpt 审查报告 JSON。文件只在本地读取，刷新即清除。")}</p>
 <label class="file">${icon("file-json", 22)}${t("Choose report", "选择报告")}<input id="json" type="file" accept=".json,application/json"></label>
 <p class="sub">${t("Generate a compatible report from a completed local run.", "对已完成的本地运行执行以下命令生成报告。")}</p>
 <pre>ligopt export-report RUN_DIR --output report.json</pre>
 <p>${t("Add the original split CSV with", "如要审查数据划分，请在命令中添加")} <code>--assays split.csv</code>${t(" to check dataset separation.", "。")}</p>
 <a href="./assets/example.json" download="ligopt-example.json">${icon("download", 16)} ${t("Download sample report", "下载报告样例")}</a>
 <p class="warn" id="problem" role="alert"></p>`,
  )
  $("#json").onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    try {
      if (file.size > 2000000) throw Error()
      const data = readReport(JSON.parse(await file.text()))
      if (modal.open && e.target.isConnected) setReport(data)
    } catch {
      if ($("#problem"))
        $("#problem").textContent = t(
          "Expected a valid ligopt-review-1 JSON file under 2 MB.",
          "请使用不超过 2 MB 的有效 ligopt-review-1 JSON。",
        )
    }
  }
}

function showScores() {
  const { search, review, baseline, selected, threshold } = report
  show(
    t("Score comparison", "评分对照"),
    `<p>${t("Lower scores are more favorable in this model. Each change equals that run’s baseline minus its submitted score.", "该模型中分数越低越有利。改善值为该轮起点分数减去提交分数。")}</p>
 <div class="scroll"><table><thead><tr><th>kcal/mol</th><th>${t("Search", "搜索")}</th><th>${t("Review", "复核")}</th></tr></thead>
 <tbody><tr><td>${t("Baseline", "起点")} · ${baseline}</td><td>${value(search.baseline)}</td><td>${review ? value(review.baseline) : "—"}</td></tr>
 <tr><td>${t("Submitted", "提交")} · ${selected}</td><td>${value(search.selected)}</td><td>${review ? value(review.selected) : "—"}</td></tr>
 <tr><td>Δ</td><td>${delta(difference(search))}</td><td>${review ? delta(difference(review)) : "—"}</td></tr>
 <tr><td>${t("Seed", "随机种子")}</td><td>${report.seed}</td><td>${review?.seed ?? "—"}</td></tr>
 <tr><td>${t("Verdict", "结论")}</td>${[search, review].map((s) => `<td>${!s ? "—" : s.passed ? t("Pass", "通过") : t("Fail", "未通过")}</td>`).join("")}</tr></tbody></table></div>
 <p>${t("A feasible new candidate must reach", "可行的新候选需达到")} Δ ≥ ${threshold} kcal/mol. ${t("Review uses the same engine with a different seed. No experimental activity was confirmed.", "复核使用相同引擎和不同种子。尚未确认实验活性。")}</p>`,
  )
}
function showAI() {
  const { model, sections } = report.insights
  show(
    t("AI review", "AI 解读"),
    `<span class="badge">${icon("sparkles", 15)}${esc(model)} · ${report === demo ? t("Saved analysis", "已保存解读") : t("Imported text", "导入文本")}</span>
 ${[
   ["result", t("What changed in review?", "复核发生了什么变化？")],
   ["evidence", t("What evidence was used?", "使用了哪些证据？")],
   ["training", t("Can we fine-tune?", "能否用于微调？")],
 ]
   .map(([k, label]) => `<h3>${label}</h3><p>${esc(sections[k + (zh ? "_zh" : "_en")])}</p>`)
   .join("")}
 <p class="sub">${t("Commentary saved with the report. Check the source scores before drawing conclusions. Opening this panel sends no data.", "解读随报告保存。请核对原始分数后再下结论。打开此面板不会发送数据。")}</p>${button("scores", "table-2", t("Check scores", "核对评分"))}`,
  )
}
function help() {
  show(
    t("Using LigOpt", "使用 LigOpt"),
    `<h3>${t("Explore a recorded run", "查看一次运行")}</h3><p>${t("This demo replays an ABL1 tutorial run with archived actions. The submission has no experimental validation. The structure is the original crystal reference, separate from the submitted candidate.", "此演示回放 ABL1 教程中的归档操作，展示计算结果，尚无药物验证。结构图显示原始晶体参照，与提交候选分开。")}</p>
 <p>${link("https://www.rcsb.org/structure/1IEP", "RCSB PDB · 1IEP")} · ${link("https://www.uniprot.org/uniprotkb/P00520", "UniProt · P00520")}</p>
 <h3>${t("Try a different protein", "查看其他蛋白")}</h3>
 <p>${t("New target accepts UniProt identifiers, public PDB entries and local PDB files. Drag to rotate, scroll to zoom and select the ligand label to toggle it in the demo.", "使用“新靶点”查询 UniProt 编号、查看公开或本地 PDB 并整理项目清单。拖动旋转，滚轮缩放，单击演示的配体标签可隐藏或显示配体。")}</p>
 <h3>${t("Review your run", "查看自己的记录")}</h3>
 <p>${t("Import a report exported from the local workflow. Docking and training stay offline. Public AI commentary is generated ahead of time from summary statistics.", "导入本地工作流导出的报告。网页不执行对接或训练。公开的 AI 解读由汇总统计预先生成。")}</p>`,
  )
}
function emptyTargetTab() {
  return `<section class="card pad"><h2>${t("Awaiting a run report", "等待运行报告")}</h2><p>${t("No tool or data records are linked to this structure. Import a completed run or return to project intake.", "此结构还没有关联运行记录。请导入已完成的报告，或返回项目受理清单。")}</p>${button("home", "clipboard-check", t("Project intake", "受理清单"))}</section>`
}
function openTab(dest) {
  filter = "all"
  mode = "timeline"
  query = ""
  navigate(dest)
}
function expand() {
  const full = document.body.classList.toggle("expanded")
  const btn = $('[data-act="expand"]')
  btn.innerHTML = icon(full ? "minimize" : "maximize")
  btn.title = full ? t("Exit full view", "退出大图") : t("Expand viewer", "放大视图")
  btn.setAttribute("aria-label", btn.title)
  if (full) {
    $("canvas").focus({ preventScroll: true })
    $("#nav").inert = true
  } else {
    $("#nav").inert = false
    btn.focus({ preventScroll: true })
  }
}
function series(btn) {
  const other = document.querySelector('.metric:not([data-index="' + btn.dataset.index + '"])')
  if (other.disabled) return
  const toggle = (b, on) => {
    b.setAttribute("aria-pressed", String(on))
    $(".line" + b.dataset.index).classList.toggle("hidden", !on)
  }
  if (other.getAttribute("aria-pressed") === "false") toggle(other, true)
  toggle(btn, btn.getAttribute("aria-pressed") !== "true")
}
const actions = {
  demo: () => setReport(demo),
  new: newTarget,
  linked: () => {
    const entry = target.options.find((o) => o.code === $("#linked").value)
    if (entry) loadStructure(entry.code, null, false, entry)
  },
  "change-pdb": () => {
    target.pdb = null
    target.checks.fill(false)
    model = null
    navigate("home")
  },
  import: importRun,
  help,
  ai: showAI,
  "load-structure": () => loadStructure(report.pdb, null, true),
  lang: () => {
    zh = !zh
    try {
      localStorage.setItem("ligopt-language", zh ? "zh" : "en")
    } catch {}
    render()
  },
  close: () => modal.close(),
  export: () => {
    if (target)
      download(
        {
          format: "ligopt-intake-1",
          target: target.name,
          pdb: target.pdb,
          chain: model?.chain || null,
          uniprot: target.uniprot || null,
          protein: target.protein || null,
          organism: target.organism || null,
          question: target.notes,
          confirmations: checks().map((topic, i) => ({ topic, confirmed: target.checks[i] })),
          computation_started: false,
        },
        "ligopt-brief.json",
      )
    else download(report, "ligopt-report.json")
  },
  home: () => openTab("home"),
  tools: () => openTab("tools"),
  data: () => openTab("data"),
  in: () => viewerHandle.resize(1.2),
  out: () => viewerHandle.resize(1 / 1.2),
  reset: () => viewerHandle.reset(),
  expand,
  ligand: (btn) => {
    ligand = !ligand
    btn.setAttribute("aria-pressed", String(ligand))
    viewerHandle.set(style, ligand)
  },
  scores: showScores,
  series,
  stage: (btn) => {
    filter = btn.dataset.stage
    mode = "timeline"
    query = ""
    navigate("tools")
  },
  catalog: () => {
    mode = "catalog"
    render()
  },
  timeline: () => {
    mode = "timeline"
    render()
  },
}
document.addEventListener("click", (event) => {
  const btn = event.target.closest("button[data-act]")
  if (btn) actions[btn.dataset.act]?.(btn)
})
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("expanded")) expand()
})
modal.addEventListener("close", () => {
  if (!modal.open) {
    request?.abort()
    request = null
    modal.replaceChildren()
  }
})
try {
  const files = await Promise.all(
    ["example.json", "1iep.pdb"].map((f) =>
      fetch("./assets/" + f).then((r) => {
        if (!r.ok) throw Error()
        return r.text()
      }),
    ),
  )
  demo = readReport(JSON.parse(files[0]))
  demoModel = parsePDB(files[1], true)
  setReport(demo)
} catch (error) {
  console.error(error)
  app.innerHTML = `<p role="alert">${t("The demo could not be loaded. Refresh to retry.", "未能载入演示。请刷新重试。")}</p>`
}
