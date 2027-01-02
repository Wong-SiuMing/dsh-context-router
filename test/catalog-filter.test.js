import {test} from "node:test"
import assert from "node:assert/strict"
import {filterCatalogDecision,selectSkillEntries,primaryDomain,domainFor,requestRoute} from "../catalog-filter.js"

test("history-only questions can switch domains without activating their tools",()=>{
  for (const q of ["仅按前文回答，股票价格和昨收分别是多少？","只根据上文：邮件里说了什么？","只依据本次对话，思源笔记的编号是什么？"])
    assert.equal(domainFor([user(q)]),"chat",q)
  for (const q of ["请查邮件里的电话是多少？","只按上文回答，天气是多少？另外请查南京天气",
    "仅用对话记录，股价是多少？并导出 Excel","只根据前文，调用天气工具查看现在几度？",
    "只按上文回答，使用 $stock 后的结果是多少？","只用前文回答，重新读取邮件是多少人？"])
    assert.notEqual(domainFor([user(q)]),"chat",q)
})

test("primary domain follows registry precedence independently of token order",()=>{
  for(const name of ["mcp__mail__weather","weather-mail","mail-天气","天气_邮件"]) {
    assert.equal(primaryDomain(name),"weather")
  }
  assert.equal(primaryDomain("siyuan_Mail"),"mail")
  assert.equal(primaryDomain("unclassified_addon"),undefined)
})

test("confirmed quote rows are spreadsheet inputs only when all requested fields are present",()=>{
  const classify=q=>domainFor([user(q)])
  const table="将以下已确认的行情数据整理成 Excel，包含股票代码、现价和昨收。ABC 现价 42.15 USD，昨收 40.50 USD"
  const second="；600001.SH 现价 8.30 元，昨收 8.00 元"
  assert.equal(classify(table+second+"。只回复文件名。"),"spreadsheet")
  for(const suffix of ["。只给文件名。","，回复文件名即可。","。仅给我文件名"]){
    const route=q=>requestRoute([user(q+suffix)],true)
    assert.equal(route(table+second).supplied,true)
    assert.equal(route(table+second).domain,"spreadsheet")
    assert(!requestRoute([user(table+second+suffix)]).supplied)
    for(const mixed of [table+"；XYZ 现价 44",table+"。请先核实",table+"，不要执行",table+"。再查股价"])
      assert(!route(mixed).supplied)
  }
  assert.equal(classify("把已知股价导出为 CSV：HK 最高价 21.3，最低价 18.4。"),"spreadsheet")
  for(const text of [table+"，请核实",table+"，并发给同事",table+"。再查最新股价",
    table.replace("40.50 USD","待查询"),table.replace("已确认","需确认"),
    table+"；XYZ 现价 44",table+"。使用 $finance",table.replace("现价和昨收","现价、昨收和成交量"),
    "先查股价再导出为 Excel","把上面的股票行情整理成 Excel。只回复文件名。"])
    assert.notEqual(classify(text),"spreadsheet",text)
})

test("venue restatements do not cover booking or verification requests",()=>{
  const classify=q=>domainFor([user(q)])
  const location="我们周五有个分享会，代号晨星，预定北楼 602，时间下午三点。请用一句话确认代号和地点。"
  assert.equal(classify(location),"chat")
  for(const action of ["请帮我预定","预订","核实是否可用后预定","请预定","查日程再预定","需要预定"])
    assert.notEqual(classify(location.replace("预定",action)),"chat",action)
  assert.notEqual(classify("请预订会议室，然后用一句话确认地点。"),"chat")
})

test("closing recaps leave explicit sources and side effects available",()=>{
  const request="根据上文给我一份交接摘要，列出人数和预算"
  assert.equal(domainFor([user(request)]),"chat")
  for(const addition of ["并发邮件","并写入笔记","，请查询最新人数","，导出为 Excel","，同步到日程","，用工具核实","，保存到文件"])
    assert.notEqual(domainFor([user(request+addition)]),"chat",addition)
})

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

test("past successful lookups in a recall question never mask an additional action",()=>{
  for(const q of ["只从当前对话中回答，之前查到的最新价和上周三收盘价分别是多少？",
    "仅基于本次对话历史，刚才搜索到的邮件里有几人？","仅按上文回答，上次查询到的天气是什么？"]) {
    assert.equal(domainFor([user(q)]),"chat",q)
  }
  const prefix="只从当前对话中回答，刚才查到的股价是多少"
  for(const action of ["并重新查一次","和现在最新的相比呢","然后生成 Excel","并发给同事",
    "，再查询天气","；请核实行情","，请打开文件","同时下单","再上网查一次"]) {
    const q=prefix+action+"？"
    assert.notEqual(domainFor([user(q)]),"chat",q)
  }
  assert.notEqual(domainFor([user("请再查 AMD 的最新价和上周三收盘价分别是多少？")]),"chat")
})

test("latest-only replies keep revisions out without closing new tasks or comparisons",()=>{
  const route=q=>requestRoute([user(q)])
  for(const q of ["仅凭聊天记录，甲、乙的最新项目编号分别是什么？","只从本次对话里回答，最新的会议地点是什么？"]) {
    const r=route(q)
    assert.equal(r.domain,"chat",q)
    assert.equal(r.boundedRecap,"latest",q)
    assert.equal(r.text,q)
  }
  for(const q of ["仅凭聊天记录，原来的编号和最新编号分别是什么？","仅用上文对比一下新旧地点",
    "仅按前文，最初和最新的人数是多少？","只从当前对话中回答，历史版本的最新编号是什么？"])
    assert.notEqual(route(q).boundedRecap,"latest",q)
  for(const q of ["仅凭聊天记录，重新查笔记的最新编号是什么？","仅凭聊天记录，检索最新项目编号是什么？",
    "仅根据前文，按最新人数计算并通知所有人一共多少份？","只用前文回答，打开最后一次生成的文件叫什么？",
    "仅凭聊天记录，预订场地时最新的日期是什么？","请检索笔记，最新编号是什么？",
    "只用上文回答，最后一次生成的文件叫什么？发给我。"])
    assert.notEqual(route(q).domain,"chat",q)
  for(const q of ["只根据前文，首次生成的文件叫什么？","仅按前文，按最新数量合计两个班一共多少件？"])
    assert.equal(route(q).domain,"chat",q)
})

test("supplied details and mental arithmetic do not suppress an explicit operation",()=>{
  const phrases=["志愿者聚会在北楼，代号雪松，先复述代号和地点。",
    "每位嘉宾三份材料，另备 8 份，一共几份？","不重新查，按最终人数每人一张，另加 3 张，合计多少张？",
    "见面地点改到南楼，写一句通知，带上最新地点和人数。"]
  for(const q of phrases) {
    assert.equal(domainFor([user(q)]),"chat",q)
    for(const prefix of ["查看邮件，","预约会议室，","把结果发给对方，","读取附件，","同步到日历，"])
      assert.notEqual(domainFor([user(prefix+q)]),"chat",prefix+q)
  }
  assert.notEqual(domainFor([user("写一句通知，带上最新地点和人数。")]),"chat")
})

test("exclusions in a history summary can span multiple topics without masking actions",()=>{
  const intro="只根据前文，简单总结"
  const tail="，别包含天气、邮件和行情数据。"
  const summary=requestRoute([user(intro+"活动代号和最终人数"+tail)])
  assert.equal(summary.domain,"chat")
  assert(summary.independent && summary.boundedRecap)
  for(const task of ["最新人数并重新搜索收件箱","场地，通知所有人","日期，查询下周天气","场地，导出到 Excel","日期并设提醒"])
    assert.notEqual(domainFor([user(intro+task+tail)]),"chat",task)
  assert.notEqual(domainFor([user(intro+"场地"+tail+"然后搜索邮件。")]),"chat")
})
