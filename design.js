import { readReport, difference } from "./report.js"
import { catalog, toolInfo } from "./tools.js"
import { parsePDB, viewer } from "./viewer.js"

const identifier = /^[A-Z0-9]{2,10}$/
const jobKey = /^[0-9a-f]{32}$/
const valid = (ok) => {
  if (!ok) throw Error("invalid")
}
const finite = (n) => Number.isFinite(n) && Math.abs(n) < 1e5
const vector = (xyz) => Array.isArray(xyz) && xyz.length === 3 && xyz.every(finite)
const num = (n) => n.toFixed(3).replace("-", "−")
const delta = (n) => (n > 0 ? "+" : "") + num(n)

// V2000 coordinates are in the same frame as the prepared receptor.
export function pose(sdf) {
  valid(typeof sdf === "string" && sdf.length < 100000 && sdf.includes("M  END"))
  const lines = sdf.split(/\r?\n/), header = lines[3]
  valid(header.endsWith("V2000"))
  const n = Number(header.slice(0, 3)), m = Number(header.slice(3, 6))
  valid(Number.isInteger(n) && n > 0 && n <= 300 && Number.isInteger(m) && m > 0 && m <= 400)
  const coords = lines.slice(4, 4 + n).map((line) => {
    const xyz = [0, 10, 20].map((i) => parseFloat(line.slice(i, i + 10)))
    valid(vector(xyz))
    return line.slice(31, 34).trim() === "H" ? null : xyz
  })
  const atoms = coords.filter(Boolean), bonds = []
  for (const row of lines.slice(4 + n, 4 + n + m)) {
    const a = coords[Number(row.slice(0, 3)) - 1], b = coords[Number(row.slice(3, 6)) - 1]
    valid(a !== undefined && b !== undefined)
    if (a && b) bonds.push([a, b])
  }
  valid(atoms.length > 0 && bonds.length > 0)
  return { atoms, bonds }
}

export function readDesign(data) {
  valid(data.format === "ligopt-design-1")
  const report = readReport(data.report)
  const { source: s, candidates, total_dockings: total, review_dockings: repeat } = data
  valid(report.review && Array.isArray(candidates) && candidates.length > 0 && candidates.length <= 20)
  valid(["reference", "bound", "estimated", "library"].includes(s.site))
  valid(["reference", "screen", "train"].includes(s.seed_source) && Array.isArray(s.screen))
  valid(s.screen.length === (s.seed_source === "screen" ? 4 : 0))
  valid(vector(s.pocket.center) && vector(s.pocket.size) && s.pocket.size.every((n) => n > 0 && n <= 50))
  for (const starter of s.screen) {
    valid(typeof starter.smiles === "string" && starter.smiles.length <= 2000)
    valid(starter.status === "ok" ? finite(starter.score) : starter.status === "failed" && starter.score == null)
  }
  valid(s.input_sha256 == null || (typeof s.input_sha256 === "string" && /^[a-f0-9]{64}$/.test(s.input_sha256)))
  valid([s.name, s.source].every((x) => typeof x === "string" && x.length <= 80))
  valid(s.chain == null || (typeof s.chain === "string" && s.chain.length === 1))
  const loc = s.localization
  if (loc) {
    valid(s.site === "estimated" && loc.method === "peak6" && loc.alternative === "density9")
    valid(Array.isArray(loc.centers) && loc.centers.length >= 1 && loc.centers.length <= 3)
    valid(loc.centers.every(vector) && vector(loc.alternative_center))
    valid(s.pocket.center.every((n, i) => n === loc.centers[0][i]))
    const distance = Math.hypot(...s.pocket.center.map((n, i) => n - loc.alternative_center[i]))
    valid(finite(loc.separation) && Math.abs(loc.separation - distance) < 1e-6)
  }
  valid(repeat === (report.selected === report.baseline ? 1 : 2) * (report.review.trials?.length ?? 1))
  valid(total === report.dockings + repeat + s.screen.length + (report.funnel?.selection_dockings ?? 0))
  valid(typeof data.backbone === "string" && data.backbone.length < 500000)
  const ids = new Set()
  for (const c of candidates) {
    valid(typeof c.id === "string" && /^c[0-9]{4,8}$/.test(c.id) && !ids.has(c.id))
    ids.add(c.id)
    valid(typeof c.smiles === "string" && c.smiles.length <= 2000)
    valid([c.score, c.properties.mw, c.properties.qed, c.properties.logp].every(finite))
    pose(c.sdf)
  }
  for (const role of ["baseline", "selected"]) {
    valid(candidates.find((c) => c.id === report[role])?.score === report.search[role])
  }
  if (report.funnel) {
    const ok = report.funnel.shortlist.filter(x => x.score !== null)
    valid(report.funnel.proposed === data.proposals && candidates.length === ok.length + 1)
    const parents = new Map(report.funnel.rounds?.flatMap(r => r.picked.map(x => [x.id, x.parent])))
    valid(ok.every(x => candidates.some(c => c.id === x.id && c.score === x.score &&
      c.parent === (parents.get(x.id) ?? report.baseline))))
  }
  if (s.screen.length) {
    const best = s.screen.filter((x) => x.status === "ok").sort((a, b) => a.score - b.score)[0]
    valid(best && best.smiles === candidates.find((x) => x.id === report.baseline).smiles)
  }
  return { ...data, report, candidates: [...candidates].sort((a, b) => a.score - b.score) }
}

// Imported summaries are advisory. Derive every count from the validated run ledger.
export function coveragePanel(data, t, esc) {
  const { available, calls } = data.report
  const enabled = new Set(available)
  const used = new Set(calls.map(c => c.tool))
  const good = new Set(calls.filter(c => !c.error).map(c => c.tool))
  const registered = new Set([...catalog.map(c => c.key), ...enabled, ...used])
  const reasons = new Map([
    ["missing_reference", t("No matching snapshot", "无匹配快照")],
    ["missing_train_assays", t("No matching training records", "无匹配的训练集")],
    ["disabled", t("Disabled by configuration", "配置已关闭")],
    ["skipped", t("Skipped in snapshot", "快照未采集")],
    ["unavailable", t("Source unavailable", "来源不可用")],
  ])
  const rows = [...registered].map(key => {
    const item = toolInfo(key)
    const reason = reasons.get(data.tool_coverage?.unavailable?.[key])
    const stats = calls.filter(c => c.tool === key)
    const successes = stats.filter(c => !c.error).length
    const status = stats.length ? (successes === 0 ? t("Failed", "调用失败")
        : successes === stats.length ? t("Successful", "调用成功") : t("Partial success", "部分成功"))
      : enabled.has(key) ? t("Enabled, unused", "已开放，未调用")
      : reason || t("Not enabled", "未开放")
    return `<li><span>${esc(t(item.en, item.zh))}<code>${esc(key)}</code></span>
      <span class="${stats.length && !successes ? "coverage-error" : ""}">${status}${stats.length ? " · " + successes + "/" + stats.length : ""}</span></li>`
  })
  return `<details class="card pad design-coverage">
    <summary>${t("Tool usage", "工具使用情况")} · ${registered.size} ${t("listed", "种工具")} · ${enabled.size} ${t("enabled", "种已开放")} · ${used.size} ${t("called", "种已调用")} · ${good.size} ${t("succeeded", "种调用成功")}</summary>
    <p>${t("A tool counts as successful if at least one call succeeded. Each row shows successes divided by attempts.", "至少一次调用成功的工具计入成功种数。每行显示成功次数和总调用次数。")}</p>
    ${data.selection_review?.candidate_id === data.report.selected ? `<p>${t("The local policy selected the candidate before the read-only checks. These checks did not affect ranking.", "本地策略先选定候选，再执行只读核查。核查结果不参与排序。")}</p>` : ""}
    <ul>${rows.join("")}</ul></details>`
}

export function designView({ t, esc, icon, button, download, refresh, showReport, canShow }) {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname)
  const $ = (q) => document.querySelector(q)
  const steps = () => [
    ["resolve", t("Identify target", "识别靶点")],
    ["structure", t("Prepare receptor", "准备受体")],
    ["site", t("Locate pocket", "定位口袋")],
    ["screen", t("Screen starters", "筛选起始分子")],
    ["search", state.mode === "guided" ? t("Edit and dock", "逐步编辑与对接") : t("Dock starting molecule", "对接起始分子")],
    ...(state.mode === "iterative" ? [
      ["round_1", t("Round 1 · screen up to 8", "第 1 轮 · 最多对接 8 个候选")],
      ["round_2", t("Round 2 · screen up to 5", "第 2 轮 · 最多对接 5 个候选")],
      ["round_3", t("Round 3 · screen up to 3", "第 3 轮 · 最多对接 3 个候选")],
    ] : [
      ["pool", t("Generate and filter candidates", "批量生成、去重与约束筛选")],
      ["shortlist", t("Dock a diverse shortlist", "对接多样性短名单")],
    ]),
    ["selection", t("Compare finalists on a new seed", "更换种子比较决选分子")],
    ["review", t("Check three paired seeds", "三组配对复核")],
    ["report", t("Verify report", "核对报告")],
  ].filter(([key]) => state.mode !== "guided" || !["pool", "shortlist", "selection"].includes(key))
  const state = { id: "", file: null, mode: "wide", busy: false, job: null, result: null, selected: null,
    error: "", online: null, library: [], imported: false }
  let handle
  const problem = () => ({
    input: t("Check the identifier or try a full-atom, single-chain PDB file up to 10 MB.", "请核对编号，或改用不超过 10 MB 的单链全原子 PDB 文件。"),
    network: t("The structure service could not be reached. Try a local PDB file.", "暂时无法连接结构数据库，可改用本地 PDB 文件。"),
    lookup: t("Public record unavailable. Check the ID or use a local PDB.", "公开记录不可用。请检查编号或使用本地 PDB。"),
    chain: t("No matching protein chain with at least 20 residues.", "没有找到至少含 20 个残基的匹配蛋白链。"),
    ambiguous: t("Several proteins found. Use a UniProt accession or a single-chain PDB.", "发现多种蛋白。请使用 UniProt 主编号或单链 PDB 文件。"),
    backbone: t("A backbone trace is insufficient. Use a full-atom PDB with side chains.", "主链坐标不足以准备受体，请选择带侧链的全原子 PDB 文件。"),
    unlinked: t("No linked X-ray structure. Use a full-atom PDB file.", "没有关联的 X 射线结构，请使用全原子 PDB 文件。"),
    unusable: t("No linked structure passed preparation. Try a curated single-chain PDB.", "尝试的关联结构均未通过准备检查，请使用整理好的单链 PDB。"),
    preparation: t("Receptor preparation failed. Check missing atoms and the local receptor.log.", "受体准备失败，请检查缺失原子和本地 receptor.log。"),
    pocket: t("No suitable pocket found. Try a different structure of this protein.", "没有找到合适的口袋，请尝试该蛋白的其他结构。"),
    busy: t("Another job is running on this computer. Try again after it finishes.", "本机有另一个任务正在计算，请等它结束后再试。"),
    calculation: t("Calculation stopped. Check the run log on the local computer.", "计算已停止，请查看本机运行日志。"),
    missing: t("Job unavailable on this server. Open a saved design.json or start a new run.", "本机服务没有这项记录，请打开已保存的 design.json 或启动新任务。"),
    invalid: t("Choose a complete LigOpt design.json with coordinates and repeat scores.", "请选择含坐标和复核分数的完整 design.json 文件。"),
    connection: t("Lost the local connection. Check the Studio server and reconnect.", "与本地服务断开，请检查 Studio 服务后重连。"),
  })[state.error]

  async function connect() {
    if (state.online !== null || !local) return
    state.online = false
    try {
      const response = await fetch("./api/design", { signal: AbortSignal.timeout(4500) })
      if (!response.ok) return
      const info = await response.json()
      if (info.format !== "ligopt-studio-1") return
      state.library = info.library.filter((id) => identifier.test(id))
      state.online = true
      // A file picker can already be open even when files.length is still zero.
      // Keep the original input mounted while enabling the server-backed panel.
      const setup = $(".design .design-setup")
      if (setup && !state.busy && !state.result) {
        const content = document.createElement("template")
        content.innerHTML = form()
        setup.replaceWith(content.content.querySelector("#design-form"))
        $(".design .heading .badge")?.replaceWith(content.content.querySelector(".heading .badge"))
        bind()
      }
    } catch {}
  }

  function resetLink() {
    if (location.hash.startsWith("#design/")) history.replaceState(null, "", "#design")
    try { sessionStorage.removeItem("ligopt-job") } catch {}
  }

  function prepare(id, file) {
    if (state.busy) return
    resetLink()
    state.id = id || ""
    state.file = file || null
    state.error = ""
    state.job = state.result = null
  }

  function accept(data, imported) {
    const result = readDesign(data)
    if (imported) resetLink()
    state.result = result
    state.selected = result.report.selected
    state.imported = imported
    state.error = ""
    state.busy = false
  }

  let revision = 0
  async function poll(id) {
    const current = ++revision
    state.busy = true
    state.error = ""
    try {
      while (state.busy && current === revision) {
        const res = await fetch("./api/design/" + id, { signal: AbortSignal.timeout(10000) })
        if (current !== revision) return
        if (res.status === 404) {
          try { sessionStorage.removeItem("ligopt-job") } catch {}
          state.busy = false
          state.error = "missing"
          state.job = null
          return refresh()
        }
        if (!res.ok) throw Error()
        const job = await res.json()
        if (current !== revision) return
        valid(job.id === id)
        if (["funnel", "guided", "wide", "iterative"].includes(job.mode)) state.mode = job.mode
        state.job = job
        if (job.status === "completed") {
          accept(job.result, false)
        } else if (job.status === "failed") {
          state.error = job.reason
          state.busy = false
        } else valid(job.status === "running")
        refresh()
        if (state.busy) await new Promise((resolve) => setTimeout(resolve, 1400))
      }
    } catch {
      if (current !== revision) return
      state.busy = false
      state.error = "connection"
      refresh()
    }
  }

  async function start(event) {
    event.preventDefault()
    if (state.busy || !state.online) return
    const { file } = state
    state.id = state.id.trim().toUpperCase()
    if (file ? !/\.(pdb|ent)$/i.test(file.name) || file.size > 10000000 || !file.size : !identifier.test(state.id)) {
      state.error = "input"
      return refresh()
    }
    state.busy = true
    state.error = ""
    state.job = null
    const current = ++revision
    refresh()
    try {
      const res = await fetch("./api/design", {
        method: "POST",
        headers: { "Content-Type": file ? "application/octet-stream" : "application/json",
          "X-LigOpt-Design": "1", "X-LigOpt-Search": state.mode },
        body: file || JSON.stringify({ target: state.id }),
        signal: AbortSignal.timeout(20000),
      })
      if (current !== revision) return
      if (res.status === 409 || res.status === 400) {
        state.busy = false
        state.error = res.status === 409 ? "busy" : "input"
        return refresh()
      }
      const job = await res.json()
      if (current !== revision) return
      valid(res.ok && jobKey.test(job.id))
      state.job = job
      try { sessionStorage.setItem("ligopt-job", job.id) } catch {}
      if (location.hash === "#design") history.replaceState(null, "", "#design/" + job.id)
      await poll(job.id)
    } catch {
      if (current !== revision) return
      state.busy = false
      state.error = "connection"
      refresh()
    }
  }

  function progress() {
    const job = state.job
    const done = new Set(job?.stages || [])
    const items = steps().filter(([key]) => key !== "screen" || !job || done.has("screen") || !done.has("search"))
    const active = job?.stage || "resolve"
    return `<section class="design-flow card pad">
      <h2>${icon("workflow")}${t("Design workflow", "设计流程")}</h2>
      ${job && jobKey.test(job.id) && state.busy ? `<a class="bare accent" href="#research/${job.id}">${t("Live agent activity", "查看实时执行记录")} ↗</a>` : ""}
      <ol>${items.map(([key, label], i) => {
        const cls = (state.busy || state.error) && key === active ? (state.busy ? "current" : "stopped") : done.has(key) ? "done" : ""
        return `<li class="${cls}"><span>${cls === "done" ? icon("check", 16) : i + 1}</span>${label}</li>`
      }).join("")}</ol>
      <small>${t("Prepared tasks skip only the starter screen. Runs use a local rule-based policy and AutoDock Vina.", "已有起始配体的任务只跳过起点初筛。计算使用本地规则策略和 AutoDock Vina。")}</small>
    </section>`
  }

  function form() {
    const { id, file, error, job, online, busy } = state
    const active = steps().find(([key]) => key === job?.stage)?.[1]
    const issue = error ? `<p class="design-error" role="alert">${active ? active + " · " : ""}${problem()}</p>` : ""
    const offline = `<div class="design-setup">
      <h3>${t("Review an existing design", "查看已有设计")}</h3>
      <p>${t("Open a design file to explore structures, scores and repeat checks in your browser. The file stays on your device.", "打开设计文件，在浏览器内查看结构、评分和重复核查结果。文件不会上传。")}</p>
      <button type="button" class="bare accent" data-act="demo">${t("View the ABL1 report", "查看 ABL1 示例报告")}</button>
    </div>`
    return `<section class="heading"><div><h1>${t("Ligand design", "配体设计")}</h1>
      <p>${t("Compare saved poses and inspect the reported results.", "比较已保存的构象，核查报告中的计算结果。")}</p></div>
      <span class="badge">${icon(online ? "activity" : "folder-open", 15)}${online ? t("Local CPU", "本地 CPU") : t("File viewer", "文件查看")}</span></section>
    <div class="design-grid"><section class="card pad design-input">
      ${busy ? `<div class="design-wait" role="status">${icon("atom", 46)}<h2>${esc(file?.name || id)} · ${active || t("Starting", "正在启动")}</h2>
      <p>${t("Completed dockings", "已完成对接")} <strong>${Number(job?.dockings || 0)}</strong></p>
      <small>${t("Keep the local server running. You can return to this tab while the calculation continues.", "请保持本地服务运行。你可以切换页面，稍后回到设计页查看进度。")}</small></div>` : `
      ${online ? `<form id="design-form">
        <h2>${icon("target")}${t("Target protein", "靶蛋白")}</h2>
        <p>${t("Use a PDB ID, UniProt accession or local library name.", "输入 PDB 编号、UniProt 主编号或本地库中的靶点名称。")}</p>
        <div class="lookup">${icon("search")}<input aria-label="${t("Target protein", "靶蛋白")}" id="design-id" list="design-list" placeholder="1IEP · P00533 · CDK2" autocomplete="off" value="${esc(id)}" ${file ? "disabled" : ""}>
        <datalist id="design-list">${state.library.map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist></div>
        <div class="design-picks">${["1IEP","P00533","P24941", ...(state.library.includes("P53779") ? ["P53779"] : [])].map((v) => `<button type="button" data-pick="${v}">${v}</button>`).join("")}</div>
        ${file ? `<div class="design-path">${icon("file-up")}<span>${esc(file.name)}</span>${button("remove-file", "x", t("Clear", "移除"))}</div>` : `<label class="drop">${icon("folder-open")}${t("Or browse for a full-atom PDB", "或选择全原子 PDB 文件")}<small>≤ 10 MB</small><input id="design-file" type="file" accept=".pdb,.ent"></label>`}
        <p class="sub">${file ? t("Running saves a copy of this structure on the local server. No public lookup will be made.", "运行后本机服务会保存一份结构文件，不查询外部数据库。") : t("Public IDs may be sent to UniProt and RCSB.", "公开编号可能发送至 UniProt 和 RCSB。")}</p>
        <label class="design-mode">${t("Search strategy", "搜索策略")}
          <select id="design-mode">${[
            ["wide", t("Staged · up to 16 challengers", "分阶段筛选 · 最多 16 个候选")],
            ["iterative", t("Multi-round · 8 → 5 → 3", "多轮迭代 · 8 → 5 → 3")],
            ["funnel", t("Smaller shortlist · up to 8 challengers", "精简筛选 · 最多 8 个候选")],
            ["guided", t("Step by step · original policy", "逐步编辑 · 原策略")],
          ].map(([value, name]) => `<option value="${value}" ${value === state.mode ? "selected" : ""}>${name}</option>`).join("")}</select>
        </label>
        <p class="sub">${state.mode === "guided" ? t("Edit the current leader. Up to 5 search dockings, 15 total including starter screening and review.", "从当前最优分子逐步编辑。搜索最多 5 次对接，含初筛和复核最多 15 次。")
          : state.mode === "iterative" ? t("Experimental. Up to two parents per round. Dock up to 8, 5 and 3 new molecules. All rounds compete for 3 finalist slots. Up to 64 edits and 31 total dockings.", "试验模式。每轮最多选两个母体，依次最多对接 8、5、3 个候选。各轮共同竞争 3 个决选名额。最多提出 64 个编辑，含初筛和复核总计最多 31 次对接。")
          : t(`Up to 64 edits and 3 finalists. Keep the starting molecule if none qualify. At most ${state.mode === "wide" ? 31 : 23} dockings, including screening and three held-out repeats.`, `最多提出 64 个编辑方案，最多 3 个进入决选。没有分子达标时保留起点。含初筛和三次复核最多对接 ${state.mode === "wide" ? 31 : 23} 次。`)}</p>
        <button class="primary" type="submit">${icon("play")}${t("Run local design", "开始本地设计")}</button>
      </form>` : offline}
      ${issue}
      ${error === "connection" && job?.id ? button("retry-job", "refresh-cw", t("Reconnect", "重新连接")) : ""}
      <label class="design-open">${icon("file-json")}${t("Open a saved design.json", "打开已有 design.json")}<input id="design-open" type="file" accept=".json"></label>`}
      </section>${progress()}</div>`
  }


  function starterResults(source, start) {
    if (!source.screen.length) return ""
    return `<details class="starter-scores">
      <summary>${t("Starting molecule screen", "查看起始分子初筛")} · ${source.screen.length}</summary>
      <dl>${source.screen.map((row) => `<div>
        <dt><code>${esc(row.smiles)}</code> ${row.smiles === start.smiles ? `<b>${t("Start", "起点")}</b>` : ""}</dt>
        <dd>${row.status === "ok" ? num(row.score) + " kcal/mol" : t("Failed", "失败")}</dd>
      </div>`).join("")}</dl>
    </details>`
  }

  function siteEvidence(s) {
    if (s.site !== "estimated") return ""
    const loc = s.localization
    return `<div class="site-evidence">
      <strong>${t("Unverified pocket", "口袋位置尚未确认")}</strong>
      ${loc ? `<span>${t("Two geometric estimates differ by", "两种几何估计的中心相距")} ${loc.separation.toFixed(2)} Å</span>
      <small>${t("Only the original center was used. Agreement between estimators cannot verify binding.", "仅使用原方法的中心进行对接。两种估计即使接近，也不能证实结合位点。")}</small>
      <details><summary>${t("Compare proposed centers (Å)", "比较候选中心 (Å)")}</summary>
      <dl>${[...loc.centers, loc.alternative_center].map((point, i) => `<div><dt>${i === loc.centers.length ? t("Alternative", "对照方法") : t("Original", "原方法") + " " + (i+1)}</dt><dd>${point.map(v => v.toFixed(2)).join(" · ")}</dd></div>`).join("")}</dl></details>` : ""}
    </div>`
  }

  function results() {
    const { candidates, report: r, source: s, total_dockings: total, review_dockings: repeat } = state.result
    const c = candidates.find((x) => x.id === state.selected)
    const title = s.source === "PDB" && s.input_sha256
      ? t("Local protein", "本地蛋白") + " · " + s.input_sha256.slice(0, 8)
      : s.name
    const verdict = r.selected === r.baseline ? t("Starting molecule retained", "保留起始分子")
      : !r.search.passed ? t("Search threshold missed", "搜索未达标")
      : !r.review.passed ? t("Repeat threshold missed", "复核未达标")
      : r.review.trials ? t("All score checks passed", "全部评分达标") : t("Both calculations passed", "两次计算均达标")
    const site = {
      reference: t("Reference pose", "参考配体位置"),
      bound: t("Bound group · proposed", "按共晶组分推测"),
      estimated: t("Geometric estimate", "几何估计"),
      library: t("Library box", "库内预设口袋"),
    }[s.site]
    const seed = {
      reference: t("Reference ligand", "参考配体"), train: t("Library training molecule", "库内训练集分子"),
      screen: t("Top-scoring starter", "初筛得分最优分子"),
    }[s.seed_source]
    const f = r.funnel
    const label = (item) => item.id === r.baseline ? t("Start", "起点") : item.id === r.selected ? t("Selected", "入选") : f?.finalists.some(x => x.id === item.id) ? t("Finalist", "决选") : ""
    const vectorText = (arr) => arr.map((n) => n.toFixed(2)).join(" · ")
    return `<section class="heading">
      <div><div class="title"><h1>${esc(title)}${r.uniprot && !title.includes(r.uniprot) ? " · " + esc(r.uniprot) : ""}</h1>
      <span class="badge">${state.imported ? t("Saved design", "已存设计") : t("Run complete", "计算完成")}</span>
      ${s.site === "estimated" ? `<span class="badge">${t("Unverified pocket estimate", "估计口袋待核查")}</span>` : ""}
      ${!r.review.trials ? `<span class="badge">${t("Legacy single repeat", "历史单次复核")}</span>` : ""}</div>
      <div class="meta">${esc(s.source)} ${s.chain ? " · " + t("Chain", "链") + " " + esc(s.chain) : ""} · AutoDock Vina · ${t("Local rules", "本地规则策略")}</div></div>
      <div class="actions">${button("restart-design", "plus", t("New design", "新设计"))}
      ${button("design-report", "file-json", t("Export report", "导出报告"))}
      ${!state.imported ? button("save-design", "download", t("Save with structures", "保存含结构的结果"), "primary") : ""}</div>
    </section>
    <section class="design-verdict card pad">
      <div><strong>${verdict}</strong><small>${r.selected} · ${t("Required gain", "改善阈值")} ≥ ${num(r.threshold)} kcal/mol</small></div>
      ${[[r.search,t("Search gain", "搜索改善")],[r.review,r.review.trials ? t("Lowest repeat gain", "最小复核改善") : t("Repeat gain", "复核改善")]].map(([score, name]) =>
        `<div><small>${name} · kcal/mol</small><strong>${r.baseline === r.selected ? "—" : delta(difference(score))}</strong><small>${r.baseline === r.selected ? t("No new submission", "未提交新分子") : num(score.baseline) + " → " + num(score.selected)}</small></div>`).join("")}
      <div><small>${t("Total dockings", "总对接次数")}</small><strong>${total}</strong><small>${s.screen.length} + ${r.dockings} + ${f ? f.selection_dockings + " + " : ""}${repeat} · ${f ? t("screen / search / selection / repeat", "初筛 / 搜索 / 决选 / 复核") : t("screen / search / repeat", "初筛 / 搜索 / 复核")}</small></div>
    </section>
    ${coveragePanel(state.result, t, esc)}
    ${funnelPanel(r, t, true)}
    <div class="design-columns">
      <section class="card viewer design-viewer">
        <canvas tabindex="0" aria-label="${t("Docked pose. Drag to rotate.", "对接姿势，拖动旋转。")}"></canvas>
        <div class="head float"><h2>${icon("atom")}${t("Search pose", "搜索对接姿势")} · ${c.id}</h2>${button("pose-reset", "rotate-ccw", t("Reset", "重置"))}</div>
        <div class="viewer-bottom"><span class="chain"><span class="dot gold"></span>${c.id}</span>
          ${button("pose-save", "download", t("Download SDF", "下载 SDF"))}</div>
      </section>
      <section class="card pad design-rank"><div class="head"><h2>${icon("layers")}${t("Search scores", "搜索对接评分")}</h2><small>kcal/mol ↓</small></div>
        <div class="rank-list">${candidates.map((row) => `<button data-candidate="${row.id}" aria-pressed="${row === c}"><b>${row.id}</b><small>${label(row)}</small><strong>${num(row.score)}</strong>${icon("chevron-right",16)}</button>`).join("")}</div>
        ${f?.rounds ? ancestry(f, c.id, t, true) : ""}
        <div class="design-molecule"><span>${c.id} · MW ${c.properties.mw.toFixed(1)} · logP ${c.properties.logp.toFixed(2)} · QED ${c.properties.qed.toFixed(2)}</span><code>${esc(c.smiles)}</code></div>
      </section>
    </div>
    ${reviewTable(r, t)}
    <section class="card pad design-method">
      <div class="head"><h2>${icon("scan")}${t("Pocket and starting molecule", "口袋与起始分子")}</h2>
      ${canShow() ? button("inspect-report","chart-line",t("View run report", "查看运行报告"), "bare accent") : ""}</div>
      <dl>${[
        [t("Site", "位点"), site + (s.marker ? " · " + esc(s.marker) : "")],
        [t("Starting molecule", "起始分子"), seed],
        [t("Center (Å)", "中心 (Å)"), vectorText(s.pocket.center)],
        [t("Box (Å)", "盒子尺寸 (Å)"), vectorText(s.pocket.size)],
      ].map(([key, val]) => `<div><dt>${key}</dt><dd>${val}</dd></div>`).join("")}</dl>
      ${siteEvidence(s)}
      ${starterResults(s, candidates.find((x) => x.id === r.baseline))}
      ${s.seed_source === "screen" ? `<p>${t("The site is a hypothesis. Check the chain, omitted cofactors and pocket before interpreting the ranking.", "位点为推测结果。解读排名前，请检查所用蛋白链、移除的辅因子和口袋位置。")}</p>` : ""}
      <small>${t("All repeats use the same engine. Scores do not establish experimental binding.", "复核使用同一引擎。计算分数不能证明实验结合活性。")}</small>
    </section>`
  }

  function bind() {
    if (state.result) {
      const { result, selected } = state
      const c = result.candidates.find((x) => x.id === selected)
      try {
        const protein = parsePDB(result.backbone)
        handle = viewer($(".design-viewer canvas"), { ...protein, ...pose(c.sdf) })
      } catch {
        $(".design-viewer canvas").replaceWith(t("No backbone preview available.", "无法预览蛋白主链。"))
      }
      for (const btn of document.querySelectorAll("[data-candidate], [data-lineage]")) btn.onclick = () => {
        state.selected = btn.dataset.candidate ?? btn.dataset.lineage
        refresh()
        const picked = $(`[data-candidate="${state.selected}"]`)
        picked?.focus({ preventScroll: true })
        if (btn.dataset.lineage) {
          picked?.scrollIntoView({ block: "nearest" })
          $(".design-viewer").scrollIntoView({ block: "center" })
        }
      }
      $('[data-act="pose-reset"]').onclick = () => handle?.reset()
      $('[data-act="pose-save"]').onclick = () => {
        const a = document.createElement("a")
        a.href = URL.createObjectURL(new Blob([c.sdf], { type: "chemical/x-mdl-sdfile" }))
        a.download = c.id + ".sdf"
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      }
      $('[data-act="design-report"]').onclick = () => download(result.report, "report.json")
      if (canShow()) $('[data-act="inspect-report"]').onclick = () => showReport(result.report)
      if (!state.imported) $('[data-act="save-design"]').onclick = () => download(result, "design.json")
      $('[data-act="restart-design"]').onclick = () => {
        prepare("", null)
        refresh()
        window.scrollTo(0, 0)
      }
      return
    }
    if (state.busy) return
    const open = $("#design-open")
    open.onchange = async () => {
      const file = open.files[0]
      if (!file) return
      try {
        valid(file.size <= 5000000)
        const data = JSON.parse(await file.text())
        if (!open.isConnected) return
        accept(data, true)
      } catch { state.error = "invalid" }
      refresh()
    }
    if (!state.online) return
    const input = $("#design-id")
    input.oninput = () => { state.id = input.value }
    $("#design-mode").onchange = (e) => {
      state.mode = e.target.value
      refresh()
      $("#design-mode")?.focus({ preventScroll: true })
    }
    $("#design-form").onsubmit = start
    for (const btn of document.querySelectorAll("[data-pick]")) btn.onclick = () => {
      prepare(btn.dataset.pick, null)
      refresh()
    }
    if ($("#design-file")) $("#design-file").onchange = (e) => {
      const file = e.target.files[0]
      if (!file) return
      prepare("", file)
      refresh()
    }
    if (state.file) $('[data-act="remove-file"]').onclick = () => {
      prepare("", null)
      refresh()
    }
    const retry = $('[data-act="retry-job"]')
    if (retry) retry.onclick = () => poll(state.job.id)
  }

  function restore(key) {
    if (!local) return
    let id = key
    try { id ||= sessionStorage.getItem("ligopt-job") } catch {}
    if (id && jobKey.test(id)) {
      state.result = null
      state.job = { id }
      try { sessionStorage.setItem("ligopt-job", id) } catch {}
      poll(id)
    }
  }
  return {
    connect, prepare, restore, bind,
    open(data) {
      valid(!state.busy)
      accept(data, true)
    },
    page: () => `<div class="design">${state.result ? results() : form()}</div>`,
    dispose() { handle?.dispose(); handle = null },
  }
}

// Display the paired observations. Only the lowest paired gain feeds the legacy chart.
export function reviewTable(report, t) {
  const repeat = report.review
  if (!repeat?.trials) return ""
  const paired = repeat.trials
  const rows = [{ ...report.search, seed: report.seed, rmsd: repeat.search_rmsd }, ...paired]
  const gains = paired.map(difference).sort((a,b) => a-b)
  const met = paired.filter((x) => x.passed).length
  const changed = report.selected !== report.baseline
  const hasPose = repeat.search_rmsd !== null
  const unstable = changed && rows.some((x) => difference(x) < 0) && rows.some((x) => difference(x) > 0)
  return `<section class="paired-review card pad">
    <div class="head"><h2>${changed ? t("Paired docking checks","配对复核") : t("Starting molecule repeats","起点重复对接")}</h2>
    <span class="badge">${changed ? t(`${met} of 3 repeats met the cutoff`, `复核达标 ${met} / 3`) : t("Baseline retained","保留起点")}</span></div>
    <p ${changed ? "hidden" : ""}>${!changed ? t("Only the starting molecule was redocked. No new molecule was compared.", "仅对起始分子重复对接，没有新分子可供比较。") : ""}</p>
    <p ${!changed ? "hidden" : ""}>${t("Median repeat gain","复核改善中位数")} <b>${delta(gains[1])}</b> kcal/mol · ${t("Range","范围")} ${delta(gains[0])} — ${delta(gains[2])} kcal/mol</p>
    ${unstable ? `<div class="sensitivity">${t("The score ranking changes across seeds. The selected molecule did not consistently beat the starting molecule.","不同种子下分子排名发生反转，入选分子未能稳定优于起点。")}</div>` : ""}
    <div class="scroll" tabindex="0"><table><thead><tr>
      <th>${t("Run","轮次")}</th><th>${t("Run seed","任务种子")}</th>
      <th>${t("Start","起点")} · ${report.baseline} (kcal/mol)</th>
      ${changed ? `<th>${t("Selected","入选")} · ${report.selected}</th><th>Δ (kcal/mol)</th>` : ""}
      ${hasPose ? `<th>${t("Start RMSD (Å)","起点 RMSD (Å)")}</th>` : ""}
      ${changed ? `<th>${t("Threshold","评分阈值")}</th>` : ""}</tr></thead><tbody>
      ${rows.map((r,i) => `<tr><td>${i ? t("Repeat ", "复核 ") + i : t("Search","搜索")}</td>
      <td>${r.seed}</td><td>${num(r.baseline)}</td>
      ${changed ? `<td>${num(r.selected)}</td><td>${delta(difference(r))}</td>` : ""}
      ${hasPose ? `<td>${r.rmsd.toFixed(2)}</td>` : ""}
      ${changed ? `<td>${r.passed ? t("Met","达标") : t("Missed","未达标")}</td>` : ""}</tr>`).join("")}
    </tbody></table></div>
    <p class="sub" ${changed ? "" : "hidden"}>${t("The same molecule pair, box and scoring engine were used in every run. A score pass requires every selection and review comparison to clear the cutoff.","各轮固定分子对、对接盒和评分引擎。提交前各轮和提交后的三次复核均须达到阈值。")}
    ${t("Search effort","搜索强度")} ${repeat.exhaustiveness} · Δ ≥ ${num(report.threshold)} kcal/mol.</p>
    <small>${hasPose ? t("RMSD measures how far the starting molecule moved from the reference pose in the receptor frame. Large differences warrant checking the pose before interpreting scores.", "RMSD 衡量起始分子的对接姿势与参考构象在受体坐标系中的偏差。偏差较大时，请先复查姿势再解读分数。") : t("No reference pose for the starting molecule. Scores alone cannot confirm the site.", "起始分子没有参考构象，仅靠分数无法确认位点。")}</small>
  </section>`
}

export function funnelPanel(r, t, interactive = false) {
  const f = r.funnel
  if (!f) return ""
  const passed = r.selected !== r.baseline
  const ok = f.shortlist.filter(x => x.score !== null)
  const lost = f.shortlist.length - ok.length
  const stages = [
    [f.proposed,t("Edits","编辑方案")],
    [f.eligible,t("Unique & eligible","去重且合规")],
    [f.shortlist.length,t("Shortlist","入围对接")],
    [ok.length,t("Scored","对接成功")],
    [f.finalists.length,t("Finalists","进入决选")],
    [passed ? 1 : 0,t("New submission","提交新分子")],
  ]
  const reason = passed
    ? t(`${r.selected} cleared the search and finalist cutoffs. The three later repeats did not affect the choice.`,`${r.selected} 通过搜索和决选阈值。提交后的三次复核不参与选择。`)
    : !f.eligible ? t("No eligible new molecule. The starter was retained.", "没有合规的新分子，保留起点。")
    : f.finalists.length ? t("No finalist cleared the second cutoff. The starter was retained.", "决选中没有分子再次达标，保留起点。")
    : t("No shortlisted molecule cleared the search cutoff. The starter was retained.", "入围分子均未达到搜索阈值，保留起点。")
  return `<section class="candidate-flow card pad">
    <div class="head"><h2>${t("Candidate selection","候选筛选")}</h2>
      <small>${t("Starting molecule excluded from counts","各阶段数量均不含起始分子")}</small></div>
    <ol>${stages.map(([n,label]) => `<li><strong>${n}</strong><span>${label}</span></li>`).join("")}</ol>
    <p>${reason}</p>
    ${f.rounds ? roundPanel(r, t, interactive) : ""}
    <details class="funnel-details"><summary>${t("Inspect exclusions and finalist scores","查看淘汰原因与决选分数")}</summary>
    <p>${t(`${f.invalid} invalid edits · ${f.duplicates} duplicates · ${f.constraints} constraint failures · ${f.eligible - f.shortlist.length} outside the shortlist · ${lost} failed dockings`,`无效编辑 ${f.invalid} · 重复 ${f.duplicates} · 未通过约束 ${f.constraints} · 未入围 ${f.eligible - f.shortlist.length} · 对接失败 ${lost}`)}</p>
    <p>${t(`Across all parents, the shortlist covers ${f.sites} edit sites and ${f.fragments} fragment types. Diversity is a sampling criterion. Excluded molecules have no docking result.`,`按母体分别计数，入围分子覆盖 ${f.sites} 个编辑位置和 ${f.fragments} 种片段。多样性用于分配对接预算。未入围的分子没有对接分数。`)}</p>
    <p>${t(`At most ${f.finalist_cap} candidates meeting the search cutoff advance. Both gains must reach ${num(r.threshold)} kcal/mol. The larger minimum gain wins. Ties use the first gain, then the lower ID.`,`搜索达标后最多 ${f.finalist_cap} 个分子进入决选。搜索与决选改善都需达到 ${num(r.threshold)} kcal/mol，按两次中较低的改善值从高到低排序。同分时优先搜索改善较大者，再取编号较小者。`)}</p>
    ${f.finalists.length ? `<small>${t("Baseline scores by seed","各任务种子的起点分数")} · ${r.seed} / ${num(r.search.baseline)} · ${f.selection_seed} / ${num(f.selection_baseline)} kcal/mol</small>
    <div class="scroll" tabindex="0"><table><thead><tr><th>${t("ID","编号")}</th><th>${t("Search Δ","搜索 Δ")}</th><th>${t("Finalist Δ","决选 Δ")}</th><th>${t("Lower Δ","较低 Δ")}</th><th>${t("Decision","决定")}</th></tr></thead>
    <tbody>${f.finalists.map(x => {
      const a = r.search.baseline - ok.find(c => c.id === x.id).score
      const b = f.selection_baseline - x.score
      const status = x.id === r.selected ? t("Submitted","提交") : b < r.threshold ? t("Below cutoff","未达标") : t("Lower rank","排序靠后")
      return `<tr><td>${x.id}</td><td>${delta(a)}</td><td>${delta(b)}</td><td>${delta(Math.min(a,b))}</td><td>${status}</td></tr>`
    }).join("")}</tbody></table></div>` : ""}
    </details></section>`
}

const poseLink = (id, interactive) =>
  interactive ? `<button type="button" data-lineage="${id}">${id}</button>` : `<b>${id}</b>`

function ancestry(f, id, t, interactive) {
  const lineage = [id]
  let info = t("Starting molecule", "起始分子")
  while (lineage[0] !== "c0000") {
    const row = f.rounds.find(r => r.picked.some(x => x.id === lineage[0]))
    const entry = row.picked.find(x => x.id === lineage[0])
    if (entry.id === id) info = t(`Generated in round ${entry.origin} · Docked in round ${row.number}`,
      `第 ${entry.origin} 轮生成 · 第 ${row.number} 轮对接`)
    lineage.unshift(entry.parent)
  }
  return `<div class="lineage">${lineage.map(x => poseLink(x, interactive)).join(" → ")}<small>${info}</small></div>`
}

function roundPanel(r, t, interactive) {
  const f = r.funnel
  const scores = new Map(f.shortlist.map(x => [x.id, x.score]))
  return `<div class="round-history">
    <div class="head"><h2>${t("Search rounds","多轮迭代")}</h2>
      <small>${interactive ? t("Select an ID to view its pose","点击编号查看对接姿势") : t("Search seed","搜索种子") + " · " + r.seed}</small></div>
    <div class="round-grid">${f.rounds.map(row => {
      const backfill = row.picked.filter(x => x.origin < row.number).length
      const ok = row.picked.filter(x => scores.get(x.id) !== null)
      return `<section class="round-step"><div class="round-title"><strong>${t("Round","轮次")} ${row.number}</strong>
        <small>${row.picked.length} / ${f.dock_caps[row.number-1]} ${t("docked","对接名额已用")}</small></div>
        <div>${t("Parents","母体")} · ${row.parents.map(x => poseLink(x, interactive)).join(" + ")}</div>
        <div>${t(`${row.proposed} edits · ${row.eligible} newly eligible`, `提出 ${row.proposed} 个编辑 · 新增合规 ${row.eligible} 个`)}</div>
        <div>${t(`${row.picked.length - backfill} new · ${backfill} from earlier rounds`,`本轮新生成 ${row.picked.length-backfill} 个 · 早期补位 ${backfill} 个`)}</div>
        <div class="round-lead">${row.leader ? t("Best","本轮最优") + " " + poseLink(row.leader, interactive) +
          " · Δ " + delta(r.search.baseline - scores.get(row.leader)) : t("No eligible molecules left","没有可用候选")}</div>
        <details><summary>${t(`Scored molecules (${ok.length})`,`得分分子（${ok.length}）`)}</summary>
          ${ok.map(x => `<div>${poseLink(x.id, interactive)} · ${num(scores.get(x.id))} · ${t("from R","生成于第 ")}${x.origin}${t(""," 轮")}</div>`).join("")}
        </details></section>`
    }).join("")}</div>
    <small>${t("Δ = starting score − candidate score (kcal/mol). Unscored molecules from earlier rounds can fill open slots. All rounds compete together.",
      "Δ 为起点分数减去候选分数（kcal/mol）。有空位时从早期未对接分子中补位，所有轮次的得分分子共同参与决选。")}</small>
    <div class="round-choice"><b>${t("Final choice","最终选择")}</b>${ancestry(f, r.selected, t, interactive)}</div>
  </div>`
}
