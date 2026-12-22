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
