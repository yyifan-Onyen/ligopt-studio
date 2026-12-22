import { cloudInput, submitReview, recentReviews, observeReview, stopReview, exportReview } from "./cloud.js"
import { parsePDB, viewer } from "./viewer.js"
import { pose, readDesign } from "./design.js"
import { toolInfo } from "./tools.js"

const validID = /^[a-f0-9]{32}$/
const api = "./api/research"
const local = ["localhost", "127.0.0.1"].includes(location.hostname)
const hosted = location.origin === "https://yyifan-onyen.github.io"
const purposes = {
  identity_lookup:"向 UniProt 或 RCSB 核对提交的公开编号。",
  archive_review:"核对原始记录、报告和重复评分是否一致。",
  snapshot_lookup:"核对快照中的记录编号和数据来源。",
  table_audit:"检查缺失值和不同划分中重复出现的编号。",
  structure_inventory:"统计 PDB 文件中的原子记录和链。",
  pubmed:"核对 PubMed 题录和 PMID。",
  "semantic-scholar":"核对 Semantic Scholar 返回的 PMID。",
}
const units = {
  browser:["Browser","浏览器"], identity_lookup:["Check public record","核对公开记录"],
  "review.started":["GPT-5.5 is planning checks","GPT-5.5 正在规划核查"],
  public_record_found:["The returned public record matches the identifier.","返回的公开记录与编号一致。"],
  no_shared_ids:["No shared ID found in the reported groups.","上报的分组统计未见跨组重复编号。"],
  public_pmid_required:["Enter a PMID under research materials.","请在研究材料中填写 PMID。"],
  provider_failed:["The database did not return a verified record.","数据库未返回可核实的记录。"],
  review_limit:["Review limit reached. Try later. Up to 2 per minute and 5 per UTC day per network, 30 total per day.","核查额度已用完，请稍后再试。每个来源每分钟 2 次、每天 5 次，全站每天 30 次，按 UTC 计。"],
  service_unavailable:["Review service unavailable. Please try later.","核查服务暂不可用，请稍后再试。"],
  invalid_request:["Check the public ID, PMID and question. Do not include credentials.","请核对公开编号、PMID 和问题。请勿填写密钥。"],
  review_failed:["The review could not finish. Please try later.","本次核查未完成，请稍后再试。"],
  client_stop:["You stopped watching. A request already sent may still finish.","你已停止接收。已提交的请求可能仍会完成。"],
  stream_lost:["The connection closed before the final report.","连接中断，未收到最终报告。"],
  understand:["Understand the question","理解问题"], plan:["Plan checks","规划核查"], report:["Report","报告"],
  review:["Review past results","复核历史结果"], dataset:["Check a dataset","审查数据集"], citation:["Look up a citation","查询题录"],
  identity:["Verify identity","核对身份"], evidence:["Assess evidence","评估证据"], scope:["Clarify scope","明确范围"],
  archive_review:["Verify saved results","核查历史结果"], snapshot_lookup:["Read archived records","查阅数据库快照"],
  table_audit:["Audit table and splits","检查表格与划分"], structure_inventory:["Inspect PDB file","检查结构文件"],
  pubmed:["PubMed citation","PubMed 题录"], "semantic-scholar":["Semantic Scholar citation","Semantic Scholar 题录"],
  user:["User","用户"], model:["Model","模型"], rule:["Rule","规则"], replay:["Archive","历史回放"], snapshot:["Snapshot","快照"],
  harness:["Protein Harness","Protein Harness"], tool:["Tool","工具"], unconfirmed:["No final result","尚无最终结果"],
  "agent.checking":["Checking model access","检查模型权限"], "agent.started":["Codex connected","Codex 已连接"],
  "agent.submitted":["Evidence cited","模型已引用证据"], "agent.completed":["Codex finished","Codex 已结束"],
  codex_model_unavailable:["The current ChatGPT login does not list this model. No substitute was used.","当前 ChatGPT 登录未提供该模型，未切换到其他模型。"],
  api_key_missing:["Project API key missing.","本机项目未配置 API Key。"],
  api_model_unavailable:["Could not verify API access to this model.","无法确认项目 API 对该模型的访问权限。"],
  api_access_denied:["API access denied.","API 拒绝访问。"],
  api_limit:["API rate or spending limit reached.","API 遇到限流或额度限制。"],
  codex_model_changed:["Stopped because the provider changed the model.","服务端改变了模型，任务已停止。"],
  codex_login_required:["Sign in to the local Codex CLI with ChatGPT.","请先在本机 Codex CLI 登录 ChatGPT。"],
  codex_not_installed:["Codex dependencies are unavailable.","本机未安装 Codex 依赖。"],
  codex_failed:["Could not complete the Codex request.","Codex 请求未完成。"],
  codex_timeout:["Codex timed out.","Codex 请求超时。"], codex_budget:["Tool limit reached.","已达到工具调用上限。"],
  codex_no_submission:["No verified evidence was submitted.","模型未提交可核实的证据。"],
  requested_check_missing:["The main check is still missing.","本次核查尚未覆盖主要问题。"],
  live:["Live","实时"], running:["Running","执行中"], completed:["Completed","已完成"], failed:["Failed","失败"],
  interrupted:["Interrupted","已中断"], cancelled:["Stopped","已停止"], needs_input:["Review needed","待补充"],
  "policy.decision":["Local policy decision","本地规则决策"],
  model_unavailable:["Local classifier unavailable. Used rules.","本机分类模型不可用，改用规则。"],
  server_restart:["Worker stopped before the task finished.","服务中断，任务未完成。"],
  user_stop:["Stopped by user.","用户已停止任务。"],
  "task.created":["Question received","收到问题"], "model.started":["Classifying locally","正在本机识别意图"],
  "model.completed":["Model classification","模型分类"], "model.failed":["Model unavailable","模型不可用"],
  "question.parsed":["Task and missing inputs","任务和信息缺口"], "plan.created":["Execution plan","执行计划"],
  "plan.revised":["Updated plan","计划调整"], "decision.recorded":["Decision","判断"], "feedback.recorded":["Review findings","核对发现"],
  "tool.started":["Started","开始"], "tool.completed":["Returned","已返回"], "tool.failed":["Failed","失败"],
  "stage.started":["Stage started","阶段开始"],
  checks_passed:["The saved search and repeat checks passed.","归档的搜索与重复评分检查均通过。"],
  checks_failed:["The saved scores did not meet every check.","归档评分未通过全部检查。"],
  baseline_retained:["The run retained the starting molecule.","该任务保留了起始分子。"],
  record_found:["The local snapshot contains this identifier.","本地快照有对应编号的记录。"],
  record_missing:["No matching local record. Check the identifier or supply an archive.","未找到对应快照，请核对编号或提供归档。"],
  file_inventoried:["Counted PDB atoms and chains. Structural quality was not evaluated.","已统计 PDB 原子和链，尚未评估结构质量。"],
  citation_found:["The returned citation matches the requested PMID.","题录编号与请求的 PMID 一致。"],
  overlap_detected:["An ID appears in more than one split.","发现跨数据划分重复的编号。"],
  ids_disjoint:["No shared ID detected across the supplied splits. Other leakage is still possible.","所提供的划分间未见重复编号，仍可能有其他泄漏。"],
  split_unverified:["Need an ID column and a split column to check overlap.","需要 ID 列和 split 列才能检查划分重叠。"],
  incomplete_table:["Some cells or split labels need review.","存在缺失值或无效划分。"],
  archive_missing:["Select a saved run for this review.","请为复核选择一份已有任务。"],
  choose_archive:["Multiple matching runs. Choose one under Materials.","有多条匹配记录，请在材料中选择一份。"],
  ambiguous_id:["Multiple identifiers found. Specify one target.","找到多个编号，请指定一个靶点。"],
  identity_conflict:["The ID and archive disagree. No link was made.","编号和归档不符，未关联。"],
  table_missing:["Attach a CSV table to check its contents.","请上传 CSV 表格以检查内容。"],
  identifier_missing:["Provide a record ID or PDB file.","请提供编号或 PDB 文件。"],
  experimental_evidence_required:["A computational record cannot establish experimental activity.","计算记录无法证明实验活性，需另行核实实验数据。"],
  pmid_required:["Enter a PMID and select a provider to request a citation.","如需查询题录，请填写 PMID 并选择文献服务。"],
  context_only:["Binder and ligand labels were recorded as context only.","Binder 和 Ligand 名称仅作为研究背景记录。"],
  scope_required:["Specify a record, archived result, citation or dataset to review.","请说明要核查的记录、历史结果、文献或数据集。"],
  constraints_for_review:["Review free-text constraints manually. Only offline restrictions are enforced automatically.","文字约束需人工核对，当前只自动执行离线限制。"],
  offline:["External lookup skipped under the offline restriction.","按离线要求跳过外部查询。"],
  rate_limited:["Provider rate limit reached. No citation was returned.","文献服务限流，未返回题录。"],
  not_found:["No matching citation.","无匹配题录。"], verification_failed:["The saved data failed verification.","归档数据校验失败。"],
  invalid_csv:["Invalid CSV or row limit exceeded.","CSV 格式有误或行数超限。"],
  invalid_pdb:["No readable atom records.","未读取到有效原子记录。"],
  review_missing:["The saved run lacks a repeat check.","归档缺少复核记录。"],
}

export function researchView({ t, esc, icon, download, open }) {
  const $ = s => document.querySelector(s)
  const label = k => Object.hasOwn(units,k) ? t(...units[k]) : String(k ?? "").replaceAll("_"," ")
  const actorLabel = actor => actor==="harness" && hosted && current!=="public" ? t("Review service","云端核查") : label(actor)
  const stamp = time => new Date(time).toLocaleTimeString([], {hour12:false})
  const json = value => `<pre>${esc(JSON.stringify(value,null,2))}</pre>`
  const button = (id,text,cls="bare") => `<button type="button" id="${id}" class="${cls}">${text}</button>`
  let pending = {}, stream, controller, handle, token = 0, current = "", info = null, preview
  let events = [], focus = null, timer, unsubscribe
  const dispose = () => {
    token++
    clearTimeout(timer)
    unsubscribe?.()
    unsubscribe=null
    stream?.close()
    controller?.abort()
    handle?.dispose()
    handle = null
  }
  function composer() {
    return `<div class="ask-wrap">
      <h1>${t("Ask a <em>research</em><br>question", "从<em>科研问题</em>开始")}</h1>
      <p>${hosted?t("Verify a protein ID, check a citation or audit a dataset.","核对蛋白编号、查阅文献题录，或检查数据集。"):t("Review a saved run, check a dataset or trace a source.", "核查历史结果、审查数据，或追溯资料来源。")}</p>
      <form id="ask" class="ask">
        <textarea name="question" aria-label="${t("Question","研究问题")}" placeholder="${t("What does the evidence support?", "你想了解什么？")}" rows="3" maxlength="2400" required></textarea>
        <details id="materials"><summary>${t("Add research materials","添加研究材料")}</summary>
          <div class="material-grid">
            <label class="full">${t("Local archive","本机归档")}<select name="archive"><option value="">${t("Auto-match a single ID","按编号唯一匹配")}</option></select></label>
            ${[["target",t("Target ID","靶点编号")],["binder","Binder"],["ligand","Ligand"],["pmid","PMID"]].map(([k,v])=>`<label>${v}<input name="${k}" maxlength="${k==="pmid"?9:k==="target"?80:120}"></label>`).join("")}
            <label class="full">${t("Citation service · sends only the PMID","题录服务 · 仅发送 PMID")}<select name="provider"><option value="">${t("No citation lookup","不查询题录")}</option><option value="pubmed">PubMed</option><option value="semantic-scholar">Semantic Scholar</option></select></label>
            <label>PDB / ENT<input type="file" name="structure" accept=".pdb,.ent"></label>
            <label>CSV<input type="file" name="table" accept=".csv"></label>
            <label class="full">${t("Constraints for review","研究约束")}<input name="constraints" maxlength="800"></label>
          </div>
          <small>${t("Files stay local. History stores the question, labels, checksums and summaries. Reattach files for a new check.", "文件留在本机。历史保留问题、名称、文件摘要和检查结果。重新检查时请再次选择附件。")}</small>
        </details>
        <div class="ask-controls">
          <div id="ask-model" hidden><strong>GPT-5.5</strong><small>${t("Metered API","API 按量计费")}</small></div>
          <button type="submit" class="primary" disabled>${icon("play",15)}${t("Start review","开始核查")}</button>
        </div>
        <small id="agent-note" hidden>${t("GPT-5.5 receives your question, constraints and check outcomes. Attachments stay local.","GPT-5.5 会收到问题、约束和核查结论。附件留在本机。")}</small>
        <div id="ask-error" role="status"></div>
      </form>
      <div class="ask-examples"><a href="#harness" id="show-harness">Protein Harness</a>${button("ask-example",t("Try a saved run","试用归档复核"))}${button("ask-identity",t("Check P00520","核对 P00520"))}${button("show-history",t("History","任务历史"))}</div>
      <div id="history-list" hidden></div>
      </div>`
  }
  function bindComposer() {
    const form = $("#ask"), fields = form.elements, submit = form.querySelector('[type="submit"]')
    const notify = msg => { if(form.isConnected) $("#ask-error").textContent=msg }
    fields.question.value = pending.question || ""
    for (const k of ["target","binder","ligand","constraints","provider","pmid"]) fields[k].value = pending[k] || ""
    $("#materials").open = !!pending.previous
    $("#ask-identity").onclick = () => { fields.question.value=t("Which organism does P00520 refer to?", "P00520 的物种和记录来源是什么？"); fields.question.focus() }
    $("#show-history").onclick=()=>{ $("#history-list").hidden=!$("#history-list").hidden }
    $("#ask-example").onclick=()=>{
      const r=info?.archives.find(x=>x.method==="iterative") || info?.archives[0]
      if(!r) return notify(t("No saved runs here yet.","暂无本机归档。"))
      fields.archive.value=r.id
      fields.target.value=r.uniprot||r.pdb||""
      fields.question.value=t("Did the archived results pass the repeat checks?","这份历史结果通过重复计算检查了吗？")
      $("#materials").open=true
      fields.question.focus()
    }
    const unavailable=()=>{
      if(!form.isConnected) return
      $("#materials").hidden=true
      $("#show-history").hidden=$("#ask-example").hidden=true
      $("#ask-model").hidden=$("#agent-note").hidden=true
      submit.textContent=t("Create a project","创建项目")
      submit.disabled=false
      notify(t("Open the local Protein Harness to run checks. This page only saves a project brief.","此页可整理项目问题。运行核查请打开本机 Protein Harness。"))
      form.onsubmit=e=>{
        e.preventDefault()
        document.querySelector('[data-act="question"]').click()
        $("#start-question").value=fields.question.value
      }
    }
    if(hosted) {
      fields.question.maxLength=1200
      fields.constraints.maxLength=400
      fields.target.maxLength=10
      fields.target.placeholder="P00520 / 1IEP"
      fields.pmid.placeholder="PubMed"
      for(const k of ["archive","binder","ligand","provider"]) {
        fields[k].disabled=true
        fields[k].closest("label").hidden=true
      }
      $("#materials small").textContent=t("Only counts leave this browser for CSV and PDB files. Public identifiers may be sent to UniProt, RCSB or PubMed. Session history stays in this tab.","CSV 和 PDB 只发送统计值。公开编号可能发送至 UniProt、RCSB 或 PubMed。核查历史仅保存在本标签页。")
      $("#ask-model").hidden=$("#agent-note").hidden=false
      $("#ask-model small").textContent=t("No API key needed","无需自备密钥")
      $("#agent-note").textContent=t("Questions and constraints go to GPT-5.5. Use public information only. Files stay in your browser.","问题和约束会发送给 GPT-5.5，请仅填写公开信息。附件原文留在浏览器。")
      $("#ask-example").textContent=t("View a saved review","查看核查回放")
      $("#ask-example").onclick=()=>{location.hash="#research/public"}
      $("#ask-identity").onclick=()=>{
        fields.question.value=t("Which organism does P00520 refer to?", "P00520 的物种和记录来源是什么？")
        fields.target.value=""
        fields.question.focus()
      }
      $("#history-list").innerHTML=recentReviews().map(r=>`<a href="#research/${esc(r.id)}"><span>${esc(r.question)}</span><small>${stamp(r.started)} · ${esc(label(r.status))}</small></a>`).join("")||t("No reviews in this tab.","本标签页暂无核查记录。")
      submit.disabled=false
    } else if (!local) { unavailable(); return }
    else fetch(api,{signal:AbortSignal.timeout(5000)}).then(r=>r.json()).then(data=>{
      if (!form.isConnected || data.format!=="ligopt-research-1") return unavailable()
      info=data
      const ready=data.harness?.model==="gpt-5.5" && data.harness.authentication?.includes("api_key")
      $("#ask-model").hidden=$("#agent-note").hidden=false
      if(!ready) notify(t("GPT-5.5 is unavailable. Check the local Harness configuration.","GPT-5.5 暂不可用，请检查本机 Harness 配置。"))
      for(const r of data.archives) {
        const name=[r.pdb,r.uniprot,r.method,r.id.slice(0,7)].filter(Boolean).join(" · ")
        fields.archive.add(new Option(name,r.id))
      }
      fields.archive.value=pending.archive || ""
      $("#history-list").innerHTML=data.history.map(r=>`<a href="#research/${esc(r.id)}"><span>${esc(r.question)}</span><small>${r.requested_model?esc(r.requested_model)+" · ":""}${stamp(r.started)} · ${esc(label(r.status))}</small></a>`).join("") || t("No recorded tasks.","暂无任务记录。")
      submit.disabled=!ready
    }).catch(unavailable)
    form.oninput=()=>{
      for (const k of ["question","archive","target","binder","ligand","constraints","provider","pmid"]) pending[k]=fields[k].value
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      if(submit.disabled) return
      const payload=Object.fromEntries(new FormData(form))
      payload.engine="codex_api"
      payload.previous=pending.previous||""
      submit.disabled=true
      notify("")
      try {
        for(const k of ["structure","table"]) {
          const file=fields[k].files[0]
          if(file && file.size>(k==="table"?2000000:10000000)) throw Error("size")
          payload[k]=file?await file.text():""
        }
        if(!form.isConnected) return
        if(hosted) {
          const input=cloudInput(payload)
          await submitReview(input,id=>{
            preview=payload.structure?{id,text:payload.structure}:null
            pending={}
            if(form.isConnected) open(id)
          })
          return
        }
        const res=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json","X-LigOpt-Research":"1"},body:JSON.stringify(payload)})
        if(!res.ok) throw Error()
        const {id}=await res.json()
        if(!validID.test(id)) throw Error()
        preview=payload.structure?{id,text:payload.structure}:null
        pending={}
        if(form.isConnected) open(id)
      } catch(err) {
        if(hosted && err.message!=="size") return notify(label(Object.hasOwn(units,err.message)?err.message:"review_failed"))
        notify(err.message==="size"?t("Limit CSV to 2 MB and PDB to 10 MB.","CSV 上限 2 MB，PDB 上限 10 MB。"):t("Could not start. Check the fields and local server.","无法启动，请核对输入和本机服务。"))
      } finally { submit.disabled=false }
    }
  }
  function page() {
    return `<section class="run-desk">
      <div class="run-heading"><div><small id="run-meta"></small><h1 id="run-question"></h1></div>
        <div class="actions">${button("ask-again",t("Follow up","补充问题"))}${button("get-log",t("Export trajectory","导出轨迹"),"dark")}${button("stop-review",t("Stop","停止"),"primary")}</div>
      </div>
      <div class="review-grid">
        <aside class="card"><h2>${icon("workflow")}${t("Workflow","工作流程")}</h2><ol id="run-plan"></ol><div id="review-sources"></div><div id="structure-panel"></div></aside>
        <section class="card"><h2>${icon("layers")}${t("Agent activity","执行动态")}<small id="stream-state" role="status"></small></h2>
          <div id="event-log"></div></section>
        <aside class="card"><h2>${icon("scan")}${t("Inspector","详情")}</h2><div id="inspect-event"></div></aside>
      </div>
      <section class="card" id="review-outcome" hidden></section>
    </section>`
  }
  function entryName(row) {
    const data=row.data
    if (row.event.startsWith("task.") && row.seq>1) return label(row.status)
    if (row.event==="stage.started") return label(row.stage)
    if (row.event==="policy.decision") return label(row.event)+" · "+label(data.decision)
    if (row.event==="decision.recorded") return label(data.verdict)
    if (row.event.startsWith("tool.")) {
      const name=Object.hasOwn(units,data.tool)?label(data.tool):t(toolInfo(data.tool).en,toolInfo(data.tool).zh)
      return name+" · "+label(row.event)
    }
    return label(row.event)
  }
  function inspector(row) {
    focus=row.seq
    for (const btn of document.querySelectorAll("[data-seq]")) btn.classList.toggle("selected",+btn.dataset.seq===row.seq)
    const data=row.data, value=data.observation
    const action=events.find(r=>r.seq===row.parent)
    const decision=events.find(r=>r.data.evidence===row.seq && r.event==="decision.recorded")
    const details=(name,body)=>`<h3>${name}</h3>${body}`
    const pairs = d => `<dl>${Object.entries(d).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(Array.isArray(v)?v.join(", "):v)}</dd></div>`).join("")}</dl>`
    let output=""
    if (data.tool) {
      const purpose = data.purpose || action?.data.purpose
      const ref = toolInfo(data.tool)
      const note = purpose ? t(purpose,purposes[data.tool] || purpose) :
        (data.projection ? t(ref.description,ref.explanation) : "")
      output+=`<code>${esc(data.tool)}</code>${note?`<p>${esc(note)}</p>`:""}`
    }
    if(value?.record) {
      output+=details(t("Database record","数据库记录"),pairs(value.record))
      output+=details(t("Source","资料来源"),pairs({source:value.source,retrieved_at:value.retrieved_at,
        url:value.provenance[0]?.url,sha256:value.snapshot_sha256||value.response_sha256}))
    } else if (value?.archive) {
      output+=pairs({selected:value.selected,baseline:value.baseline,method:value.method,
        source:value.source_actor,tools:value.used+" / "+value.enabled})
      if(value.rounds.length) output+=details(t("Candidate history","候选历史"), value.rounds.map(r=>
        `<details><summary>${t("Round","轮次")} ${r.number} · ${r.proposed} → ${r.picked.length}</summary>${json(r.picked)}</details>`).join(""))
      if(value.repeats.length) output+=details(t("Paired checks","配对复核"),pairs(Object.fromEntries(value.repeats.map(r=>[`Seed ${r.seed}`,`${r.baseline} → ${r.selected} · ${r.passed?t("pass","通过"):t("miss","未通过")}`]))))
      output+=`<a class="bare accent" href="#design/${esc(value.archive)}">${t("Open full saved result","查看完整历史结果")} ↗</a>`
    } else if (value) output+=details(t("Observation","观察结果"),json(value))
    if (action?.data.input) output+=details(t("Input","输入参数"),json(action.data.input))
    if (decision) output+=details(t("Decision","判断"),`<button class="bare accent" data-jump="${decision.seq}">#${decision.seq} ${esc(label(decision.data.verdict))}</button>`)
    if (row.parent) output+=`<button class="bare accent" data-jump="${row.parent}">← ${t("Source event","来源事件")} #${row.parent}</button>`
    $("#inspect-event").innerHTML=`<small>#${row.seq} · ${esc(actorLabel(row.actor))} · ${esc(label(row.origin))}</small>
      <h3>${esc(entryName(row))}</h3>${output}
      <details ${!value?"open":""}><summary>${t("Recorded event","原始事件")}</summary>${json(row)}</details>`
  }
  function drawStructure(info, uploaded) {
    const panel=$("#structure-panel")
    const draw=c=>{
      handle?.dispose()
      const canvas=panel.querySelector("canvas")
      const model=parsePDB(uploaded || info.backbone)
      handle=viewer(canvas,c?{...model,...pose(c.sdf)}:model)
    }
    try {
      panel.innerHTML=`<h3>${uploaded?t("Attached PDB","所附 PDB"):t("Saved structure","归档结构")}</h3>
        <canvas tabindex="0" aria-label="${t("Structure preview","结构预览")}"></canvas>
        ${info?`<select aria-label="${t("Saved candidate","历史候选")}">${info.candidates.map(c=>`<option value="${c.id}" ${c.id===info.report.selected?"selected":""}>${c.id} · ${c.score}</option>`).join("")}</select>`:""}`
      const select=panel.querySelector("select")
      if (select) {
        select.onchange=()=>draw(info.candidates.find(c=>c.id===select.value))
        select.onchange()
      } else draw()
    } catch { panel.textContent=t("No structure preview available.","暂无可用结构预览。") }
  }
  async function loadStructure(row,generation) {
    const id=row.data.observation?.archive
    if (preview?.id===current && row.data.tool==="structure_inventory") drawStructure(null,preview.text)
    if(!validID.test(id) || preview?.id===current) return
    try {
      const res=await fetch("./api/design/"+id,{signal:controller.signal})
      const result=readDesign((await res.json()).result)
      const value=row.data.observation
      if(result.report.selected!==value.selected || result.report.pdb!==value.pdb || result.report.uniprot!==value.uniprot) throw Error()
      if(generation===token) drawStructure(result)
    } catch { if(generation===token) $("#structure-panel").textContent=t("Structure unavailable.","结构不可用。") }
  }
  function verdict(finding) {
    const v = events[finding.evidence-1]?.data.observation
    const result = label(finding.verdict)
    if(!v) return result
    if(v.record) return [v.identifier,v.record.entry||v.record.title,v.record.organism].filter(Boolean).join(" · ")
    if(v.archive) {
      const title = [v.uniprot||v.pdb,v.selected].filter(Boolean).join(" · ")
      const passed = v.repeats.filter(r=>r.passed).length
      const counts = v.repeats.length && v.selected!==v.baseline ? t("Repeat checks","复核通过")+" "+passed+"/"+v.repeats.length : ""
      return [title,counts,result].filter(Boolean).join(" · ")
    }
    if(v.pmid) return ["PMID "+v.pmid,v.title,v.date].filter(Boolean).join(" · ")
    if(v.rows) return [v.rows+t(" rows"," 行"), v.missing_cells+t(" missing cells"," 个缺失单元格"),
      v.cross_split_ids==null?null:v.cross_split_ids+t(" shared IDs"," 个跨组编号"),result].filter(Boolean).join(" · ")
    if(v.atom_records) return [v.atom_records+t(" atom records"," 条原子记录"),(v.chain_count??v.chains?.length??0)+t(" chains"," 条链"),result].join(" · ")
    return result
  }
  function renderState() {
    const row=events.at(-1), first=events[0], last=row.status!=="running"
    const plan=events.findLast(r=>r.event==="plan.created"||r.event==="plan.revised")
    const visited=[...new Set(events.map(r=>r.stage))]
    const stages=plan?["understand","plan",...plan.data.steps,"report"]:visited
    $("#run-plan").innerHTML=stages.map(s=>{
      const failed=events.some(r=>r.stage===s && r.event==="tool.failed")
      const status=failed || (s===row.stage && ["failed","cancelled","interrupted"].includes(row.status)) ? "!" :
        row.stage===s && !last?"●":visited.includes(s)?"✓":"·"
      return `<li><b>${status}</b> ${esc(label(s))}</li>`
    }).join("")
    $("#run-question").textContent=first.data.question
    const mode=first.data.requested_model ? t("Requested ","指定模型 ")+first.data.requested_model :
      events.find(r=>r.event==="model.completed")?.data.name || label("rule")
    $("#run-meta").textContent=[current.slice(0,8),mode,stamp(first.time),label(row.status)].join(" · ")
    $("#stop-review").hidden=!!first.data.workflow || last
    $("#ask-again").hidden=!last
    const sources=new Set(events.filter(r=>r.event.startsWith("tool.")).map(r=>r.origin))
    $("#review-sources").innerHTML=`<small>${[...sources].map(x=>esc(label(x))).join(" · ")}</small>`
    const agent=events.find(r=>r.event==="agent.completed")?.data
    if(agent) {
      const auth=events.find(r=>r.event==="agent.started")?.data.authentication
      $("#review-sources").innerHTML+=`<h3>${esc(agent.model)} · ${auth==="api_key"?"API":"ChatGPT"}</h3>
        <small>${esc(agent.calls)} ${t("MCP calls including plan and submission","次 MCP 调用，含规划和提交")}</small>
        ${agent.usage?.input_tokens!=null?`<br><small>${t("Tokens in / out","输入 / 输出 token")} · ${esc(agent.usage.input_tokens)} / ${esc(agent.usage.output_tokens)}</small>`:""}`
    }
    const cloudPlan=plan?.data.resolved_model
    if(cloudPlan) $("#review-sources").innerHTML+=`<h3>GPT-5.5</h3><small>${esc(cloudPlan)} · ${t("Model plan","模型规划")}</small>`
    if (!last) return
    const panel=$("#review-outcome")
    panel.hidden=false
    const findings=row.data.findings||[], gaps=row.data.gaps||[]
    panel.innerHTML=`<h2>${t("Final report","最终报告")} · ${esc(label(row.status))}</h2>
      ${findings.map(f=>`<p>${esc(verdict(f))} <button class="bare accent" data-jump="${f.evidence}">${t("Evidence","证据")} #${f.evidence}</button></p>`).join("")}
      ${gaps.filter(g=>!findings.some(f=>f.verdict===g)).map(g=>`<p>${esc(label(g))}</p>`).join("")}
      ${row.data.reason?`<p>${esc(label(row.data.reason))}</p>`:""}
      ${first.data.workflow && row.status==="completed"?`<a href="#design/${current}">${t("View design","查看设计结果")}</a>`:""}
      <small>${t("This review establishes neither experimental activity nor permission to train.", "本次核查不提供实验活性证明或训练授权。")}</small>`
  }
  function append(row,generation) {
    if (row.seq<=events.length) return
    if (row.seq!==events.length+1 || row.run_id!==current) throw Error()
    events.push(row)
    const body=$("#event-log")
    const stick=body.scrollHeight-body.scrollTop-body.clientHeight<50
    const detail=row.data.objective || row.data.reason
    const item=document.createElement("div")
    item.className="activity-item"
    item.innerHTML=`<button class="bare" data-seq="${row.seq}"><small>#${row.seq} · ${stamp(row.time)} · ${esc(actorLabel(row.actor))}${row.origin!=="live"?" · "+esc(label(row.origin)):""}</small>
      <strong>${esc(entryName(row))}${detail?" · "+esc(label(detail)):""}</strong></button>
      ${row.event.startsWith("tool.")?`<details><summary>${esc(row.data.tool)}${row.data.elapsed_ms!=null?" · "+row.data.elapsed_ms+" ms":""}</summary>${json(row.data)}</details>`:""}`
    body.append(item)
    if(stick && !focus) body.scrollTop=body.scrollHeight
    if(row.event==="tool.completed") loadStructure(row,generation)
  }
  function bind(id) {
    current=id
    const generation=token
    focus=null
    events=[]
    controller=new AbortController()
    const status=$("#stream-state")
    const sample=id==="public"
    if(!local && !hosted && !sample) {
      status.textContent=t("This review is unavailable here.","此处无法访问该任务。")
      for(const el of document.querySelectorAll(".run-heading .actions button")) el.hidden=true
      return
    }
    status.textContent=t("Connecting","连接中")
    $("#stop-review").hidden=$("#ask-again").hidden=true
    $(".run-desk").onclick=e=>{
      const btn=e.target.closest("[data-seq],[data-jump]")
      if(!btn) return
      const n=Number(btn.dataset.seq||btn.dataset.jump)
      inspector(events[n-1])
      if(btn.dataset.jump) $(`[data-seq="${n}"]`).scrollIntoView({block:"nearest"})
      if(innerWidth<880) $("#inspect-event").scrollIntoView({block:"start"})
    }
    $("#get-log").onclick=async()=>{
      if(hosted && !sample) return download(exportReview(id),"ligopt-review-"+id.slice(0,8)+".json")
      const r=await fetch(api+"/"+id+"/export")
      if(!r.ok) {status.textContent=t("Export failed","导出失败");return}
      download(await r.json(),"trajectory-"+id.slice(0,8)+".json")
    }
    $("#stop-review").onclick=async()=>{
      if(hosted) return stopReview(id)
      await fetch(api+"/"+id+"/cancel",{method:"POST",headers:{"X-LigOpt-Research":"1"}})
    }
    $("#ask-again").onclick=()=>{
      const d=events[0].data
      pending={...d,previous:sample?"":id,question:d.question,archive:d.workflow?id:d.archive,provider:""}
      open("")
    }
    const paint=()=>{
      if (!events.length) return
      renderState()
      const auto=events.findLast(r=>r.event==="tool.completed"&&r.data.observation?.record) ||
        events.findLast(r=>r.event==="tool.completed") || events.at(-1)
      const selected=focus
      inspector(selected?events[selected-1]:auto)
      focus=selected
    }
    async function connect() {
      if(sample) {
        const res=await fetch("./assets/public-review.json",{signal:controller.signal})
        const data=await res.json()
        if(generation!==token) return
        if(data.format!=="ligopt-public-review-1" || data.run.status!=="completed") throw Error()
        data.events.forEach(row=>append(row,generation))
        paint()
        $("#event-log").scrollTop=0
        $("#get-log").onclick=()=>download(data,"ligopt-public-review.json")
        status.textContent=t("Saved replay","历史回放")
        return
      }
      if(hosted) {
        $("#stop-review").textContent=t("Stop receiving","停止接收")
        unsubscribe=observeReview(id,(rows,state)=>{
          if(generation!==token) return
          rows.slice(events.length).forEach(row=>append(row,generation))
          paint()
          status.textContent=state==="replay"?t("Saved replay","历史回放"):state==="done"?t("Stream complete","事件已同步"):label(state)
          if(state==="replay") $("#event-log").scrollTop=0
          if(state==="interrupted") $("#stop-review").hidden=true
        })
        return
      }
      const res=await fetch(api+"/"+id,{signal:controller.signal})
      if(!res.ok) throw Error()
      const data=await res.json()
      if(generation!==token) return
      data.events.forEach(row=>append(row,generation))
      paint()
      if(data.run.status!=="running") {
        status.textContent=t("Saved replay","历史回放")
        $("#event-log").scrollTop=0
        return
      }
      stream=new EventSource(api+"/"+id+"/events?after="+events.length)
      stream.onopen=()=>{status.textContent=t("Live","实时")}
      stream.onmessage=e=>{
        if(generation!==token) return
        append(JSON.parse(e.data),generation)
        paint()
      }
      stream.addEventListener("end",()=>{
        if(generation!==token) return
        stream.close()
        if (!focus && events.length < 30) $("#event-log").scrollTop=0
        status.textContent=t("Stream complete","事件已同步")
      })
      stream.onerror=()=>{status.textContent=t("Reconnecting","重连中")}
    }
    connect().catch(()=>{
      if(generation!==token) return
      $("#get-log").hidden=true
      status.textContent=hosted?t("This review is unavailable in this tab.","当前标签页没有这次核查记录。"):t("Task unavailable or failed integrity check","任务不可用或未通过完整性检查")
    })
  }
  function harnessPage() {
    return `<section class="run-desk harness-desk">
      <div class="run-heading"><div><small id="harness-state" role="status"></small><h1>Protein Harness</h1></div>
        <div class="actions">
        <label class="bare accent" for="read-trace" tabindex="0">${t("Open saved trace","打开轨迹摘要")}</label>
        <input type="file" id="read-trace" accept=".json" hidden>
        ${button("save-trace",t("Export summary","导出摘要"),"dark")}
        <button class="primary" data-act="home">${t("Workspace","工作台")}</button></div></div>
      <div class="review-grid">
        <aside class="card"><div id="harness-reviews"></div><h2>${t("CLI runs","命令行任务")}</h2><div id="harness-list"></div></aside>
        <section class="card"><h2>${t("Tool calls","工具调用")}<small id="stream-state"></small></h2>
          <div id="harness-info"></div><div id="event-log"></div></section>
        <aside class="card"><h2>${t("Inspector","详情")}</h2><div id="inspect-event"></div></aside>
      </div></section>`
  }
  function bindHarness(id) {
    const generation=token, status=$("#harness-state"), list=$("#harness-list"), save=$("#save-trace")
    let trace, selected, imported=false
    save.hidden=true
    const offline=()=>{
      status.textContent=t("Saved reviews","核查回放")
      $("#harness-list").parentElement.querySelector("h2").textContent=t("Review history","核查历史")
      list.innerHTML=`<a href="#research/public" class="accent">GPT-5.5 · P00520 · ${t("Example","示例")}</a>`+
        recentReviews().map(r=>`<div class="activity-item"><a class="bare" href="#research/${esc(r.id)}">${esc(r.question)}<small>${esc(label(r.status))}</small></a></div>`).join("")
      $("#harness-info").textContent=t("Choose a review or open a saved Harness summary. Imported files stay in this browser.","选择核查记录，或打开已保存的 Harness 摘要。文件仅在浏览器中读取。")
    }
    function inspect(n) {
      const c=trace.calls[n-1]
      selected=n
      for(const el of document.querySelectorAll("[data-call]")) el.classList.toggle("selected",Number(el.dataset.call)===n)
      if(!c) {
        $("#inspect-event").textContent=t("No returned tool calls.","没有工具返回记录。")
        return
      }
      const meta=toolInfo(c.tool)
      $("#inspect-event").innerHTML=`<small>#${n} · MCP</small><h3>${esc(c.tool)}</h3>
        <p>${esc(t(meta.description,meta.explanation))}</p>
        <h3>${t("Input summary","输入摘要")}</h3>${json(c.input)}
        <h3>${t("Result summary","结果摘要")}</h3>${json(c.observation)}
        <small>${t("Only selected fields are shown. The full log stays with the Harness.","仅显示选定字段。原始日志由本机 Harness 保存。")}</small>`
    }
    function display(data) {
      if(!validID.test(data.id)||!Array.isArray(data.calls)||data.calls.length>1000||
        data.calls.some((c,i)=>c.index!==i+1||typeof c.tool!=="string"||!c.input||!c.observation)) throw Error()
      trace=data
      const incomplete=data.status==="unconfirmed"
      save.hidden=imported
      $("#stream-state").textContent=imported||!incomplete?t("Saved replay","历史回放"):t("Watching log","监看日志")
      $("#harness-info").innerHTML=`<strong>${esc(data.target||data.task)}</strong>
        <p>${esc([data.model,data.authentication==="api_key"?"API Key":data.authentication==="chatgpt"?"ChatGPT":"",label(data.status),data.calls.length+t(" calls"," 次调用")].filter(Boolean).join(" · "))}</p>
        <small>${esc(data.task)} · ${esc(new Date(data.started).toLocaleString())}</small>
        ${!incomplete && data.count!==data.calls.length?`<p>${t("Call count differs from the final summary.","工具记录数与最终摘要不一致。")}</p>`:""}`
      $("#event-log").innerHTML=data.calls.map(c=>`<div class="activity-item">
        <button class="bare" data-call="${c.index}"><small>#${c.index} · ${esc(c.failed?label("failed"):label("tool.completed"))}</small>
        <strong>${esc(c.tool)}</strong></button></div>`).join("") || t("No returned calls.","无工具返回记录。")
      inspect(selected||1)
    }
    $("#event-log").onclick=e=>{
      const btn=e.target.closest("[data-call]")
      if(btn) {
        inspect(Number(btn.dataset.call))
        if(innerWidth<790) $("#inspect-event").scrollIntoView({block:"start"})
      }
    }
    save.onclick=()=>download({format:"ligopt-harness-summary-1",trace},"harness-"+trace.id.slice(0,8)+".json")
    const input=$("#read-trace")
    input.labels[0].onkeydown=e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();input.click()}}
    input.onchange=async()=>{
      try {
        if(!input.files[0]||input.files[0].size>3000000) throw Error()
        const data=JSON.parse(await input.files[0].text())
        if(generation!==token) return
        if(data.format!=="ligopt-harness-summary-1") throw Error()
        selected=null
        display(data.trace)
        imported=true
        clearTimeout(timer)
        save.hidden=true
        status.textContent=t("Imported summary · unverified","导入摘要 · 未核实来源")
        $("#stream-state").textContent=t("Saved replay","历史回放")
      } catch {status.textContent=t("Could not read a Harness summary.","无法读取 Harness 摘要。")}
      finally {input.value=""}
    }
    if(!local) return offline()
    fetch(api,{signal:AbortSignal.timeout(5000)}).then(r=>r.json()).then(data=>{
      if(generation!==token||imported) return
      const recent=data.history.filter(r=>r.requested_model).slice(0,5)
      if(recent.length) $("#harness-reviews").innerHTML=`<h2>${t("Studio reviews","网页核查")}</h2>`+
        recent.map(r=>`<div class="activity-item"><a class="bare" href="#research/${esc(r.id)}"><strong>${esc(r.question)} ↗</strong><small>${esc(r.requested_model)} · ${esc(label(r.status))}</small></a></div>`).join("")
    }).catch(()=>{})
    async function sync() {
      try {
        const res=await fetch(api+"/harness",{signal:AbortSignal.timeout(7000)})
        if(!res.ok&&!trace) return generation===token && !imported && offline()
        if(!res.ok) throw Error()
        const rows=await res.json()
        if(generation!==token||imported) return
        const key=id||rows[0]?.id
        const links=rows.map(r=>`<div class="activity-item"><a class="bare ${r.id===key?"selected":""}" href="#harness/${esc(r.id)}">
          <strong>${esc(r.target||r.task)}</strong><small>${esc(r.model)} · ${esc(label(r.status))}</small>
          <small>${esc(new Date(r.started).toLocaleString())}</small></a></div>`).join("")
        if(list.innerHTML!==links) list.innerHTML=links
        status.textContent=t("Tracking local logs · ","同步本机日志 · ")+rows.length+t(" runs"," 条任务")
        if(!key) {list.textContent=t("No local logs yet.","暂无本机日志。");return}
        if(trace?.id===key && trace.status!=="unconfirmed" && trace.count===trace.calls.length) return
        const response=await fetch(api+"/harness/"+key,{signal:AbortSignal.timeout(7000)})
        if(!response.ok) throw Error()
        const data=await response.json()
        if(generation!==token||imported) return
        if(trace?.id!==key) selected=null
        if(JSON.stringify(data)!==JSON.stringify(trace)) display(data)
      } catch {
        if(generation===token&&!imported) status.textContent=t("Could not sync the log. Retrying…","日志同步失败，正在重试…")
      } finally {
        if(generation===token&&!imported&&!list.querySelector('a[href="#research/public"]')) timer=setTimeout(sync,3000)
      }
    }
    sync()
  }
  return { composer,bindComposer,dispose,page,bind,harnessPage,bindHarness }
}
