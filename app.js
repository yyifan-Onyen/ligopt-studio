import { researchView } from "./research.js"
import { monitoredTools, toolRegistry } from "./cloud.js"
import { readDesign, funnelPanel, reviewTable } from "./design.js"
import { projectView } from "./project-view.js"
import {
  idPattern,
  makeBrief,
  makeProject,
  matchIdentity,
  matchingReports,
  readProject,
  restoreTarget,
  fingerprint,
} from "./project.js"
import { parsePDB, viewer } from "./viewer.js"
import { readReport, difference } from "./report.js"
import { contexts, findEntries, fromSource, library, papers, profiles, sources } from "./library.js"
import { catalog, stages, toolInfo, matchesTool, groupTools } from "./tools.js"
let reportSource = {}

const $ = (q) => document.querySelector(q)
const app = $("#app"),
  modal = $("#modal"),
  preview = $("#structure-preview")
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
const tally = (arr) => new Set(arr).size
let demo = null,
  report = null,
  model,
  viewerHandle,
  tab = "home",
  target = null,
  style = "ribbon",
  ligand = true
let source = "all",
  studyOnly = false,
  filter = "all",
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
  if (request && $("#problem")) $("#problem").textContent = ""
  cancelPending()
  hideTip()
  modal.innerHTML = `<div class="head"><h2>${title}</h2>${ib("close", "x", t("Close", "关闭"))}</div>${body}`
  if (!modal.open) modal.showModal()
}

let draftID = "", previewRecord = null
const research = researchView({t, esc, icon, download, open(id) {
  history.replaceState(null, "", location.pathname + location.search + (id ? "#research/" + id : ""))
  if (!id) { target=null; report=null; model=null }
  navigate(id ? "research" : "home")
}})
const structureFiles = new WeakMap()
const blank = () => !target && !report
function top() {
  document.documentElement.lang = zh ? "zh-CN" : "en"
  const first = blank()
  const active = tab === "tools" ? "tools" : "home"
  $("#nav").innerHTML = `<div class="container nav">
    <button class="logo bare" data-act="home" aria-label="LigOpt · ${t("Workspace", "工作台")}"><img alt="" src="./assets/mark.svg">LigOpt</button>
    <nav>${[
      ["home", "layout-dashboard", t("Workspace", "工作台")],
      ["tools", "shapes", t("Tool library", "工具库")],
    ]
      .map(([key, id, label]) =>
        button(key, id, label, active === key ? "active" : "", active === key ? 'aria-current="page"' : ""),
      )
      .join("")}</nav>
    <div class="actions">${button("lang", "globe", zh ? "EN" : "中文", "bare language")}${ib("help", "circle-help", t("Guide", "使用说明"))}<span class="sep"></span>${first ? button("import", "folder-open", t("Open file", "打开文件"), "dark") : button("new", "plus", t("New project", "新项目"), "primary")}</div>
  </div>`
  $("#footer").innerHTML =
    `<div class="container foot"><span>${icon("shield-check", 16)}${t("Private files stay on this computer", "本地文件保留在本机")}</span>${link("https://github.com/yyifan-Onyen/ligopt-studio", t("Source on GitHub", "GitHub 源码"))}</div>`
}

function entry() {
  return `<section class="launch">
    <div class="hero-graphic" aria-hidden="true">
      <img fetchpriority="high" src="./assets/protein-art.webp" width="1536" height="1024" alt="">
    </div>
    <div class="launch-content">
     ${research.composer()}
     <div class="inspect-caption">${t("Open a structure", "查看结构")}</div>
     <form id="pdb-form" class="lookup" novalidate>
      ${icon("search", 22)}
      <input id="pdb" placeholder="${t("PDB or UniProt ID", "PDB 或 UniProt 编号")}" aria-label="${t("PDB or UniProt ID", "PDB 或 UniProt 编号")}" spellcheck="false" aria-describedby="problem" autocomplete="off" value="${esc(draftID)}">
      <button class="primary" type="submit">${t("View", "查看")}</button>
     </form>
     <label class="drop" id="drop">
       ${icon("cloud-upload", 24)}
       <span>${t("Drop a PDB file or <b>browse</b>", "拖入 PDB 文件或<b>选择文件</b>")}</span>
       <small>${t("Max 10 MB", "上限 10 MB")}</small>
       <input type="file" id="local-pdb" accept=".pdb,.ent" aria-label="${t("Open local PDB file", "打开本地 PDB 文件")}">
     </label>
     <div id="problem" role="status" class="warn"></div>
     <div class="example">${button("question", "clipboard-check", t("Create a brief", "新建需求"), "bare accent question-start")}<span class="sep"></span>
     ${button("demo", "play", t("ABL1 example", "ABL1 示例"), "example-btn")}</div>
    </div>
  </section>
  <section class="collection">
    <div class="head"><h2>${t("Tool library", "工具库")} <span class="total">${library.length}</span></h2>
      ${button("gallery", "grid-2x2", t("Browse all", "查看全部"), "bare accent")}
    </div>
    ${sourceBar(true)}
    ${toolGroups(catalog, true)}
  </section>`
}
function bindEntry() {
  research.bindComposer()
  const field = $("#pdb"),
    drop = $("#drop"),
    problem = $("#problem")
  field.oninput = () => {
    draftID = field.value
    cancelPending()
    problem.textContent = ""
    field.removeAttribute("aria-invalid")
  }
  $("#pdb-form").onsubmit = (e) => {
    e.preventDefault()
    const id = field.value.trim().toUpperCase()
    if (!idPattern.test(id)) {
      cancelPending()
      problem.textContent = t(
        "Use a 4-character PDB ID or a 6- or 10-character UniProt ID.",
        "请输入 4 位 PDB 编号或 6 位、10 位 UniProt 编号。",
      )
      field.setAttribute("aria-invalid", "true")
      field.focus()
      return
    }
    draftID = id
    if (id.length === 4) loadStructure(id)
    else lookupProtein(id)
  }
  const openFiles = (files) => {
    if (!files?.length) return
    cancelPending()
    if (files.length !== 1 || !/\.(pdb|ent)$/i.test(files[0].name) || files[0].size > 10000000) {
      problem.textContent = t(
        "Choose one .pdb or .ent file up to 10 MB.",
        "请选择一个大小不超过 10 MB 的 .pdb 或 .ent 文件。",
      )
      return
    }
    loadStructure(null, files[0])
  }
  $("#local-pdb").onchange = (e) => {
    openFiles(e.target.files)
    e.target.value = ""
  }
  drop.ondragover = (e) => {
    e.preventDefault()
    drop.classList.add("drag")
  }
  drop.ondragleave = () => drop.classList.remove("drag")
  drop.ondrop = (e) => {
    e.preventDefault()
    drop.classList.remove("drag")
    openFiles(e.dataTransfer.files)
  }
}

// Mount the label above the cards to keep it visible at viewport edges.
const tip = document.createElement("div")
let tipButton
tip.id = "tool-tip"
tip.setAttribute("aria-hidden", "true")
function hideTip() {
  tipButton = null
  tip.remove()
}
function showTip(button) {
  tipButton = button
  tip.textContent = button.dataset.tip
  document.body.append(tip)
  positionTip()
}
function positionTip() {
  if (!tipButton) return
  const { left, right, width, top, bottom } = tipButton.getBoundingClientRect()
  if (bottom < 0 || top > innerHeight || left > innerWidth || right < 0) return hideTip()
  const x = left + (width - tip.offsetWidth) / 2
  tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x)) + "px"
  tip.style.top = (top > tip.offsetHeight + 12 ? top - 8 : bottom + tip.offsetHeight + 8) + "px"
}
document.addEventListener("pointerover", (e) => {
  const button = e.target.closest("[data-tip]")
  if (button && e.pointerType !== "touch" && !button.contains(e.relatedTarget)) showTip(button)
})
document.addEventListener("pointerout", (e) => {
  const button = e.target.closest("[data-tip]")
  if (button && !button.contains(e.relatedTarget)) hideTip()
})
document.addEventListener("focusin", (e) => {
  if (e.target.matches("[data-tip]:focus-visible")) showTip(e.target)
})
document.addEventListener("focusout", hideTip)
window.addEventListener("resize", positionTip)
window.addEventListener("scroll", positionTip, true)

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
 <span class="badge">${icon(target ? "clipboard-check" : isDemo ? "history" : "folder-open", 14)}${target ? t("Project", "研究项目") : isDemo ? t("Demo replay", "演示回放") : t("Local report", "本地报告")}</span></div>
 <div class="meta">${meta.map((m) => `<span>${m}</span>`).join("")}</div></div>
 <div class="actions">
 ${report?.insights ? button("ai", "sparkles", t("AI review", "AI 解读"), "ai") : ""}
 ${target ? (tab === "review" ? button("home", "clipboard-check", t("Edit brief", "编辑需求")) : button("review", "scan", t("Project summary", "项目摘要"))) : report.pdb || report.uniprot ? button("fromRun", "clipboard-check", t("Create project", "创建项目")) : ""}
 ${!target ? button("import", "upload", t("Open file", "打开文件")) : ""}
 ${button("export", "download", target ? (report || tab === "review" ? t("Save project", "保存项目") : t("Save brief", "保存需求")) : t("Export report", "导出报告"))}</div></section>`
}
function viewerPanel(structure = model, record = target) {
  const title = t("Structure viewer", "结构查看器")
  if (!structure && record?.uniprot) return proteinPanel(record)
  if (!structure)
    return `<section class="card placeholder">${icon("box", 40)}<h2>${title}</h2><p>${t("The imported report contains no coordinates.", "导入的报告不含结构坐标。")}</p>${report.pdb ? button("load-structure", "globe", t("Load from RCSB", "从 RCSB 载入") + " · " + report.pdb) : ""}</section>`
  return `<section class="card viewer" id="viewer">
 <canvas tabindex="0" aria-label="${t("Protein. Drag or use arrow keys to rotate.", "蛋白质结构，拖动或用方向键旋转。")}"></canvas>
 <div class="head float"><h2>${icon("box", 20)}${title}</h2><div class="actions">
 <label class="select"><select id="style" aria-label="${t("Display style", "显示方式")}"><option value="ribbon">${t("Ribbon", "丝带")}</option><option value="trace" ${style === "trace" ? "selected" : ""}>${t("Backbone", "主链")}</option></select>${icon("chevron-down", 15)}</label>
 ${ib("expand", "maximize", t("Expand viewer", "放大视图"))}</div></div>
 <div class="viewer-buttons">${ib("in", "plus", t("Zoom in", "放大"))}${ib("out", "minus", t("Zoom out", "缩小"))}${ib("reset", "rotate-ccw", t("Reset view", "重置视图"))}</div>
 <div class="viewer-bottom"><span class="chain"><span class="swatch"></span>${t("Chain", "链")} ${esc(structure.chain)}</span>
 ${structure.atoms.length ? button("ligand", "", `<span class="dot gold"></span>${t("Reference", "参照配体")} · STI`, "bare", `aria-pressed="${ligand}"`) : ""}
 ${record?.options && !report ? button("change-pdb", "layers", t("Other entries", "其他结构"), "bare") : `<span class="hint">${icon("move-3d", 16)}${t("Drag to rotate", "拖动旋转")}</span>`}</div>
 </section>`
}
function resetViewer() {
  viewerHandle?.dispose()
  viewerHandle = null
  document.body.classList.remove("expanded")
  $("#nav").inert = false
}
function mountViewer(structure = model) {
  if (!structure || !$("#viewer canvas")) return
  viewerHandle = viewer($("#viewer canvas"), structure)
  if (!ligand || style !== "ribbon") viewerHandle.set(style, ligand)
  $("#style").onchange = (e) => {
    style = e.target.value
    viewerHandle.set(style, ligand)
  }
}
// Inspect a structure without creating a project or replacing the workspace form.
function showPreview(record, structure = null) {
  cancelPending()
  $("#problem").textContent = ""
  resetViewer()
  previewRecord = record
  style = "ribbon"
  ligand = true
  const details = [
    structure && record.uniprot,
    structure?.method,
    structure?.resolution && structure.resolution + " Å",
  ].filter(Boolean)
  preview.innerHTML = `<div class="preview-heading">
    <div><h1 id="preview-title">${esc(record.pdb ? "PDB " + record.pdb : record.name)}</h1>
    ${details.length ? `<small>${esc(details.join(" · "))}</small>` : ""}</div>
    ${ib("close-preview", "x", t("Close viewer", "关闭查看器"))}
  </div>${viewerPanel(structure, record)}`
  if (!preview.open) preview.showModal()
  mountViewer(structure)
  preview.querySelector("canvas, select")?.focus({preventScroll:true})
}
function closePreview() {
  // A deferred dialog close event could cancel the next lookup.
  cancelPending()
  resetViewer()
  preview.close()
  previewRecord = null
  preview.replaceChildren()
}
preview.addEventListener("cancel", (event) => {
  event.preventDefault()
  closePreview()
})
function resultText() {
  const { search: s, review: r } = report
  if (!r)
    return [t("No review", "缺少复核"), t("Only search scores are available.", "仅有搜索阶段的评分。")]
  if (report.selected === report.baseline)
    return [t("Start retained", "保留起点"), t("No new candidate was selected.", "没有入选的新分子。")]
  if (!s.passed)
    return [t("Search threshold missed", "搜索未达标"), t("The initial comparison missed the cutoff.", "首次比较未达到改善阈值。")]
  if (!r.passed)
    return [
      t("Review failed", "复核未通过"),
      difference(s) > 0 && difference(r) < 0
        ? t("The score gain reversed on re-docking.", "重新对接后，评分改善发生反转。")
        : t("The repeat run missed the computational criteria.", "重复计算未达到预设标准。"),
    ]
  return [
    t("Review passed", "复核通过"),
    t("All recorded scores met the cutoff.", "所有记录的评分均达标。"),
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
    const c = i ? "var(--berry)" : "var(--accent)"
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
       return `<circle cx="${x}" cy="${h}" r="6" fill="currentColor" stroke="#fffaf4" stroke-width="2.5"/><text x="${x}" y="${yy}" text-anchor="middle" class="label" fill="currentColor">${value(score)}</text>`
     })
     .join("")}</g>`
  }
  return `<svg class="plot" viewBox="0 0 435 204" role="img" aria-label="${t("Docking scores in kcal/mol", "对接评分，单位 kcal/mol")}">
 ${Array.from({ length: n + 1 }, (_, i) => `<text x="34" y="${y(low + i * step) + 5}" text-anchor="end">${low + i * step}</text><path d="M48 ${y(low + i * step)}H432" stroke="#dfd5c8" stroke-dasharray="3 5"/>`).join("")}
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
  ) => `<button type="button" data-act="series" data-index="${index}" class="metric ${index ? "berry" : ""}" aria-pressed="true" ${s ? "" : "disabled"}>
  <span><i class="dash"></i>${index ? report.review?.trials ? t("Lowest repeat Δ", "最小复核 Δ") : t("Review Δ", "复核 Δ") : t("Search Δ", "搜索 Δ")}</span>
  <strong>${s ? delta(difference(s)) : "—"}</strong></button>`
  const passed = report.search.passed && report.review?.passed
  return `<section class="card score">
 <div class="head"><h2>${icon("chart-spline", 21)}${t("Docking scores", "对接评分")}${ib("scores", "info", t("How to read scores", "评分说明"))}</h2><span class="unit">kcal/mol</span></div>
 <div class="metrics">${metric(report.search, 0)}${metric(report.review, 1)}</div>
 ${plot()}
 <button data-act="scores" class="result ${passed ? "pass" : ""}">${icon(passed ? "circle-check" : "triangle-alert", 18)}<span><b>${status}</b>${detail}</span>${icon("chevron-right", 16)}</button>
 </section>`
}

const stageNumber = (index) => String(index + 1).padStart(2, "0")
const stageName = (index) => {
  const stage = stages[index]
  return stage ? t(stage.en, stage.zh) : t("Other tools", "其他工具")
}
const stageNote = (index) => {
  const stage = stages[index]
  return stage ? t(stage.note, stage.noteZh) : t("Unclassified in this report", "本报告中未分类")
}
const stageLabel = (index) =>
  index < 0 ? stageName(index) : `${stageNumber(index)} · ${stageName(index)}`

const sourceLabel = (id) =>
  papers[id]?.name ?? { all: t("All", "全部"), ligopt: "LigOpt", both: t("Both papers", "两篇共有") }[id]

function sourceBar(preview = false) {
  return `<div class="source-bar" role="group" aria-label="${t("Source", "来源")}">${sources
    .filter((id) => !preview || id !== "all")
    .map((id) => {
      const count = library.filter((tool) => fromSource(tool, id)).length
      return button(
        preview ? "gallery" : "source",
        "",
        `${sourceLabel(id)} <span>${count}</span>`,
        "source-option",
        `data-source="${id}" ${preview ? "" : `aria-pressed="${source === id}"`}`,
      )
    }).join("")}</div>`
}

const paperProviders = new Map([["PubMed", "pubmed"], ["Semantic Scholar", "semantic-scholar"]])
const localStudio = ["localhost", "127.0.0.1"].includes(location.hostname)

function toolStatus(item) {
  if (paperProviders.has(item.key)) return t("Citation lookup", "题录查询")
  if (!item.local) return t("Reference only", "仅供查阅")
  if (!report) return monitoredTools.includes(item.key) ? t("Local tool · replay only","本机工具 · 仅回放") : t("Report entry", "报告条目")
  const calls = report.calls.filter(c => c.tool === item.key)
  if (calls.some(c => !c.error)) return t("Returned in saved run", "归档中有成功返回")
  if (calls.length) return t("Failed in saved run", "归档调用失败")
  return report.available.includes(item.key) ? t("Unused in saved run", "归档中未调用") : t("Missing from saved run", "归档中未开放")
}

function paperForm(item) {
  if (!paperProviders.has(item.key)) return ""
  if (!localStudio)
    return `<p>${link(item.key==="pubmed"?"https://pubmed.ncbi.nlm.nih.gov/":"https://www.semanticscholar.org/",t("Search publications","检索文献"))}</p>`
  return `<form id="paper-lookup">
    <label class="field"><span>PMID</span><input name="pmid" inputmode="numeric" type="text" required maxlength="9" pattern="[1-9][0-9]{0,8}" placeholder="31452104"></label>
    <button class="primary" type="submit">${t("Look up", "查询")}</button>
    <small>${t("Only the PMID you enter is sent to", "只向以下服务发送所填的 PMID")} ${esc(item.en)}</small>
    <output aria-live="polite"></output></form>`
}

function bindPaperLookup(provider) {
  const form = $("#paper-lookup")
  if (!form) return
  const out = form.querySelector("output")
  form.onsubmit = async event => {
    event.preventDefault()
    const pmid = form.elements.pmid.value
    if (!/^[1-9][0-9]{0,8}$/.test(pmid)) return
    const submit = form.querySelector("button")
    submit.disabled = form.elements.pmid.disabled = true
    out.textContent = t("Looking up citation…", "正在查询题录…")
    try {
      const res = await fetch(`./api/paper/${provider}/${pmid}`, {
        headers: { "X-LigOpt-Paper": "1" }, signal: AbortSignal.timeout(16000),
      })
      if (res.status === 429) {
        out.textContent = t("Rate limit reached. Please try again later.", "服务暂时限流，请稍后重试。")
        return
      }
      const data = await res.json()
      if (res.status === 404 && data.error === "not_found") {
        out.textContent = t("No citation for this PMID.", "没有匹配这条 PMID 的题录。")
        return
      }
      if (!res.ok || data.provider !== provider || data.pmid !== pmid || !data.title ||
          !/^https:\/\/(pubmed\.ncbi\.nlm\.nih\.gov\/[0-9]+\/|www\.semanticscholar\.org\/paper\/[a-f0-9]{40})$/.test(data.url)) throw Error()
      out.innerHTML = link(data.url, esc(data.title)) + "<br>" +
        esc([data.journal, data.date, "PMID " + pmid].filter(Boolean).join(" · "))
    } catch {
      out.textContent = t("Lookup unavailable. Check the local Studio and the provider.", "查询暂不可用，请检查本机工作台及文献服务。")
    } finally {
      submit.disabled = form.elements.pmid.disabled = false
    }
  }
}

function referenceCard(item) {
  const labels = [
    ...(item.local ? ["LigOpt"] : []),
    toolStatus(item),
    ...item.refs.map((ref) => papers[ref.source].short),
  ]
  const ref = item.refs.find((ref) => ref.source === source)
  if (ref && ["optional", "background", "citation"].includes(ref.context))
    labels.push(t(...contexts[ref.context]))
  return button(
    "reference",
    "",
    `${picture(item.image)}<span><strong>${esc(zh ? item.zh : item.en)}</strong>
       <small>${labels.join(" · ")}</small></span>`,
    "reference-card",
    `data-key="${esc(item.key)}" aria-haspopup="dialog"`,
  )
}

function showReference(key) {
  const item = library.find((tool) => tool.key === key)
  const citations = item.refs.map(({ source, page, context }) => {
    const paper = papers[source]
    const [en, cn] = contexts[context]
    const title = `${paper.name} · ${t("p. " + page, "第 " + page + " 页")}`
    return `<li>${link(paper.url + "#page=" + page, title)}<span>${t(en, cn)}</span></li>`
  })
  if (item.key === "Hotspot consensus")
    citations.push(`<li>${link(papers.nvidia.url + "#page=27", t("Model profiles · p. 27", "模型配置 · 第 27 页"))}
      <span>${profiles.join(" · ")}</span></li>`)
  show(
    esc(zh ? item.zh : item.en),
    `<div class="tool-detail">${picture(item.image)}<div>
       <span class="badge">${stageLabel(item.stage)}</span> <span class="badge">${toolStatus(item)}</span>
       <p>${esc(zh ? item.explanation : item.description)}</p></div></div>
     ${paperForm(item)}
     ${item.local ? `<p class="sub">LigOpt · <code>${esc(item.key)}</code></p>` : ""}
     ${citations.length ? `<ul class="citations">${citations.join("")}</ul>
       <p class="sub">${item.local
         ? t("The papers refer to the underlying resource. The identifier above belongs to LigOpt.",
             "论文提到的是对应的资源，上方的调用标识属于 LigOpt。")
         : paperProviders.has(item.key) ? t("Citation lookups are separate from the run log.", "题录查询单独执行，不计入多轮任务调用。")
         : t("This entry is for reference only. Studio does not run this method.",
             "本条目供查阅，Studio 不执行这项方法。")}</p>` : ""}`,
  )
  if (paperProviders.has(item.key)) bindPaperLookup(paperProviders.get(item.key))
  showLocalToolStatus(key)
}

function showLocalToolStatus(key) {
  if (!monitoredTools.includes(key)) return
  const saved = report
  const panel = document.createElement("section")
  panel.className = "local-tool-status"
  const hosted = location.origin === "https://yyifan-onyen.github.io"
  panel.innerHTML = `
    <h3>${t("Tool access", "工具可用性")}</h3>
    <p>${t("This small-molecule tool belongs to the local LigOpt Harness. The web review can inspect its history. Protein binder editing and scoring are unavailable here.",
           "这是本地 LigOpt Harness 的小分子工具。网页可查看历史调用，无法用它编辑蛋白质或给蛋白结合物评分。")}</p>
    ${hosted ? `<div class="registry-check"><div aria-live="polite">
      <strong data-registry></strong><small data-checked></small></div>
      <button type="button" class="bare accent" data-refresh>${t("Refresh status","刷新状态")}</button></div>` : ""}
    <details><summary>${saved && saved!==demo ? t("Inspect saved calls", "检查归档调用") : t("Inspect ABL1 example calls", "检查 ABL1 示例调用")}</summary>
      <div data-archive></div>
    </details>`
  modal.append(panel)
  const details = panel.querySelector("details")
  const history = panel.querySelector("[data-archive]")
  details.ontoggle = async () => {
    if (!details.open || history.textContent) return
    history.textContent = t("Reading saved calls…", "正在读取历史记录…")
    try {
      const archive = saved || readReport(await (await fetch("./assets/example.json")).json())
      const lines = archive.calls.flatMap((call,i) => call.tool===key
        ? [`<li>#${i+1} · ${esc(call.tool)} · ${call.error?t("Failed","失败"):t("Returned","已返回")}</li>`] : [])
      history.innerHTML = `<small>${t("Replay only. No new calculation.","仅回放历史，未进行新计算。")}</small>` +
        (lines.length ? `<ul>${lines.join("")}</ul>` : `<p>${t("No recorded calls.","没有调用记录。")}</p>`)
    } catch {
      history.textContent = t("The saved calls could not be read.","无法读取历史记录。")
    }
  }
  if (!hosted) return
  const refresh = panel.querySelector("[data-refresh]")
  const status = panel.querySelector("[data-registry]")
  const detail = panel.querySelector("[data-checked]")
  let timer
  modal.addEventListener("close", () => clearTimeout(timer), {once:true})
  async function check() {
    clearTimeout(timer)
    refresh.disabled = true
    status.textContent = t("Checking the registry…", "正在读取状态…")
    detail.textContent = ""
    try {
      const data = await toolRegistry()
      const state = data.declared ? (data.declared[key]?t("Local definition found","本机已定义"):t("Local definition missing","本机未检测到定义"))
        : data.state==="stale"?t("Status expired","本机状态已过期"):t("No status received","尚未收到本机状态")
      const web = data.webTools.includes(key)?t("Listed by web service","网页服务已收录"):t("Web execution unavailable","网页不可执行")
      status.textContent = state+" · "+web
      detail.textContent = data.checkedAt ? t("Registry checked ","声明检查时间 ")+new Date(data.checkedAt).toLocaleString() : ""
    } catch {
      status.textContent = t("Local status unavailable","暂时无法获取本机状态")
    } finally {
      refresh.disabled = false
      if (modal.open && panel.isConnected) timer = setTimeout(check,60000)
    }
  }
  refresh.onclick = check
  check()
}

function libraryResults() {
  const matches = findEntries(query, filter, source, studyOnly)
  $(".library-page .total").textContent = matches.length
  if (!matches.length)
    return `<div class="library-empty"><p role="status">${t("No entries match these filters.", "没有符合当前筛选条件的条目。")}</p>
      ${button("gallery", "rotate-ccw", t("Clear filters", "清除筛选"))}</div>`
  return stages.map((_, stage) => {
    const entries = matches.filter((entry) => entry.stage === stage)
    if (!entries.length) return ""
    return `<section class="reference-group" data-group="${stage}" aria-labelledby="group-${stage}">
      <h2 id="group-${stage}"><span class="stage-index">${stageNumber(stage)}</span>
      ${stageName(stage)} <small>${entries.length}</small></h2>
      <div class="reference-grid">${entries.map(referenceCard).join("")}</div></section>`
  }).join("")
}

function updateLibraryURL() {
  const hash = "#tools" + (source === "all" ? "" : "/" + source)
  history.replaceState(null, "", location.pathname + location.search + hash)
}

function openLibrary(id = "all", stage = "all") {
  source = id
  studyOnly = false
  filter = stage
  query = ""
  mode = "library"
  navigate("tools")
  updateLibraryURL()
}

function toolGroups(items, preview = false) {
  const groups = groupTools(items.map((item) => item.key))
  return `<div class="stage-groups ${preview ? "overview-groups" : "catalog-groups"}">${groups
    .map(({ stage, keys }) => {
      const count = preview && library.filter((tool) => tool.stage === stage).length
      const note = preview ? t(count + " entries", count + " 项") : stageNote(stage)
      const caption = `<span class="stage-index" aria-hidden="true">${stage < 0 ? "+" : stageNumber(stage)}</span>
    <span class="stage-info"><strong>${stageName(stage)}</strong><small>${note}</small></span>`
      const title = preview
        ? button(
            "gallery",
            "",
            caption + icon("chevron-right", 15),
            "stage-link",
            `data-stage="${stage}" aria-label="${stageLabel(stage)} · ${note}"`,
          )
        : caption
      return `<section class="tool-group" data-group="${stage}" aria-labelledby="group-${stage}">
      <h3 id="group-${stage}">${title}</h3>
      <div class="group-images">${keys.map((key) => tile(key)).join("")}</div>
    </section>`
    })
    .join("")}</div>`
}

function picture(image) {
  return `<span class="art" aria-hidden="true" style="--col:${(image % 6) * 20}%;--row:${Math.floor(image / 6) * 50}%"></span>`
}
function tile(key, order = null, error = false) {
  const tool = toolInfo(key)
  const name = zh ? tool.zh : tool.en
  const label =
    order === null ? name : `${order}. ${name} · ${error ? t("Error", "错误") : t("Returned", "已返回")}`
  return `<button type="button" data-act="inspect" data-key="${esc(key)}" ${order === null ? "" : `data-order="${order}"`} class="tool ${error ? "error" : ""}" data-tip="${esc(label)}" aria-label="${esc(label)}" aria-haspopup="dialog">${picture(tool.image)}${order !== null ? `<i aria-hidden="true">${order}</i>` : ""}${error ? icon("circle-alert", 16) : ""}</button>`
}
function showTool(key, order) {
  const tool = toolInfo(key)
  const used = report?.calls.filter((c) => c.tool === key) || []
  const stage = stageLabel(tool.stage)
  const info = report
    ? [
        [t("Calls", "调用次数"), used.length],
        [t("Call errors", "调用报错"), used.filter((c) => c.error).length],
      ]
    : []
  if (order)
    info.unshift(
      [t("Call", "调用序号"), order],
      [
        t("Status", "返回状态"),
        report.calls[order - 1].error ? t("Error", "错误") : t("Returned", "已返回"),
      ],
    )
  show(
    esc(zh ? tool.zh : tool.en),
    `<div class="tool-detail">${picture(tool.image)}<div><span class="badge">${stage}</span>
 <p>${esc(zh ? tool.explanation : tool.description)}</p></div></div>
 ${report ? rows(info) : `<p class="sub">${t("This is a tool reference. Import a completed run to inspect recorded calls.", "这里展示工具说明。导入已完成的报告后，可查看实际调用记录。")}</p>`}
 ${used.length ? button("occurrences", "list-ordered", t("Show calls", "查看调用"), "primary", `data-key="${esc(key)}"`) : ""}`,
  )
  showLocalToolStatus(key)
}
function workflow() {
  return `<section class="card workflow">
 <div class="head"><h2>${icon("workflow", 20)}${t("Workflow", "工作流程")} <span class="divider">${report.calls.length} ${t("tool calls", "次工具调用")}</span></h2>
 ${button("trace", "list-ordered", t("View trace", "查看记录"), "bare accent")}</div>
 <div class="stages">${stages
   .map(({ image }, k) => {
     const calls = report.calls.filter((c) => toolInfo(c.tool).stage === k)
     const label = `${stageLabel(k)} · ${stageNote(k)} · ${calls.length} ${t(calls.length === 1 ? "tool call" : "tool calls", "次工具调用")}`
     return `<div class="stage-item"><button data-act="stage" data-stage="${k}" data-tip="${label}" aria-label="${label}">${picture(image)}${calls.some((c) => c.error) ? icon("circle-alert", 16) : ""}</button><span>${stageName(k)}</span><small>${stageNote(k)}</small></div>`
   })
   .join("")}</div>
 </section>`
}

function overview() {
  const { steps, dockings, evidence, calls, available } = report
  return `<div class="split">${viewerPanel()}${scorePanel()}</div>${funnelPanel(report, t)}${reviewTable(report, t)}${workflow()}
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
 <div class="head"><h2>${icon("library-big", 20)}${t("Assay evidence", "测定证据")}</h2></div>
 ${rows([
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
  const browsing = mode === "library"
  const total = browsing ? library.length : report.available.length
  return `<section class="${browsing ? "library-page" : "card pad page"}">
 <div class="head">${
   !browsing
     ? `<h2>${icon("workflow", 21)}${t("Tool trace", "工具记录")}</h2>
 <div class="seg">${button("timeline", "", t("Timeline", "时间线"), mode === "timeline" ? "chosen" : "")}${button("catalog", "", t("All tools", "全部工具"), mode === "catalog" ? "chosen" : "")}</div>`
     : `<h1>${t("Tool library", "工具库")} <span class="total" aria-live="polite">${total}</span></h1>
       ${report ? button("trace", "chevron-left", t("Tool trace", "工具记录"), "bare accent") : ""}`
 }</div>
 ${
   !browsing
     ? stats([
         [t("Enabled tools", "可用工具"), total],
         [t("Distinct tools used", "实际调用种类"), tally(report.calls.map((c) => c.tool))],
         [t("Calls", "调用次数"), report.calls.length],
         [t("Call errors", "调用报错"), report.calls.filter((c) => c.error).length],
       ])
     : `<p>${t(`${catalog.length} tools from saved reports, ${paperProviders.size} citation services and ${library.length - catalog.length - paperProviders.size} references. Open Ligand edits or Candidate scoring to inspect local declarations and saved calls.`,
         `${catalog.length} 个归档工具、${paperProviders.size} 个题录服务和 ${library.length - catalog.length - paperProviders.size} 个资料条目。点开“配体编辑”或“候选评分”可核对本机定义和历史调用。`)}</p>`
 }
 ${browsing ? sourceBar() : ""}
 <div class="filters"><label class="field">${icon("search")}<input type="search" id="query" aria-label="${t("Find a tool", "查找工具")}" placeholder="${t("Find a tool", "查找工具")}" value="${esc(query)}"></label>
 ${browsing ? `<label class="study-only"><input type="checkbox" id="study-only" ${studyOnly ? "checked" : ""}>
   ${t("Hide citations and optional tools", "隐藏仅引用和可选的条目")}</label>` : ""}
 <label class="select"><select id="filter" aria-label="${t("Workflow stage", "阶段")}"><option value="all">${t("All stages", "全部阶段")}</option>
 ${stages.map((_, i) => `<option value="${i}" ${filter === String(i) ? "selected" : ""}>${stageLabel(i)}</option>`).join("")}</select>${icon("chevron-down", 16)}</label></div>
 <div id="trace-table"></div>
 ${browsing ? "" : button("gallery", "library-big", t("Browse tool library", "浏览完整工具库"), "bare accent")}
 </section>`
}
function fillTrace() {
  hideTip()
  if (mode === "library") {
    $("#trace-table").innerHTML = libraryResults()
    return
  }
  const timeline = mode === "timeline"
  const items = timeline
    ? report.calls.map(({ tool, error }, i) => ({ key: tool, error, order: i + 1 }))
    : report.available.map((key) => ({ key }))
  const matches = items.filter(({ key }) => matchesTool(key, query, filter))
  const context =
    timeline && filter !== "all" ? `<p class="trace-note">${stageNote(Number(filter))}</p>` : ""
  const results = !matches.length
    ? `<p role="status">${t("No matching tools in this view.", "当前视图没有符合条件的工具。")}</p>`
    : timeline
      ? `<div class="tool-grid timeline">${matches.map((item) => tile(item.key, item.order, item.error)).join("")}</div>`
      : toolGroups(matches)
  $("#trace-table").innerHTML = context + results
}

const checks = () => [
  t("Target identity, species and construct confirmed", "已核对靶点、物种与构建体"),
  t("Receptor preparation reviewed", "已审核受体准备情况"),
  t("Binding region defined", "已明确结合区域"),
  t("Starting ligand available", "已有起始配体"),
  t("Constraints and success criteria agreed", "已商定约束和成功标准"),
]
const views = projectView({ t, esc, icon, button, picture, checks, rows })
function currentProject() {
  return makeProject(makeBrief(target, model?.chain, checks()), report, target.provenance)
}
function intake() {
  return views.intake(
    target,
    report,
    model || target.options ? viewerPanel() : views.reference(target),
    !!model,
  )
}
function count() {
  const n = target.checks.filter(Boolean).length
  $("#count").textContent = n + " / 5"
  $("#status").textContent =
    n === 5
      ? t("All five items self-reported", "五项均由用户确认")
      : t("Pending confirmations", "待确认事项") + " · " + (5 - n)
}
function bindProject() {
  research.bindProjectWorkflow(target, structureFiles.get(model))
  count()
  for (const [id, el] of Object.entries({
    notes: $("#notes"),
    criteria: $("#criteria"),
    constraints: $("#constraints"),
    sources: $("#sources"),
    decision: $("#decision"),
  })) {
    el.oninput = () => (target[id] = el.value)
  }
  $("#objective").onchange = (e) => {
    target.objective = e.target.value
    $("#training-fields").hidden = target.objective !== "training"
  }
  for (const key of ["rights", "examples"])
    $("#" + key).onchange = (e) => (target[key] = e.target.checked)
  document.querySelectorAll("[data-check]").forEach(
    (input) =>
      (input.onchange = () => {
        target.checks[+input.dataset.check] = input.checked
        count()
      }),
  )
  const file = $("#restore-file")
  if (file)
    file.onchange = (e) => {
      const source = e.target.files[0]
      if (source) loadStructure(null, source, true)
      e.target.value = ""
    }
}
function startQuestion() {
  const draft = research.projectDraft()
  if (!draft) return
  show(t("Start a project", "新建项目"), views.setup())
  $("#start-question").value = draft.notes
  const reference = ($("#ask")?.elements.target.value || "").trim().toUpperCase()
  if (idPattern.test(reference)) $("#start-id").value = reference
  $("#project-form").onsubmit = (e) => {
    e.preventDefault()
    const name = $("#project-name").value.trim(),
      notes = $("#start-question").value.trim(),
      id = $("#start-id").value.trim().toUpperCase()
    if (!notes || (id && !idPattern.test(id))) {
      $("#setup-error").textContent = t(
        "Enter a question. Leave the ID blank or use a PDB or UniProt identifier.",
        "请填写研究问题。编号可留空，或填写 PDB 或 UniProt 编号。",
      )
      return
    }
    target = {
      ...draft,
      name: name || id || t("Research brief", "研究需求"),
      notes,
      objective: "scope",
      checks: Array(5).fill(false),
      pdb: id.length === 4 ? id : null,
      uniprot: id.length > 4 ? id : null,
    }
    report = null
    model = null
    modal.close()
    navigate("home")
  }
}
function identify() {
  show(
    t("Add an identifier", "添加靶点编号"),
    `<form id="identifier-form" class="brief-form">
 <label class="form-label">${t("PDB or UniProt ID", "PDB 或 UniProt 编号")}<input id="manual-id" required maxlength="10" autocomplete="off"></label>
 <p class="sub">${t("Confirm the identifier against your source. It is used for matching only.", "请与原始记录核对编号。它只用于关联报告。")}</p>
 <div class="warn" id="id-error" role="alert"></div><button class="primary">${t("Save identifier", "保存编号")}</button></form>`,
  )
  $("#identifier-form").onsubmit = (e) => {
    e.preventDefault()
    const id = $("#manual-id").value.trim().toUpperCase()
    if (!idPattern.test(id) || (model?.code && id.length === 4 && id !== model.code.toUpperCase())) {
      $("#id-error").textContent = t(
        "Check the identifier and any PDB header in the source.",
        "请核对编号和文件的 PDB 头部信息。",
      )
      return
    }
    target[id.length === 4 ? "pdb" : "uniprot"] = id
    target.checks[0] = false
    modal.close()
    navigate("home")
  }
}
function projectFromRun() {
  if (!report || target) return
  target = {
    name: report.uniprot || report.pdb || t("Imported run", "导入记录"),
    pdb: report.pdb?.toUpperCase() || null,
    uniprot: report.uniprot,
    notes: "",
    checks: Array(5).fill(false),
    objective: "review",
    provenance: reportSource,
  }
  if (report === demo) {
    target.name = t("ABL1 example", "ABL1 示例")
    target.notes = t("Was the archived score improvement reproduced?", "归档中的评分改善是否能重复？")
    target.criteria = t(
      "Both runs must pass the recorded computational threshold.",
      "两轮计算都要通过报告中的计算阈值。",
    )
    target.sources = t("Bundled ABL1 demonstration", "内置 ABL1 示例")
  }
  navigate("home")
}
function detach() {
  if (!report || !target) return
  report = null
  demo = null
  reportSource = {}
  target.provenance = {}
  target.examples = false
  target.rights = false
  navigate("home")
}
function saveProject() {
  if (!target) return download(report, "ligopt-report.json")
  const current = currentProject()
  if (report || tab === "review") download(current, "ligopt-project.json")
  else download(current.brief, "ligopt-brief.json")
}
function importRun() {
  const linking = !!target
  if (linking && report) return
  const title = linking
    ? t("Link a completed run", "关联已有报告")
    : t("Open a project or run", "打开项目或报告")
  show(
    title,
    `<p>${linking ? t("Choose one or more run reports. The browser checks shared PDB and UniProt IDs. When several match, you choose the run.", "可选择一份或多份运行报告，浏览器按 PDB 和 UniProt 编号匹配。多份匹配时由你选择。") : t("Reopen a project, brief or run report. Files are read in this browser only.", "可打开已保存的项目、研究需求或运行报告。文件仅在浏览器中读取。")}</p>
 <label class="file">${icon("file-json", 22)}${t("Choose JSON file", "选择 JSON 文件")}<input id="json" type="file" ${linking ? "multiple" : ""} accept=".json,application/json"></label>
 <p class="warn" id="import-error" role="alert"></p><div id="matches"></div>
 <details><summary>${t("Local archive review", "本地归档审查")}</summary>
 <p class="sub">${t("With the companion LigOpt CLI, pair a saved brief with a completed archive.", "在本地 LigOpt 命令行关联项目需求和已完成的归档。")}</p>
 <pre>ligopt review-project ligopt-brief.json --run RUN_DIR --output project.json</pre>
 <p class="sub">${t("For a standalone run report", "单独导出报告")}</p><pre>ligopt export-report RUN_DIR --output report.json</pre>
 <a href="./assets/example.json" download="ligopt-example.json">${icon("download", 16)} ${t("Download sample report", "下载报告样例")}</a></details>`,
  )
  $("#json").onchange = async (e) => {
    const input = e.target,
      files = Array.from(input.files)
    if (!files.length) return
    input.value = ""
    input.disabled = true
    $("#import-error").textContent = ""
    $("#matches").replaceChildren()
    const active = () => modal.open && input.isConnected
    try {
      if (files.some((f) => f.size > 2000000)) throw Error("size")
      if (files.length > 25 || files.reduce((n, f) => n + f.size, 0) > 16000000) throw Error("batch")
      const records = await Promise.all(
        files.map(async (file) => ({ file, raw: JSON.parse(await file.text()) })),
      )
      if (!active()) return
      const { file, raw } = records[0]
      if (linking) {
        const options = matchingReports(target, records)
        const results = await Promise.all(
          options.map(async ({ parsed, file }) => ({
            parsed,
            name: file.name,
            digest: await fingerprint(file),
          })),
        )
        if (!active()) return
        const choose = (record) => {
          if (!active()) return
          report = record.parsed
          reportSource = { report: record.digest }
          target.provenance = reportSource
          modal.close()
          navigate("review")
        }
        if (results.length === 1) {
          choose(results[0])
          if (files.length > 1) toast(t("Linked the only matching report.", "已关联唯一匹配的报告。"))
          return
        }
        input.disabled = false
        const list = $("#matches")
        list.innerHTML =
          `<p>${t("Multiple reports match. Select the intended run.", "多份报告匹配，请选择要审查的运行。")}</p>` +
          results
            .map(
              ({ name, parsed: r, digest }) =>
                `<button type="button" class="match-option"><strong>${esc(name)}</strong><small>${esc([r.pdb, r.uniprot, r.method].filter(Boolean).join(" · "))} · ${t("Seed", "种子")} ${r.seed} · ${digest.slice(0, 12)}</small></button>`,
            )
            .join("")
        list
          .querySelectorAll("button")
          .forEach((button, i) => (button.onclick = () => choose(results[i])))
        list.querySelector("button").focus()
      } else if (raw?.format === "ligopt-design-1" || raw?.format === "ligopt-review-1") {
        const archive = raw.format === "ligopt-design-1" ? readDesign(raw) : null
        const parsed = archive ? archive.report : readReport(raw)
        let reference = null
        if (archive?.backbone) {
          try { reference = parsePDB(archive.backbone) } catch { /* The report is still readable. */ }
        }
        const digest = await fingerprint(file)
        if (active()) setReport(parsed, reference, { report: digest })
      } else {
        const project = readProject(raw)
        target = restoreTarget(project.brief, project.provenance)
        report = project.report
        reportSource = project.provenance
        model = null
        demo = null
        modal.close()
        navigate(raw.format === "ligopt-project-1" ? "review" : "home")
      }
    } catch (error) {
      if (modal.open && input.isConnected) {
        input.disabled = false
        const messages = {
          mismatch: t(
            "Conflicting target IDs. Your project is unchanged.",
            "靶点编号冲突，当前项目未变更。",
          ),
          no_match: t(
            "No shared PDB or UniProt ID. Add a matching identifier before linking.",
            "双方没有共同的 PDB 或 UniProt 编号。请先核对并补充编号。",
          ),
          need_report: t(
            "Link a run report here. Open a saved project from the home page.",
            "这里只能关联运行报告。请从首页打开已保存的项目。",
          ),
          batch: t(
            "Select at most 25 files totalling up to 16 MB.",
            "最多同时选择 25 个文件，总计不超过 16 MB。",
          ),
          size: t("Choose a file up to 2 MB.", "文件大小上限为 2 MB。"),
        }
        $("#import-error").textContent =
          messages[error.message] ||
          t(
            "Invalid file. Choose a valid LigOpt project, brief or run report.",
            "文件无效。请使用有效的 LigOpt 项目、需求或运行报告。",
          )
      }
    }
  }
}

function render() {
  research.dispose()
  hideTip()
  if (preview.open) closePreview()
  else resetViewer()
  top()
  const landing = blank() && tab === "home"
  document.body.classList.toggle("landing", landing)
  if (tab === "harness") {
    app.innerHTML = research.harnessPage()
    research.bindHarness(location.hash.split("/")[1])
    return
  }
  if (tab === "research") {
    app.innerHTML = research.page()
    research.bind(location.hash.split("/")[1])
    return
  }
  const content =
    tab === "review"
      ? views.review(currentProject())
      : tab === "tools"
        ? trace()
        : target
          ? intake()
          : report
            ? overview()
            : entry()
  app.innerHTML = (blank() ? "" : heading()) + content
  if (landing) bindEntry()
  if (tab === "home") mountViewer()
  if (tab === "tools") {
    fillTrace()
    $("#query").oninput = (e) => {
      query = e.target.value
      fillTrace()
    }
    if (mode === "library") {
      $("#study-only").onchange = (e) => {
        studyOnly = e.target.checked
        fillTrace()
      }
    }
    $("#filter").onchange = (e) => {
      filter = e.target.value
      fillTrace()
    }
  }
  if (target && tab === "home") bindProject()
}
function cancelPending() {
  request?.abort()
  request = null
}
function navigate(dest) {
  cancelPending()
  if ((dest !== "research" && location.hash.startsWith("#research/")) ||
      (dest !== "harness" && location.hash.startsWith("#harness")))
    history.replaceState(null, "", location.pathname + location.search)
  if (location.hash.startsWith("#tools") && (dest !== "tools" || mode !== "library"))
    history.replaceState(null, "", location.pathname + location.search)
  tab = dest
  render()
  window.scrollTo(0, 0)
}
function setReport(r, reference = null, source = {}) {
  reportSource = source
  report = r
  target = null
  model = reference
  draftID = ""
  style = "ribbon"
  ligand = true
  filter = "all"
  mode = "timeline"
  query = ""
  modal.close()
  navigate("home")
}
async function openExample() {
  cancelPending()
  const controller = (request = new AbortController())
  const problem = $("#problem")
  if (problem) problem.textContent = t("Opening the example…", "正在打开示例…")
  try {
    const [json, pdb] = await Promise.all(
      ["example.json", "1iep.pdb"].map(async (file) => {
        const r = await fetch("./assets/" + file, { signal: controller.signal })
        if (!r.ok) throw Error()
        return r.text()
      }),
    )
    if (request !== controller) return
    const sample = readReport(JSON.parse(json)),
      reference = parsePDB(pdb, true)
    if (sample.pdb !== reference.code) throw Error()
    demo = sample
    setReport(demo, reference)
  } catch {
    if (request !== controller) return
    if (problem) problem.textContent = ""
    toast(
      t(
        "The example is unavailable. You can still open your own files.",
        "暂时无法打开示例，仍可打开自己的文件。",
      ),
    )
  }
}
function resetWorkspace() {
  research.clearDraft()
  reportSource = {}
  draftID = ""
  report = null
  target = null
  model = null
  demo = null
  query = ""
  filter = "all"
  mode = "catalog"
  modal.close()
  navigate("home")
}
const unsavedBrief = () =>
  target &&
  (report ||
    target.notes ||
    target.criteria ||
    target.constraints ||
    target.sources ||
    target.decision ||
    target.examples ||
    target.rights ||
    target.checks.some(Boolean))
function newTarget() {
  if (unsavedBrief()) {
    show(
      t("Start a new project?", "开始新的项目？"),
      `<p>${t("Starting over clears this brief. Download a copy to keep your notes.", "开始新项目会清空当前需求。可先下载副本保留备注。")}</p>
    <div class="actions">${button("export", "download", t("Save a copy", "保存副本"))}${button("start", "plus", t("New project", "新项目"), "primary")}</div>`,
    )
    return
  }
  resetWorkspace()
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
    const metadata = { protein, organism: record.organism.scientificName, options }
    if (!target) {
      showPreview({
        name: record.genes?.[0]?.geneName?.value || accession,
        uniprot: accession,
        ...metadata,
      })
      return
    }
    Object.assign(target, metadata)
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
function proteinPanel(record) {
  const options = record.options
  return `<section class="card pad protein">
 <h2>${icon("dna", 22)}${t("Protein record", "蛋白记录")}</h2>
 <h3>${esc(record.protein)}</h3>
 ${rows([
   [t("Organism", "物种"), esc(record.organism)],
   ["UniProt", esc(record.uniprot)],
   [t("Linked PDB entries", "关联 PDB 记录"), options.length],
 ])}
 ${
   options.length
     ? `<p>${t("Choose a reference for visual inspection. The longest mapped chain in the first model is shown when chain information is available.", "请选择要查看的参照结构。有映射信息时显示首个模型中最长的匹配链。")}</p>
 <div class="line"><label class="select"><select id="linked" aria-label="${t("Linked PDB entries", "关联 PDB 记录")}">${options.map((o) => `<option value="${o.code}">${esc(o.label)}</option>`).join("")}</select>${icon("chevron-down", 16)}</label>${button("linked", "box", t("View structure", "查看结构"), "primary")}</div><p class="warn" id="${record === previewRecord ? "preview-problem" : "problem"}" role="status"></p>`
     : `<p>${t("No linked four-character PDB entries were returned.", "未返回关联的四位 PDB 编号。")}</p>`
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
  const problem = preview.open ? $("#preview-problem") : $("#problem")
  if (problem) problem.textContent = t("Reading structure…", "正在读取结构…")
  try {
    if (file && file.size > 10000000) throw Error()
    const hash = attach && file ? await fingerprint(file) : null
    if (request !== controller) return
    if (attach && file && target?.structure_sha256 !== hash) {
      problem.textContent = t(
        "This file differs from the original local structure.",
        "此文件与原始本地结构不一致。",
      )
      return
    }
    const loaded = parsePDB(
      file ? await file.text() : await fetchPDB(code, controller.signal),
      false,
      linked?.chains.length
        ? linked.chains
        : attach && target?.chain
          ? [target.chain === "–" ? " " : target.chain]
          : null,
    )
    if (request !== controller) return
    if (code && code !== loaded.code.toUpperCase()) throw Error()
    if (linked && report) {
      try {
        matchIdentity({ ...target, pdb: code }, report)
      } catch {
        problem.textContent = t(
          "That PDB ID conflicts with the linked report.",
          "所选 PDB 编号与关联报告冲突。",
        )
        return
      }
    }
    if (!attach && !target) {
      const name = file?.name.replace(/\.(pdb|ent)$/i, "").trim().slice(0, 80)
      showPreview({
        ...(linked ? previewRecord : {}),
        pdb: code,
        name: name || previewRecord?.name || t("Local structure", "本地结构"),
      }, loaded)
      return
    }
    model = loaded
    if (file) structureFiles.set(loaded, file)
    style = "ribbon"
    ligand = true
    if (linked) {
      target.chain = loaded.chain
      target.pdb = code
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
function showScores() {
  const { search, review, baseline, selected, threshold } = report
  if (review?.trials) return show(t("Score comparison", "评分对照"), reviewTable(report, t))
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
    `<h3>${t("Start with a question or a protein", "从研究问题或靶点开始")}</h3>
    <p>${t("Enter a research question. Add a structure, constraints or success criteria if helpful. Run workflow starts an evidence review. Save your brief to reopen it later.", "输入研究问题，按需添加结构、研究约束和成功标准。点击“运行工作流”开始核查证据。保存需求后可重新打开。")}</p>
    <p>${t("Enter a four-character PDB ID to open a public structure, or a UniProt accession to see the protein record and choose a linked structure. Lookups send the identifier to RCSB PDB or UniProt.", "输入四位 PDB 编号可查看公开结构，输入 UniProt 主编号可查看蛋白记录并选择关联结构。查询时会向相应的公开数据库发送编号。")}</p>
    <p>${t("Drop a .pdb or .ent file up to 10 MB. Drag to rotate the structure and scroll to zoom. Close the viewer to return to your question.", "可拖入不超过 10 MB 的 .pdb 或 .ent 文件。拖动可旋转结构，滚轮可缩放。关闭查看器即可返回原来的研究问题。")}</p>
    <h3>${t("Explore the tools", "浏览工具")}</h3>
    <p>${t("Filter by paper or workflow stage. Select a name to see its source and page. Open a completed report to inspect recorded calls and scores.", "工具库支持按论文来源和阶段筛选，点选名称可查看出处和页码。导入已完成的 LigOpt 报告可查看实际调用和评分。")}</p>
    <h3>${t("Optional example", "可选示例")}</h3>
    <p>${t("The ABL1 example replays an archived run and displays its original crystal reference. The submitted candidate has no experimental validation. The AI commentary was saved with the report.", "ABL1 示例回放归档记录，结构图展示原始晶体参照。提交候选尚未经过实验验证。AI 解读已随报告保存。")}</p>
    <p>${link("https://www.rcsb.org/structure/1IEP", "RCSB PDB · 1IEP")} · ${link("https://www.uniprot.org/uniprotkb/P00520", "UniProt · P00520")}</p>`,
  )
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
  question: startQuestion,
  review: () => navigate("review"),
  print: () => window.print(),
  fromRun: projectFromRun,
  detach,
  identify,
  restore: () => (target.pdb ? loadStructure(target.pdb, null, true) : lookupProtein(target.uniprot)),

  demo: openExample,
  start: resetWorkspace,
  inspect: (btn) => report ? showTool(btn.dataset.key, btn.dataset.order) : showReference(btn.dataset.key),
  reference: (btn) => showReference(btn.dataset.key),
  gallery: (btn) => openLibrary(btn.dataset.source, btn.dataset.stage),
  source: (btn) => {
    source = btn.dataset.source
    for (const option of document.querySelectorAll(".source-option"))
      option.setAttribute("aria-pressed", String(option === btn))
    updateLibraryURL()
    fillTrace()
  },
  occurrences: (btn) => {
    query = btn.dataset.key
    filter = "all"
    mode = "timeline"
    modal.close()
    navigate("tools")
  },
  new: newTarget,
  linked: () => {
    const entry = (previewRecord || target).options.find((o) => o.code === $("#linked").value)
    if (entry) loadStructure(entry.code, null, false, entry)
  },
  "close-preview": closePreview,
  "change-pdb": () => {
    if (previewRecord) return showPreview({ ...previewRecord, pdb: null })
    target.pdb = null
    target.chain = null
    target.checks.fill(false)
    model = null
    navigate("home")
  },
  import: importRun,
  help,
  ai: showAI,
  "load-structure": () => loadStructure(report.pdb.toUpperCase(), null, true),
  lang: () => {
    cancelPending()
    zh = !zh
    try {
      localStorage.setItem("ligopt-language", zh ? "zh" : "en")
    } catch {}
    render()
  },
  close: () => modal.close(),
  export: saveProject,
  home: () => openTab("home"),
  tools: () => openLibrary(),
  trace: () => openTab("tools"),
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
  if (e.key === "Escape") hideTip()
  if (e.key === "Escape" && document.body.classList.contains("expanded")) {
    e.preventDefault()
    expand()
  }
})
function followLibraryLink() {
  const key = location.hash.split("/")[2]
  if (monitoredTools.includes(key) && location.hash === "#tools/ligopt/"+key) {
    openLibrary("ligopt")
    showReference(key)
    return true
  }
  const match = /^#tools(?:\/([a-z]+))?$/.exec(location.hash)
  if (!match || (match[1] && !sources.includes(match[1]))) return false
  openLibrary(match[1])
  return true
}
window.addEventListener("hashchange", followLibraryLink)
modal.addEventListener("close", () => {
  if (!modal.open) modal.replaceChildren()
})
function followResearchLink() {
  if (/^#design(?:\/|$)/.test(location.hash)) {
    history.replaceState(null, "", location.pathname + location.search)
    openTab("home")
    return true
  }
  if (/^#harness(?:\/[0-9a-f]{32})?$/.test(location.hash)) {
    navigate("harness")
    return true
  }
  if (!location.hash && (tab === "harness" || tab === "research")) {
    navigate("home")
    return true
  }
  if (!/^#research\/(?:public|[0-9a-f]{32})$/.test(location.hash)) return false
  navigate("research")
  return true
}
window.addEventListener("hashchange", followResearchLink)
if (!followResearchLink() && !followLibraryLink()) render()
