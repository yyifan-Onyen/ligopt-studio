import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {cloudInput, tableCounts, structureCounts, endpoint} from "../cloud.js"

test("Public reviews send only the question, constraints, IDs and aggregate counts",()=>{
  const csv='id,split,notes\n1,train,"PRIVATE, text"\n1,test,"two\nlines"\n2,test,'
  const pdb=readFileSync("assets/1iep.pdb","utf8")
  const result=cloudInput({question:"Check the dataset",target:"",pmid:"",constraints:"",table:csv,structure:pdb,engine:"user override",archive:"hidden"})
  assert.deepEqual(result.table,{rows:3,missing_cells:1,cross_split_ids:1})
  assert(result.structure.atom_records>10)
  assert(!/PRIVATE|ATOM  |two|override|hidden/.test(JSON.stringify(result)))
  assert.equal(new URL(endpoint).protocol,"https:")
})
test("Reject invalid materials and offline requests before submission",()=>{
  assert.throws(()=>tableCounts("id,id\n1,1"),/invalid_csv/)
  assert.throws(()=>tableCounts('id,split\n"invalid'),/invalid_csv/)
  assert.throws(()=>structureCounts("No records"),/invalid_pdb/)
  assert.throws(()=>cloudInput({question:"离线核查",constraints:""}),/offline/)
  assert.equal(tableCounts("id,split\n1,train").cross_split_ids,null)
})
test("The public replay includes only a projected public metadata run",()=>{
  const data=JSON.parse(readFileSync("assets/public-review.json","utf8"))
  assert.equal(data.format,"ligopt-public-review-1")
  assert.equal(data.events[0].data.requested_model,"gpt-5.5")
  assert(data.events.every((r,i)=>r.run_id==="public"&&r.seq===i+1))
  const finding=data.events.at(-1).data.findings[0]
  assert.equal(data.events[finding.evidence-1].data.observation.record.accession,"P00520")
  assert.equal(data.training_approved,false)
})

test("Multi-turn streams preserve event references in export and replay without extra POSTs",async t=>{
  const {submitReview,observeReview,exportReview}=await import("../cloud.js")
  const id="e".repeat(32)
  const rows=["task.created","plan.created","tool.completed","plan.revised","tool.completed","report.generated","task.partial"].map((event,i)=>({
    event,run_id:id,seq:i+1,status:i===6?"partial":"running",
    data:[{question:"论文证据"}, {steps:["identity_lookup"]}, {}, {observed:[3]}, {}, {observed:[3,5]}, {assessment:[{support:"limited",evidence:[3,5]}]}][i]
  }))
  const raw=new TextEncoder().encode(rows.map(r=>JSON.stringify(r)+"\n").join(""))
  let count=0
  t.mock.method(globalThis,"fetch",async()=>{
    count++
    return new Response(new ReadableStream({start(c){
      for(let i=0;i<raw.length;i+=7)c.enqueue(raw.slice(i,i+7))
      c.close()
    }}))
  })
  const seen=[]
  await submitReview({question:"论文证据"},key=>observeReview(key,(events,mode)=>seen.push([events.length,mode])))
  assert.deepEqual(seen.at(-1),[7,"done"])
  assert.deepEqual(exportReview(id).events,rows)
  observeReview(id,(events,mode)=>assert.equal(mode,"replay"))
  assert.equal(count,1)
})

test("A broken stream cannot stand in for an assessment",async t=>{
  const {submitReview,exportReview}=await import("../cloud.js")
  const id="d".repeat(32)
  const opened={event:"task.created",status:"running",run_id:id,seq:1,data:{}}
  t.mock.method(globalThis,"fetch",async()=>new Response(JSON.stringify(opened)+"\n"))
  await submitReview({question:"Check a citation"},()=>{})
  const last=exportReview(id).events.at(-1)
  assert.equal(last.status,"interrupted")
  assert.equal(last.data.reason,"stream_lost")
})

test("Local source flags are independent of web execution and stale flags are ignored",async t=>{
  const {toolRegistry}=await import("../cloud.js")
  const snapshot={
    state:"current", checked_at:"2026-12-22T00:00:00Z",
    declarations:{edit_ligand:true,evaluate_candidate:false},
    web_tools:["identity_lookup"]
  }
  const requests=[]
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    requests.push([String(url),opts])
    return Response.json(snapshot)
  })
  const current=await toolRegistry()
  assert.equal(current.declared.edit_ligand,true)
  assert.equal(current.declared.evaluate_candidate,false)
  assert(!current.webTools.includes("edit_ligand"))
  assert.equal(requests[0][0],new URL("/registry",endpoint).href)
  assert.equal(requests[0][1].credentials,"omit")
  assert.equal(requests[0][1].body,undefined)
  snapshot.state="stale"
  assert.equal((await toolRegistry()).declared,null)
  snapshot.state="current"
  snapshot.declarations.edit_ligand=1
  await assert.rejects(toolRegistry,/registry_invalid/)
})
