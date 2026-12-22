// Server-side, manually initiated. Only send numeric aggregate results.
import { readFile, writeFile } from "node:fs/promises"
import { readReport, difference } from "../../report.js"
const [input, output] = process.argv.slice(2)
if (!input || !output || !process.env.OPENAI_API_KEY)
  throw Error("Expected OPENAI_API_KEY, input and output paths")
const r = readReport(JSON.parse(await readFile(input, "utf8")))
const facts = {
  score_unit: "kcal/mol",
  delta_definition: "baseline minus submitted score. Higher delta is better.",
  cutoff: r.threshold,
  search_delta: +difference(r.search).toFixed(3),
  search_pass: r.search.passed,
  repeat_delta: r.review ? +difference(r.review).toFixed(3) : null,
  repeat_pass: r.review?.passed ?? null,
  repeat_method: "same computational scoring engine with different seed if present",
  assay_evidence: r.evidence,
  dataset: r.dataset,
  validation: "No experimental validation of the submission.",
  tool_calls: r.calls.length,
  tools_used: new Set(r.calls.map((c) => c.tool)).size,
  tools_enabled: r.available.length,
}
const keys = ["result_en", "result_zh", "evidence_en", "evidence_zh", "training_en", "training_zh"]
const model = "gpt-5.5"
const body = {
  model,
  store: false,
  reasoning: { effort: "low" },
  max_output_tokens: 1800,
  instructions:
    "Explain a recorded computational study to a research scientist. Use only the aggregate facts supplied. For result, distinguish search and repeat verdicts including signed deltas when available, explain why a single run is insufficient, and state that experimental validation is absent. For evidence, distinguish measurement hits from distinct molecules and state unique versus total tool counts without judging breadth or effectiveness. For training, assess split integrity only when available and note the need for reviewed decision examples and data rights. Do not assume anything about unseen data. State that rights and reviewed examples need verification. Do not infer their absence, availability, or effects on reproducibility. Never recommend compounds, target-specific steps, experiments or clinical use. Write matching versions in plain English (en) and simplified Chinese (zh). Each field should contain 2 short sentences, at most 52 English words or 110 Chinese characters. Avoid headings, markdown, colons and semicolons.",
  input: JSON.stringify(facts),
  text: {
    format: {
      type: "json_schema",
      name: "study_review",
      strict: true,
      schema: {
        type: "object",
        properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
        required: keys,
        additionalProperties: false,
      },
    },
  },
}
let response
try {
  response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.OPENAI_API_KEY,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  })
} catch {
  throw Error("OpenAI connection failed")
}
if (!response.ok) throw Error("OpenAI HTTP " + response.status)
const data = await response.json()
if (data.status !== "completed") throw Error("Incomplete model response")
const result = data.output.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")
if (!result) throw Error("No structured output")
const sections = JSON.parse(result.text)
for (const key of keys) {
  if (
    typeof sections[key] !== "string" ||
    !sections[key].trim() ||
    sections[key].length > 800 ||
    /sk-|https?:|[<>]/i.test(sections[key])
  )
    throw Error("Invalid review text")
}
await writeFile(output, JSON.stringify({ ...r, insights: { model, sections } }, null, 2) + "\n", {
  flag: "wx",
})
console.log("Bilingual review created using " + model)
