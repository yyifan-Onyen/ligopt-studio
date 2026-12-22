import { readReport, difference } from "./report.js"
import { catalog, toolInfo } from "./tools.js"

// Read-only compatibility for saved results and research report previews.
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

export function funnelPanel(r, t) {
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
    ${f.rounds ? roundPanel(r, t) : ""}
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

const candidateLabel = id => `<b>${id}</b>`

function ancestry(f, id, t) {
  const lineage = [id]
  let info = t("Starting molecule", "起始分子")
  while (lineage[0] !== "c0000") {
    const row = f.rounds.find(r => r.picked.some(x => x.id === lineage[0]))
    const entry = row.picked.find(x => x.id === lineage[0])
    if (entry.id === id) info = t(`Generated in round ${entry.origin} · Docked in round ${row.number}`,
      `第 ${entry.origin} 轮生成 · 第 ${row.number} 轮对接`)
    lineage.unshift(entry.parent)
  }
  return `<div class="lineage">${lineage.map(x => candidateLabel(x)).join(" → ")}<small>${info}</small></div>`
}

function roundPanel(r, t) {
  const f = r.funnel
  const scores = new Map(f.shortlist.map(x => [x.id, x.score]))
  return `<div class="round-history">
    <div class="head"><h2>${t("Search rounds","多轮迭代")}</h2>
      <small>${t("Search seed","搜索种子") + " · " + r.seed}</small></div>
    <div class="round-grid">${f.rounds.map(row => {
      const backfill = row.picked.filter(x => x.origin < row.number).length
      const ok = row.picked.filter(x => scores.get(x.id) !== null)
      return `<section class="round-step"><div class="round-title"><strong>${t("Round","轮次")} ${row.number}</strong>
        <small>${row.picked.length} / ${f.dock_caps[row.number-1]} ${t("docked","对接名额已用")}</small></div>
        <div>${t("Parents","母体")} · ${row.parents.map(x => candidateLabel(x)).join(" + ")}</div>
        <div>${t(`${row.proposed} edits · ${row.eligible} newly eligible`, `提出 ${row.proposed} 个编辑 · 新增合规 ${row.eligible} 个`)}</div>
        <div>${t(`${row.picked.length - backfill} new · ${backfill} from earlier rounds`,`本轮新生成 ${row.picked.length-backfill} 个 · 早期补位 ${backfill} 个`)}</div>
        <div class="round-lead">${row.leader ? t("Best","本轮最优") + " " + candidateLabel(row.leader) +
          " · Δ " + delta(r.search.baseline - scores.get(row.leader)) : t("No eligible molecules left","没有可用候选")}</div>
        <details><summary>${t(`Scored molecules (${ok.length})`,`得分分子（${ok.length}）`)}</summary>
          ${ok.map(x => `<div>${candidateLabel(x.id)} · ${num(scores.get(x.id))} · ${t("from R","生成于第 ")}${x.origin}${t(""," 轮")}</div>`).join("")}
        </details></section>`
    }).join("")}</div>
    <small>${t("Δ = starting score − candidate score (kcal/mol). Unscored molecules from earlier rounds can fill open slots. All rounds compete together.",
      "Δ 为起点分数减去候选分数（kcal/mol）。有空位时从早期未对接分子中补位，所有轮次的得分分子共同参与决选。")}</small>
    <div class="round-choice"><b>${t("Final choice","最终选择")}</b>${ancestry(f, r.selected, t)}</div>
  </div>`
}
