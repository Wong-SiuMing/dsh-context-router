import {test} from "node:test"
import assert from "node:assert/strict"
import {filterCatalogDecision,selectSkillEntries} from "../catalog-filter.js"

const entries = [
  {name:"dsh-doc",description:"Read DSH extension docs."},
  {name:"find-skills",description:"Discover skills for a task."},
  {name:"imagegen",description:"Generate or edit raster images, photos, and illustrations."},
  {name:"higgsfield-product-photoshoot",description:"Create product photos and lifestyle images."},
  {name:"xlsx",description:"Read and edit Excel spreadsheets and CSV files."},
  {name:"docx",description:"Create and edit Word documents."},
]
const user = text => ({role:"user",source:{kind:"user"},content:[{type:"text",text}]})
const catalog = (list=entries, extra={}) => ({id:"cat-opaque",role:"user",source:{kind:"skill-catalog",form:"catalog",entries:list,...extra},content:[{type:"text",text:["<system-reminder>","The available skill catalog changed:","<available_skills>",...list.map(x=>"- `"+x.name+"`: "+x.description),"</available_skills>","</system-reminder>"].join("\n")}]})
const decision = messages => ({kind:"enter",messages,startsRequestSeries:true,opaque:"keep"})

test("filters one clear skill domain and keeps generic skills", () => {
  const original = catalog()
  const invocation = {id:"inv-1",role:"user",source:{kind:"skill-invocation",name:"imagegen",form:"instructions"},content:[{type:"text",text:"full skill body"}]}
  const input = decision([original,invocation])
  const result = filterCatalogDecision(input,[user("请帮我生成图片")])
  assert.equal(result.startsRequestSeries,true)
  assert.equal(result.opaque,"keep")
  assert.equal(result.messages[1],invocation)
  const filtered = result.messages[0]
  assert.equal(filtered.id,"cat-opaque")
  assert.deepEqual(filtered.source.entries.map(x=>x.name),["dsh-doc","find-skills","imagegen","higgsfield-product-photoshoot"])
  assert.match(filtered.content[0].text,/`imagegen`/)
  assert.doesNotMatch(filtered.content[0].text,/`xlsx`/)
})

test("combines recognized intents, preserving unknown, incomplete and unsafe inputs", () => {
  assert.equal(selectSkillEntries([user("帮我做一个复杂项目")],entries),null)
  const combined=selectSkillEntries([user("生成图片并做一个 PPTX")],[...entries,{name:"pptx",description:"Create presentations"}])
  assert.deepEqual(combined.map(x=>x.name),["dsh-doc","find-skills","imagegen","higgsfield-product-photoshoot","pptx"])
  assert.equal(selectSkillEntries([user("生成图片并同步给合作伙伴")],entries),null)
  assert.deepEqual(selectSkillEntries([user("请帮我生成图片")],entries).map(x=>x.name),["dsh-doc","find-skills","imagegen","higgsfield-product-photoshoot"])
  assert.equal(selectSkillEntries([user("生成图片") ,user("还有别的")],entries),null)
  assert.equal(selectSkillEntries([{...user("生成图片"),content:[{type:"text",text:"生成图片"},{type:"image",data:"opaque"}]}],entries),null)
  const full = decision([catalog(entries,{incomplete:true})])
  assert.equal(filterCatalogDecision(full,[user("生成图片")]),full)
  assert.equal(filterCatalogDecision(decision([catalog()]),[user("生成图片 D:/private/file.png")]).messages[0].source.entries.length,entries.length)
})

test("fails open on malformed catalog framing and preserves reject decisions", () => {
  const malformed = catalog()
  malformed.content[0].text = "<available_skills>\nwrong\n</available_skills>"
  const input = decision([malformed])
  assert.equal(filterCatalogDecision(input,[user("生成图片")]),input)
  const reject = {kind:"reject",reason:"host decision"}
  assert.equal(filterCatalogDecision(reject,[user("生成图片")]),reject)
})

test("keeps source and content private to the new decision", () => {
  const input = decision([catalog()])
  const originalText = input.messages[0].content[0].text
  const result = filterCatalogDecision(input,[user("请帮我生成图片")])
  assert.notEqual(result,input)
  assert.equal(input.messages[0].content[0].text,originalText)
  assert.equal(input.messages[0].source.entries.length,entries.length)
  assert.equal(result.messages[0].source.entries.length,4)
  assert.equal(result.messages[0].source.entries.some(e=>JSON.stringify(e).includes("生成图片")),false)
})
