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

test("matching business tools can defer equivalent companion guides without hiding independent instructions",()=>{
  const rows=["a-stock-data","stock-guide","mail","mail-guide","safety-guide","travel"].map(name=>({
    name,description:(name.includes("stock")?"股票行情 ":"邮件管理 ")+name+" workflow and instructions."
  }))
  rows[5].description="travel itineraries"
  const show=(text,prior=[],tools=true)=>{
    const result=filterCatalogDecision(decision([catalog(rows)]),[user(text)],"finance+mail",prior,null,tools,rows.map(({name,description})=>({name,description})))
    return result.messages[0].source.entries.map(e=>e.name)
  }
  assert.deepEqual(show("查股价然后发邮件"),["a-stock-data","mail","safety-guide"])
  assert(show("查股价然后发邮件",["stock-guide"]).includes("stock-guide"))
  assert(show("使用 mail-guide 发邮件").includes("mail-guide"))
  assert(show("列出这些指南").includes("stock-guide"))
  assert(show("查股价然后发邮件",[],false).includes("mail-guide"))
  rows[1].description+=" Required approval before placing orders."
  rows[3].invocation={modelInvocable:false}
  assert(show("查股价然后发邮件").includes("stock-guide"))
  assert(show("查股价然后发邮件").includes("mail-guide"))
})

test("a repeated label is removed once and unrelated guides or conflicting scopes are retained",()=>{
  const list=["rhino","rhino-guide","xlsx","sheet-guide","unrelated-guide"].map(name=>({
    name,description:(name.startsWith("rhino")?"Rhino 3D 建模 ":"Excel 表格 ")+name+" workflow"
  }))
  const input=decision([catalog(list)])
  const out=filterCatalogDecision(input,[user("用 Rhino 建模并整理成 Excel")],"three-d+spreadsheet",[],null,true)
  assert.deepEqual(out.messages[0].source.entries.map(e=>e.name),["rhino","xlsx","unrelated-guide"])
  assert.equal(input.messages[0].source.entries.length,5)
})

test("refreshed live skills have a stable order, retain metadata and reflect edits",()=>{
  function render(rows) {
    const input=decision([catalog(rows)])
    const names=rows.map(x=>x.name)
    const index=rows.map(({name,description})=>({name,description}))
    const result=filterCatalogDecision(input,[user("生成图片")],"image",[],null,true,index)
    const message=result.messages[0]
    assert.deepEqual(rows.map(x=>x.name),names)
    for(const e of message.source.entries) assert(rows.includes(e))
    const lines=message.content[0].text.split("\n").filter(x=>x.startsWith("- "))
    assert.deepEqual(lines.map(x=>x.split("`")[1]),message.source.entries.map(e=>e.name))
    return message.content[0].text
  }
  const rows=entries.map((e,i)=>({...e,meta:i}))
  const initial=render(rows)
  assert.equal(render([...rows].reverse()),initial)
  const updated=rows.map(x=>x.name==="imagegen"?{...x,description:"Changed image generator."}:x)
  assert.notEqual(render(updated),initial)
  assert.match(render(updated),/Changed image generator/)
})

test("only the stock empty chat introduction changes, preserving skill rules",()=>{
  const preamble="A skill is a reusable set of task-specific instructions. The following skills are available in this session:"
  const rules="If the user names a skill, read it first."
  const list=entries.filter(e=>!["dsh-doc","find-skills"].includes(e.name))
  const make=(heading,q)=>{
    const row=catalog(list)
    row.content[0].text=row.content[0].text.replace("The available skill catalog changed:",heading+"\n")
      .replace("</system-reminder>",rules+"\n</system-reminder>")
    const raw=row.content[0].text
    const result=filterCatalogDecision(decision([row]),[user(q)]).messages[0]
    assert.equal(row.content[0].text,raw)
    assert(result.content[0].text.includes(rules))
    return result.content[0].text
  }
  assert.match(make(preamble,"把 Good morning 翻成中文"),/No skills selected\./)
  assert(make(preamble,"生成图片").includes(preamble))
  assert(make("Custom policy","你好").includes("Custom policy"))
})

test("chat can emit an empty complete shortlist without losing recovery or protected skills",()=>{
  const list=[{name:"pdf",description:"Extract PDF"},{name:"xlsx",description:"Spreadsheet"}]
  const input=decision([catalog(list)])
  const message=[user("把 Good morning 翻成中文。只回复译文。")]
  const short=filterCatalogDecision(input,message).messages[0]
  assert.deepEqual(short.source.entries,[])
  assert.equal(short.source.routerTotal,2)
  assert.match(short.content[0].text,/<available_skills>\n<\/available_skills>/)
  assert.equal(input.messages[0].source.entries.length,2)
  const restored=filterCatalogDecision(input,[],"targeted",["pdf"])
  assert.deepEqual(restored.messages[0].source.entries.map(x=>x.name),["pdf"])
  const protectedList=[...list,{name:"security-check",description:"Guard"}]
  assert.deepEqual(selectSkillEntries(message,protectedList).map(x=>x.name),["security-check"])
  assert.equal(selectSkillEntries([user("帮我做个项目")],list),null)
})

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
