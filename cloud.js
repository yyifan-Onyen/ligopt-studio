// Public Studio. The browser sends text and counts only. No provider credentials.
export const endpoint = "https://ligopt-studio-reviews.beefypepper14.chatgpt.site/review"
export const monitoredTools = Object.freeze(["edit_ligand","evaluate_candidate"])

// A GET reads the latest declaration flags. It never transmits a report or starts a job.
export async function toolRegistry() {
  const response=await fetch(new URL("/registry",endpoint),{
    credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error",
    signal:AbortSignal.timeout(7000)
  })
  if(!response.ok) throw Error("registry_unavailable")
  const {state,checked_at,declarations,web_tools}=await response.json()
  if(!["current","stale","unknown"].includes(state) || !Array.isArray(web_tools) ||
     !web_tools.every(tool=>typeof tool==="string") ||
     (state!=="unknown"&&!Number.isFinite(Date.parse(checked_at))) ||
     (state==="current"&&!monitoredTools.every(tool=>typeof declarations?.[tool]==="boolean")))
    throw Error("registry_invalid")
  return {state,checkedAt:checked_at,declared:state==="current"?declarations:null,webTools:web_tools}
}
const historyKey = "ligopt-studio:cloud:1"
const active = new Map()
const log = new Map()
const validID = /^[0-9a-f]{32}$/
const offline = /不联网|不要联网|禁止联网|仅本地|离线|不要外传|offline|no network|local only|do not send|no external/i

// Parse CSV records including escaped quotes and multiline fields. Discard values
// after counting missing cells and comparing identifiers across named splits.
export function tableCounts(text) {
  text = text.replace(/^\uFEFF/,"")
  let cols, row = [], field = "", quoted = false, ended = false
  let rows=0, missing_cells=0, id=-1, split=-1
  const seen=new Map(), overlaps=new Set(), splits=new Set()
  function cell() {
    row.push(field.trim())
    if(row.length>150) throw Error("invalid_csv")
    field=""; ended=false
  }
  function record() {
    cell()
    if(row.length===1 && !row[0]) {row=[];return}
    if(!cols) {
      cols=row.map(v=>v.toLowerCase())
      if(cols.includes("")||new Set(cols).size!==cols.length) throw Error("invalid_csv")
      id=cols.findIndex(v=>["id","sample_id","compound_id"].includes(v))
      split=cols.indexOf("split")
    } else {
      if(row.length!==cols.length || ++rows>50000) throw Error("invalid_csv")
      for(const value of row) if(!value) missing_cells++
      if(row[id]&&row[split]) {
        const key=row[id], group=row[split].toLowerCase()
        splits.add(group)
        if(seen.has(key)&&seen.get(key)!==group) overlaps.add(key)
        else seen.set(key,group)
      }
    }
    row=[]
  }
  for(let i=0;i<text.length;i++) {
    const c=text[i]
    if(quoted) {
      if(c!=='"') field+=c
      else if(text[i+1]==='"') {field+='"';i++}
      else {quoted=false;ended=true}
    } else if(c===",") cell()
    else if(c==="\n"||c==="\r") {record(); if(c==="\r"&&text[i+1]==="\n") i++}
    else if(ended) throw Error("invalid_csv")
    else if(c==='"'&&!field) quoted=true
    else if(c==='"') throw Error("invalid_csv")
    else field+=c
  }
  if(quoted) throw Error("invalid_csv")
  if(row.length||field||ended) record()
  if(!rows) throw Error("invalid_csv")
  return {rows,missing_cells,cross_split_ids:splits.size>1?overlaps.size:null}
}

export function structureCounts(text) {
  const chains=new Set()
  let atom_records=0
  for(const line of text.split(/\r?\n/)) {
    if(!/^(?:ATOM  |HETATM)/.test(line)||line.length<54) continue
    if(![30,38,46].every(n=>Number.isFinite(parseFloat(line.slice(n,n+8))))) continue
    atom_records++
    chains.add(line[21])
  }
  if(!atom_records) throw Error("invalid_pdb")
  return {atom_records,chain_count:chains.size}
}

export function cloudInput({question,target,pmid,constraints,structure,table}) {
  if(offline.test(question+" "+constraints)) throw Error("offline")
  const data={question:question.trim(),target:target.trim(),pmid:pmid.trim(),constraints:constraints.trim()}
  if(!data.question || /sk-[a-z0-9_-]{12,}|gh[pousr]_[a-z0-9]{16,}/i.test(JSON.stringify(data))) throw Error("invalid_request")
  if(table) data.table=tableCounts(table)
  if(structure) data.structure=structureCounts(structure)
  return data
}

function snapshot(events) {
  const {run_id:id,status}=events.at(-1)
  return {format:"ligopt-browser-review-1",training_approved:false,run:{id,status},events}
}
try {
  for(const saved of JSON.parse(sessionStorage.getItem(historyKey)||"[]")) {
    const id=saved?.run?.id
    if(validID.test(id)&&Array.isArray(saved.events)&&saved.events.length&&saved.events.length<=512 &&
       saved.events.every((r,i)=>r.seq===i+1&&r.run_id===id)) log.set(id,saved.events)
  }
} catch { /* session storage may be disabled */ }

function persist() {
  try {
    sessionStorage.setItem(historyKey,JSON.stringify([...log.values()].slice(-20).map(snapshot)))
  } catch { /* Keep the in-memory copy until this page closes. */ }
}

export function recentReviews() {
  return [...log.values()].reverse().map(rows=>({
    id:rows[0].run_id, question:rows[0].data.question, started:rows[0].time,
    status:rows.at(-1).status==="running"&&!active.has(rows[0].run_id)?"interrupted":rows.at(-1).status
  }))
}

export function observeReview(id,paint) {
  const rows=log.get(id)
  if(!rows) throw Error("missing_review")
  const running=active.get(id)
  if(running) running.paint=paint
  paint(rows,running?"live":rows.at(-1).status==="running"?"interrupted":"replay")
  return ()=>{if(running)running.paint=null}
}
export function stopReview(id) { active.get(id)?.controller.abort() }
export function exportReview(id) { return snapshot(log.get(id)) }

export async function submitReview(input,open) {
  const controller=new AbortController()
  // Each model turn can take time. Reset the idle timer on streamed activity.
  let timeout
  const arm=()=>{
    clearTimeout(timeout)
    timeout=setTimeout(()=>controller.abort("timeout"),95000)
  }
  arm()
  const events=[]
  let id
  try {
    const res=await fetch(endpoint,{method:"POST",body:JSON.stringify(input),
      headers:{"Content-Type":"text/plain;charset=UTF-8"},credentials:"omit",
      referrerPolicy:"no-referrer",redirect:"error",signal:controller.signal})
    if(!res.ok) {
      const {error}=await res.json().catch(()=>({}))
      throw Error(error||"review_failed")
    }
    const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
    let pending=""
    while(true){
      const {value,done}=await reader.read()
      if(done) break
      arm()
      pending+=value
      let end
      while((end=pending.indexOf("\n"))!==-1){
        const row=JSON.parse(pending.slice(0,end))
        pending=pending.slice(end+1)
        if(row.seq!==events.length+1||!validID.test(row.run_id)||events.length>=511||
           (id?row.run_id!==id:row.event!=="task.created")) throw Error("review_failed")
        events.push(row)
        if(!id){
          id=row.run_id
          log.set(id,events)
          active.set(id,{controller})
          open(id)
        }
        persist()
        active.get(id)?.paint?.(events,row.status==="running"?"live":"done")
      }
      if(pending.length>200000) throw Error("review_failed")
    }
    if(!id||pending.trim()||events.at(-1).status==="running") throw Error("review_failed")
  } catch(e) {
    if(!id) throw e
    if(events.at(-1).status==="running") {
      const stopped=controller.signal.aborted&&controller.signal.reason!=="timeout"
      // Mark browser disconnects explicitly without asserting server cancellation.
      events.push({run_id:id,seq:events.length+1,event:"task.interrupted",stage:"report",
        status:"interrupted",actor:"browser",origin:"browser",time:new Date().toISOString(),
        data:{reason:stopped?"client_stop":"stream_lost"}})
      persist()
      active.get(id)?.paint?.(events,"interrupted")
    }
  } finally {
    clearTimeout(timeout)
    controller.abort()
    active.delete(id)
  }
}
