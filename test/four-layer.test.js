import {sdkIndex} from "../router.js"
import {test} from "node:test"
import assert from "node:assert/strict"
import {apply} from "../index.js"
import {filterCatalogDecision} from "../catalog-filter.js"
import {installLiveGate} from "../live.js"
import {init,reduce,view,reduceRuntime,runtimeView} from "../projection.js"
import {start,header,call,reply,event,catalog,user,sdk,rawSdk,inner} from "./fixture.js"

test("layer 1: entry registers the projection and scoped routing hooks", async () => {
  const registrations=[]
  const hooks=[]
  await apply({tools:{register:()=>{}},on:(key)=>hooks.push(key),effect:()=>{},sessionProjections:{register:async spec=>registrations.push(spec)}})
  assert(hooks.includes("agent/pre-step") && hooks.includes("system-prompt/assemble"))
  assert.equal(registrations.length,1)
  assert.equal(registrations[0].key,"dshContextRouter")
  assert.equal(registrations[0].wire.summary,false)
  assert.equal(registrations[0].wire.view,runtimeView)
})
test("advanced panel uses observed declarations and settled cache, never candidate misses",()=>{
  let s=[start(),user("你好"),sdk(rawSdk(["skill","nova_quote"])),catalog("xlsx","nova-audit"),
    header("x","m",["run_code"]),reply("x","m"),inner("nova_quote"),inner("skill",{name:"nova-audit"}),event("step/end",{})].reduce(reduceRuntime,init())
  const first=runtimeView(s)
  assert.equal(first.totals.inputTokens,4208)
  assert.equal(first.totals.readTokens,1024)
  assert.deepEqual(first.items.filter(x=>x.used).map(x=>x.name).sort(),["nova-audit","nova_quote","skill"])
  assert(first.items.every(x=>!("selected" in x)))
  assert(!first.untracked)
  s=[start(2),header("x","m",["read"]),call("unlisted"),event("step/end",{})].reduce(reduceRuntime,s)
  const next=runtimeView(s)
  assert.deepEqual(next.items.map(x=>x.name),["read"])
  assert(next.untracked)
  assert.equal(next.totals.inputTokens,4208)
  assert.equal(next.totals.skipped,1)
})
test("advanced panel labels and filters reflect records in both languages",async()=>{
  let factory,component,labels,filter="all"
  globalThis.window={__ModuleLoader__:{load:entry=>{factory=entry.factory}}}
  try {await import("../client.js")} finally {delete globalThis.window}
  const React={
    useState:v=>[v==="all"?filter:v,()=>{}],
    createElement:(tag,props,...children)=>typeof tag==="function"?tag(props):children.flat(Infinity).filter(Boolean).join(" ")
  }
  factory(id=>{assert.equal(id,"react");return React}).apply({
    effect:fn=>fn(),locale:{register:(_,l)=>{labels=l}},
    slots:{inject:(_,fn)=>fn(),register:(_,c)=>{component=c}}
  })
  const v=runtimeView([start(),header("x","m",["read","stock_price"]),reply("x","m"),call("read"),event("step/end",{})].reduce(reduceRuntime,init()))
  for(const lang of ["zh","en"]){
    const render=()=>component({useProjection:()=>v,t:key=>{assert(labels[lang][key],key);return labels[lang][key]}})
    filter="all"
    v.routing=null
    assert(render().includes(labels[lang].estimatedSaved+" —"))
    v.routing={removed:1,mcp:1,sections:0,estimatedSaved:0}
    assert(render().includes(labels[lang].estimatedSaved+" 0 tokens"))
    v.routing.estimatedSaved=731
    assert(render().includes(labels[lang].estimatedSaved+" ≈ 731 tokens"))
    v.calibration={samples:0,confidence:"low"}
    assert(render().includes(labels[lang].estimateBase))
    v.calibration.source="learning"
    assert(render().includes(labels[lang].estimateLearning))
    v.calibration={samples:1,confidence:"low",source:"auto"}
    assert(render().includes(labels[lang].estimateAuto))
    v.calibration={samples:2,confidence:"medium"}
    assert(render().includes(labels[lang].estimateMedium+" · 2 "+labels[lang].estimatePairs))
    v.calibration={samples:2,confidence:"low",lower:520,upper:942}
    assert(render().includes("520–942 tokens"))
    assert(render().includes(labels[lang].estimateRange))
    delete v.calibration
    assert.match(render(),/24\.3%/)
    assert.doesNotMatch(render(),/遗漏|模拟|模拟值|Suggested|Missed|simulation/i)
    filter="used"
    assert.doesNotMatch(render(),/stock_price/)
    filter="unused"
    assert.match(render(),/stock_price/)
  }
})

test("layer 2: isolated catalog candidate preserves explicit invocation and source decision", () => {
  const entries=[
    {name:"dsh-doc",description:"Read DSH plugin development docs."},
    {name:"find-skills",description:"Find a relevant skill."},
    {name:"imagegen",description:"Generate or edit images and illustrations."},
    {name:"docx",description:"Create and edit Word documents."},
  ]
  const catalog={id:"catalog",role:"user",source:{kind:"skill-catalog",form:"catalog",entries},content:[{type:"text",text:["<available_skills>",...entries.map(x=>"- `"+x.name+"`: "+x.description),"</available_skills>"].join("\n")}]}
  const invocation={id:"invoke",role:"user",source:{kind:"skill-invocation",name:"imagegen",form:"instructions"},content:[{type:"text",text:"opaque invocation payload"}]}
  const input={kind:"enter",messages:[catalog,invocation]}
  const before=JSON.stringify(input)
  const user=[{role:"user",source:{kind:"user"},content:[{type:"text",text:"请帮我生成图片"}]}]
  const candidate=filterCatalogDecision(input,user)
  assert.deepEqual(candidate.messages[0].source.entries.map(x=>x.name),["dsh-doc","find-skills","imagegen"])
  assert.equal(candidate.messages[1],invocation)
  assert.equal(JSON.stringify(input),before)
})

test("layer 3: PTC outer run_code cannot authorize a scoped tool mask", () => {
  const handlers=new Map()
  const on=(name,fn)=>{const list=handlers.get(name)??[];list.push(fn);handlers.set(name,list);return()=>{}}
  const emit=(name,...args)=>{for(const fn of [...(handlers.get(name)??[])])fn(...args)}
  const runCode={name:"run_code"}
  let masks=0
  const agent={session:{},ctx:{tools:{getAll:()=>[runCode],get:name=>name==="run_code"?runCode:undefined,restrict:()=>{masks++;return()=>{}}}}}
  const stop=installLiveGate({on})
  emit("agent/created",{agent})
  emit("session/event",agent.session,{type:"turn/start",data:{turn:1}})
  emit("agent/inbox/claimed",{agent,turn:1,message:{role:"user",source:{kind:"user"},content:[{type:"text",text:"调用 read"}]}})
  assert.equal(masks,0)
  assert.deepEqual(agent.ctx.tools.getAll(agent),[runCode])
  stop()
})

test("layer 4: projection reports disjoint usage without rewriting event content", () => {
  let state=init()
  const header={type:"request/header",data:{header:{config:{provider:"verified-provider-id",model:"verified-model-id"},tools:[]}},time:1}
  const start={type:"step/start",data:{turn:1,step:1},time:2}
  state=reduce(state,header)
  state=reduce(state,start)
  const event={type:"assistant/message",data:{turn:1,step:1,message:{source:{provider:"verified-provider-id",model:"verified-model-id"}},stream:[],usage:{inputTokens:300,outputTokens:20,cacheReadTokens:100,cacheWriteTokens:50},interrupted:false},time:12}
  const before=JSON.stringify(event)
  state=reduce(state,event)
  assert.equal(JSON.stringify(event),before)
  assert.equal(view(state).inputTotal,450)
  assert.equal(view(state).input,300)
  assert.equal(view(state).cache,100)
  assert.equal(view(state).cacheWrite,50)
})

import {domainFor,skillsFor,requestText} from "../catalog-filter.js"
import {toolPlan,routePresentation} from "../live.js"
import {cases,holdout,audit,cross,final,fresh,unseen,names,skills} from "./bench.js"
test("production routing preserves required names on all seven suites",()=>{
  const catalog=["find-skills","dsh-doc",...skills].map(name=>({name,description:name}))
  const missing=[]
  let active=0
  for (const {text,need} of [...cases,...holdout,...audit,...cross,...final,...fresh,...unseen]) {
    const messages=[{role:"user",source:{kind:"user"},content:[{type:"text",text}]}]
    const d=domainFor(messages),q=requestText(messages)
    const {deny,selected}=toolPlan(names.map(name=>({name,description:name})),d,q)
    const keep=new Set([...names.filter(n=>!deny.has(n)),...(skillsFor(d,catalog,q,[],selected.length>0)??catalog).map(e=>e.name)])
    if(d) active++
    for(const n of need) if(!keep.has(n)) missing.push([d,n,text.slice(0,14)])
  }
  assert.deepEqual(missing,[])
  assert(active>10)
})

const entries=names=>names.map(name=>({name,description:name}))
test("conjunctions inside constraints don't force full fallback, unknown actions still do",()=>{
  for(const [text,domain] of [["给我几个随机数字","chat"],["现在什么价？顺便看看放量情况","finance"],
      ["Read a stock chart and explain support and resistance","finance"],
      ["Export a mesh in English and Chinese","three-d"],
      ["Fix React keeping state and layout intact","code"],
      ["Create a photo and publish it to an unknown service",null],["帮我弄一下",null]]) {
    assert.equal(domainFor([user(text).data]),domain,text)
  }
})
test("an explicitly carried MCP survives a linked export but is absent in a new topic",()=>{
  const rows=entries(["read","mcp__rhino__mesh","mcp__rhino__start","mcp__nova__list"])
  const first=toolPlan(rows,null,"use mcp__rhino__mesh")
  const linked=toolPlan(rows,"spreadsheet","导出到 Excel",first.selected)
  assert.deepEqual([...linked.deny],["mcp__nova__list"])
  assert(toolPlan(rows,"spreadsheet","全新的 Excel").deny.has("mcp__rhino__mesh"))
})
test("fixed rc.5 host capabilities stay pinned even for simple chat",()=>{
  const list=entries(["run_code","terminal_open","team_task_create","interrupt_agent","session_search","document_render","list_host","third_party"])
  assert.deepEqual([...toolPlan(list,"chat","你好").deny],["third_party"])
})
test("recognizes domain terms in noisy catalogs and preserves mixed deliverables",()=>{
  const msg=text=>[{role:"user",source:{kind:"user"},content:[{type:"text",text}]}]
  for(const [text,domain] of [["汇总销售表","spreadsheet"],["整理复盘表","spreadsheet"],["裁切样本","image"],["导出机械模型","three-d"]]){
    assert.equal(domainFor(msg(text)),domain)
  }
  assert.deepEqual(new Set(domainFor(msg("设计一张流程图和操作清单")).split("+")),new Set(["document","design"]))
  assert.deepEqual(new Set(domainFor(msg("读看板再给一个看板布局草案")).split("+")),new Set(["schedule","design"]))
})
test("mixed tasks combine MCP families, tools and skills without unrelated disclosures",()=>{
  const msg=[{role:"user",source:{kind:"user"},content:[{type:"text",text:"读取思源笔记并生成 Rhino 网格"}]}]
  const d=domainFor(msg),q=requestText(msg)
  const plan=toolPlan(entries(["read","mcp__siyuan__search","mcp__rhino__mesh","mcp__rhino__start","task_board_list","mcp__nova__start"]),d,q)
  assert.deepEqual([...plan.deny],["task_board_list","mcp__nova__start"])
  const selected=skillsFor(d,entries(["find-skills","sculta","siyuan-notes","xlsx"]),q)
  assert.deepEqual(selected.map(x=>x.name),["find-skills","sculta","siyuan-notes"])
})
test("bare files provide type hints, opaque paths and unknown actions stay open",()=>{
  const msg=text=>[{role:"user",source:{kind:"user"},content:[{type:"text",text}]}]
  const m=msg("Turn rhino.pdf into a clean XLSX")
  assert.deepEqual(new Set(domainFor(m).split("+")),new Set(["pdf","spreadsheet"]))
  assert(toolPlan(entries(["read","mcp__rhino__mesh"]),domainFor(m),requestText(m)).deny.has("mcp__rhino__mesh"))
  for(const text of ["编辑 D:/work/a.pdf","检查附件 image.png","读取 test.unknown","请做 PPT 同时通知外部供应商","Translate: 你好。然后查股票","Read a.pdf and publish to Acme","列出所有工具和技能"]) {
    assert.equal(requestText(msg(text)),"",text)
    assert.equal(domainFor(msg(text)),null)
  }
})
test("common phrasing does not select unrelated tools by summary",()=>{
  const rows=entries(["read","siyuan_list_docs","generate_image","task_board_get"])
  rows[2].description="paths under workspace"
  rows[3].description="latest changes"
  assert.equal(toolPlan(rows,"code","find latest changes under workspace").deny.size,3)
})
test("a single incidental summary word cannot narrow a long unclassified request",()=>{
  const rows=entries(["read","mcp__nova__quote","other"])
  rows[1].description="季度报告与行情"
  assert.equal(toolPlan(rows,null,"请说明本季度培训反馈的优点和不足并给出改进建议").active,false)
  rows[1].description="Timezone conversion"
  assert.equal(toolPlan(rows,null,"locate an invalid timezone in this repository").active,false)
  assert(toolPlan(rows,null,"timezone conversion").active)
})
test("automatic discovery uses descriptions, fresh catalogs and complete MCP groups",()=>{
  const list=entries(["read","cua","schedule_create","context_router_expand","mcp__nova__start","mcp__nova__inspect","mcp__other__list","read_mcp_resource","fresh_plugin"])
  list[5].description="报关单核对与申报跟踪"
  list[8].description="核对报关单"
  const a=toolPlan(list,null,"帮我核对报关单")
  assert.deepEqual([...a.deny],["mcp__other__list"])
  assert.equal(toolPlan(list,"chat","你好").deny.size,5)
  assert.equal(toolPlan(list,null,"随便试试").deny.size,0)
  list[8].description="留声机维修"
  assert(toolPlan(list,null,"帮我核对报关单").deny.has("fresh_plugin"))
  const after=list.filter(t=>t.name!=="mcp__nova__inspect")
  assert(!toolPlan(after,null,"帮我核对报关单").active)
  assert(!toolPlan(list,null,"use fresh_plugin").deny.has("fresh_plugin"))
})
test("new skill is discovered by summary and broad system/shared labels are not global",()=>{
  const rows=entries(["find-skills","design-system","tax-shared","tax-export","extra-topic"])
  rows[3].description="报关单申报"
  assert.deepEqual(skillsFor("chat",rows).map(e=>e.name),["find-skills"])
  assert.deepEqual(skillsFor(null,rows,"核对报关单").map(e=>e.name),["find-skills","tax-shared","tax-export"])
  assert.deepEqual(skillsFor(null,rows,"use extra-topic").map(e=>e.name),["find-skills","extra-topic"])
})
test("new add-on guidance is scoped, rules and SDK remain verbatim",()=>{
  const a={sections:["tools:sdk","computer-use:dsh-cua","mcp-resource-servers","orchid:help","orchid:safety","unknown:help"].map(name=>({name,text:"intact"})),
    contexts:[{name:"orchid:state"},{name:"orchid:policy"},{name:"orchid:required",required:true}]}
  const r={domain:"chat",plan:toolPlan([],"chat"),tools:[]}
  const b=routePresentation(a,r,["@local/dsh-orchid"])
  assert.deepEqual(b.sections.map(x=>x.text),["intact","intact","","","intact","intact"])
  assert.deepEqual(b.contexts.map(x=>x.name),["orchid:policy","orchid:required"])
  assert.equal(a.sections[3].text,"intact")
})
test("replay can display filtered counts without a live event map",()=>{
  const s=reduce(init(),{type:"user/message",data:{source:{kind:"skill-catalog",routerTotal:20,entries:entries(["find-skills"]),routerStep:{removed:9,mcp:4,sections:1}}}})
  assert.deepEqual(s.routing,{removed:9,mcp:4,sections:1,domain:null})
  assert.equal(s.skillTotal,20)
})
test("step savings use only recorded estimates, independent of cache or retries",()=>{
  const recorded=amount=>event("user/message",{source:{kind:"skill-catalog",entries:[],
    routerStep:{removed:1,mcp:1,sections:0,estimatedSaved:amount}}})
  const read=(...events)=>runtimeView(events.reduce(reduceRuntime,init())).routing?.estimatedSaved
  const h=header("x","m",["read"])
  const ok=[start(),recorded(233),h,event("assistant/attempt",{}),reply("x","m"),event("step/end",{})]
  assert.equal(read(...ok),233)
  assert.equal(read(...ok,start(2)),undefined)
  assert.equal(read(start(),recorded(0),h),0)
  assert.equal(read(start(),recorded(-1),h),undefined)
  assert.equal(read(start(),recorded(500)),null)
  assert.equal(read(start(),recorded(500),h,reply("x","other")),null)
})

test("calibration follows current headers, remains local to the view and respects missing data",()=>{
  const p="example-route",m="example-model"
  const observations=[{provider:p,model:m,native:[[83,47,23457,6865,82956],[83,47,23457,6317,81782]],
    ptc:[[83,47,23942,6865,97597],[83,47,23942,6317,87708],[83,47,23942,0,106046],[83,47,23942,0,58579]]}]
  const calibrated=state=>runtimeView(state,observations)
  const replay=(mode,tools,skills,extra=0)=>{
    const routerStep={removed:75,mcp:47,sections:extra?1:0,estimatedSaved:tools+skills+extra,basis:{mode,tools,skills}}
    return [start(),event("user/message",{source:{kind:"skill-catalog",entries:[],routerStep}}),
      header(p,m,mode==="ptc"?["run_code"]:["read"])].reduce(reduceRuntime,init())
  }
  const state=replay("native",18520,5253)
  assert.equal(runtimeView(state).routing.estimatedSaved,23773)
  const v=calibrated(state)
  assert.equal(v.routing.estimatedSaved,65169)
  assert.deepEqual(v.calibration,{confidence:"medium",samples:2})
  assert.equal(calibrated(replay("native",18520,5253,100)).routing.estimatedSaved,65269)
  assert.equal(calibrated(replay("ptc",18273,5253)).routing.estimatedSaved,71361)
  assert.equal(state.routing.estimatedSaved,23773)
  assert.deepEqual(calibrated(state),v)
  for(const h of [header("other",m,["read"]),header(p,"other",["read"])]) {
    const other=calibrated(reduceRuntime(state,h))
    assert.equal(other.routing.estimatedSaved,23773)
    assert.deepEqual(other.calibration,{confidence:"low",samples:0})
  }
  assert.equal(calibrated(reduceRuntime(state,header(p,m,["run_code"]))).routing.estimatedSaved,null)
  assert.equal(calibrated(reduceRuntime(state,reply(p,"other"))).calibration,undefined)
  assert.equal(calibrated(replay("native",100,20)).routing.estimatedSaved,120)
  assert.equal(calibrated(replay("native",18520,5253,6000)).calibration.confidence,"low")
  const reused=calibrated(replay("ptc",23942,0))
  assert.deepEqual(reused.calibration,{samples:2,confidence:"low",lower:58579,upper:106046})
  assert.deepEqual(calibrated(JSON.parse(JSON.stringify(state))),v)
})

test("profile calibration is optional, validated, and never shared across instances",async()=>{
  async function register(config) {
    let spec
    await apply({tools:{register(){}},on(){},effect(){},sessionProjections:{register:s=>{spec=s}}},config)
    return s=>spec.wire.viewSchema.parse(spec.wire.view(spec.stateSchema.parse(s)))
  }
  const routerStep={removed:8,mcp:4,sections:0,estimatedSaved:1200,basis:{mode:"native",tools:1000,skills:200}}
  const s=[start(),event("user/message",{source:{kind:"skill-catalog",entries:[],routerStep}}),
    header("demo","example-model",["read"])].reduce(reduceRuntime,init())
  const sample={provider:"demo",model:"example-model",native:[[8,4,1000,200,1500]]}
  const configured=await register({calibration:[sample]})
  const unconfigured=await register({})
  const invalid=await register({calibration:[{...sample,native:[[1,10,1000,200,999]]}]})
  assert.equal(configured(s).routing.estimatedSaved,1500)
  assert.equal(configured(s).calibration.confidence,"low")
  assert.equal(unconfigured(s).routing.estimatedSaved,1200)
  assert.equal(invalid(s).routing.estimatedSaved,1200)
  assert.equal(configured(s).routing.estimatedSaved,1500)
  assert.equal(s.routing.estimatedSaved,1200)
})

test("chat keeps discovery but excludes skills with unrelated generic suffixes",()=>{
  const rows=entries(["design-system","find-skills","dsh-doc","hithink-finance-shared"])
  assert.deepEqual(skillsFor("chat",rows).map(e=>e.name),["find-skills"])
})
test("MCP resource advice follows the selected server",()=>{
  assert(!toolPlan(entries(["read","plugin_market","plugin_manager"]),"chat").deny.has("plugin_market"))
  const plan=toolPlan(entries(["mcp__lia__start","mcp__orchid__get","read_mcp_resource"]),null,"use orchid")
  const a={sections:[{name:"mcp-resource-servers",text:'Servers: ["lia","orchid"].'}],contexts:[]}
  assert.equal(routePresentation(a,{plan,tools:plan.selected}).sections[0].text,'Servers: ["orchid"].')
})

test("a design task keeps image generation without pulling the Rhino server",()=>{
  const list=entries(["read","generate_image","mcp__rhino__get_viewport_image","mcp__rhino__start"])
  const plan=toolPlan(list,"design","做一张海报")
  assert.deepEqual([...plan.deny],["mcp__rhino__get_viewport_image","mcp__rhino__start"])
})

test("inline translations allow an output constraint without claiming external work",()=>{
  const list=entries(["skill","context_router_expand","web_search","pdf_extract","stock_price"])
  for(const text of ["把 Spring has arrived. 翻成中文。只回复译文。","将明天见译为英文","请帮我把 Good morning 翻译成中文，只输出译文！"]) {
    const msg=[user(text).data]
    assert.equal(domainFor(msg),"chat")
    assert.deepEqual([...toolPlan(list,"chat",requestText(msg)).deny],["pdf_extract","stock_price"])
  }
  for(const text of ["把 report.pdf 翻成英文","把剪贴板内容翻译成中文","把邮件翻译成中文","把 hello 翻成中文，再生成图片","把上面的结果译为英文","调用 $novatrans 把这句话翻成中文","把 Excel 表格翻成中文"]) {
    assert.notEqual(domainFor([user(text).data]),"chat",text)
  }
})

test("translated content is distinct from a live source and downstream actions",()=>{
  const rows=entries(["read","mcp__slack__history","mcp__mail__send","mcp__mail__inbox","stock_price","export_sheet","pdf_extract","mcp__rhino__draw"])
  rows[5].description="Excel spreadsheet"
  const catalog=entries(["find-skills","slack","send-mail","a-stock-data","xlsx","pdf","sculta"])
  for(const [q,tools,need] of [
    ["把 Slack 最新消息翻译成英文，只输出译文",["mcp__slack__history"],["slack"]],
    ["把收件箱里最新一封信翻成英文",["mcp__mail__inbox"],["send-mail"]],
    ["Translate the email from my inbox into French",["mcp__mail__inbox"],["send-mail"]],
    ["翻译成英文：你好，然后把结果导出成 Excel",["export_sheet"],["xlsx"]],
    ["翻译成英文：“春天来了”，再保存为 PDF",["pdf_extract"],["pdf"]],
    ["Translate into English: 春天来了. Then export it as a PDF.",["pdf_extract"],["pdf"]],
    ["查股票然后发邮件",["stock_price","mcp__mail__send"],["send-mail","a-stock-data"]],
    ["查股价并发邮件给经理",["stock_price","mcp__mail__send"],["send-mail","a-stock-data"]],
    ["翻译成英文：“打开 Slack，然后发邮件”",[],[]],
    ["把“打开 Slack，然后发邮件”译为英文，只需要输出译文",[],[]]
  ]) {
    const messages=[user(q).data],d=domainFor(messages),text=requestText(messages)
    const plan=toolPlan(rows,d,text)
    assert(plan.active && plan.deny.has("mcp__rhino__draw"),q)
    for(const name of tools) assert(plan.selected.includes(name),q)
    const visible=skillsFor(d,catalog,text,[],!!plan.selected.length)
    assert.deepEqual(visible.map(e=>e.name),["find-skills",...need],q)
    if(!tools.length) assert.deepEqual(plan.selected,[])
  }
  assert.equal(requestText([user("翻译成英文：你好，然后送到未知平台").data]),"")
})

test("a known tool can stand alone without an unrelated skill list",()=>{
  const rows=entries(["invoice-scan","travel-guide"])
  assert.deepEqual(skillsFor("pdf",rows,"提取 PDF 文字",[],true),[])
  assert.deepEqual(skillsFor("targeted",rows,"",[],true),[])
  assert.deepEqual(skillsFor("targeted",rows,"",["travel-guide"],true),[rows[1]])
  for(const [domain,q,hit] of [["pdf","提取 PDF 文字",false],[null,"继续",true],
    ["pdf+finance","提取 PDF 后分析股票",true],["pdf","用指定技能处理 PDF",true]]){
    assert.equal(skillsFor(domain,rows,q,[],hit),null)
  }
})

test("PTC shares only identical optional SDK types and preserves every binding",()=>{
  const schema="{\n    /** The full identifier of the document or item within the selected workspace. */\n    input: string;\n  }"
  const args=["read","doc_read","doc_view","doc_other"].map(n=>"  /** "+n+" */\n  "+n+": "+(n==="doc_other"?schema.replace("document","folder"):schema)+";").join("\n")
  const out=["read","doc_read","doc_view","doc_other"].map(n=>"  "+n+": string;").join("\n")
  const text="Program-only SDK bindings:\n\n```ts\ninterface ToolArgsMap {\n"+args+"\n}\n\ninterface ToolOutputMap {\n"+out+"\n}\n```"
  const r={plan:{active:true},tools:["doc_read","doc_view","doc_other"],estimateMode:"ptc",meter:{system:s=>s.length}}
  const render=(source,overrides={})=>routePresentation({contexts:[],sections:[{name:"tools:sdk",text:source,...overrides}]},r).sections[0].text
  const next=render(text)
  assert.equal(next,text.replace("doc_view: "+schema,'doc_view: ToolArgsMap["doc_read"]'))
  assert.equal(r.sdkDelta,text.length-next.length)
  assert.equal(r.omittedSections,0)
  assert.deepEqual(sdkIndex(next).map(t=>t.name),["read","doc_read","doc_view","doc_other"])
  assert.equal(render(next),next)
  assert.equal(render(text,{required:true}),text)
  assert.equal(render(text.slice(0,-3)),text.slice(0,-3))
  const quoted=text.replaceAll("doc_read",'"mcp__doc-store__read"').replaceAll("doc_view",'"mcp__doc-store__view"')
  r.tools=["mcp__doc-store__read","mcp__doc-store__view","doc_other"]
  const compressed=render(quoted)
  assert.equal(compressed,quoted.replace('"mcp__doc-store__view": '+schema,
    '"mcp__doc-store__view": ToolArgsMap["mcp__doc-store__read"]'))
  assert.deepEqual(sdkIndex(compressed).map(t=>t.name),["read",...r.tools])
  r.tools=["doc_read","doc_view","doc_other"]
  r.estimateMode="native"
  assert.equal(render(text),text)
})

test("PTC groups repeated optional signatures without changing field docs, binding names or fixed tools",()=>{
  const fields='{\n    /** Read the identifier for the current workspace. Preserve trailing zeroes. */\n    id: string;\n    format?: "json" | "text";\n  } & Record<string, JsonValue>'
  const names=['"mcp__docs-v2__export"',"sheet_rows","sheet_cells","sheet_headers","sheet_start"]
  const rows=["skill",...names].map(n=>"  /** "+n+" */\n  "+n+": "+(n==="sheet_start"?fields.replace("zeroes","spaces"):fields)+";").join("\n")
  const sdk="\ninterface ToolArgsMap {\n"+rows+"\n}\ninterface ToolOutputMap {\n"+rows+"\n}\n```"
  const r={domain:"spreadsheet",exporting:true,plan:{active:true},tools:names.map(n=>n.replaceAll('"','')),estimateMode:"ptc",meter:{system:s=>s.length}}
  const render=text=>routePresentation({contexts:[],sections:[{name:"tools:sdk",text}]},r).sections[0].text
  const out=render(sdk)
  assert.equal(r.sdkDelta,sdk.length-out.length)
  assert.equal(out.split(": Args1;").length,5)
  assert.equal(out.split(": Result1;").length,5)
  assert.equal(out.split("skill: "+fields).length,3)
  assert.equal(out.split("Preserve trailing spaces").length,3)
  assert(out.includes("type Result1 = "+fields+";"))
  assert(out.includes("type Args1 = "+fields.replace(' | "text";',' | "text"; // Only listed values. Omit if unsure.')+";"))
  assert.deepEqual(sdkIndex(out).map(t=>t.name),["skill",...r.tools])
  assert.equal(render(out),out)
  const collision=render("type Args1 = string;\n"+sdk)
  assert(!collision.includes(": Args1;"))
  assert(collision.includes('sheet_cells: ToolArgsMap["mcp__docs-v2__export"];'))
  assert(collision.length>out.length+"type Args1 = string;\n".length)
})

test("adding a PTC binding leaves fixed SDK members and their documentation in the prefix",()=>{
  const args="  /** Load instructions */\n  skill: {\n    name: string;\n  };"
  const opt="  /** Extract a report */\n  pdf_extract: { file: string };"
  const sdk=(a,b)=>"Program-only SDK bindings:\n\n```ts\ninterface ToolArgsMap {\n"+a+"\n}\n\ninterface ToolOutputMap {\n"+b+"\n}\n```"
  const original=sdk(opt+"\n"+args,"  pdf_extract: string;\n  skill: string;")
  const r={plan:{active:true},tools:["pdf_extract"],estimateMode:"ptc",meter:{system:s=>s.length}}
  const route=text=>routePresentation({contexts:[],sections:[{name:"tools:sdk",text}]},r).sections[0].text
  const next=route(original)
  assert.equal(next,sdk(args+"\n"+opt,"  skill: string;\n  pdf_extract: string;"))
  assert.equal(route(next),next)
  assert.equal(r.sdkDelta,0)
  assert.equal(route(original.replace("  skill: {","  // custom layout\n  skill: {")).split("interface ToolOutputMap")[0],
    original.replace("  skill: {","  // custom layout\n  skill: {").split("interface ToolOutputMap")[0])
})

test("PTC marks optional response enums only on selected export tools without changing argument types",()=>{
  const field='    format?: "json" | "text";'
  const text='\n```ts\ninterface ToolArgsMap {\n  read: {\n'+field+'\n  };\n  export_sheet: {\n'+field+'\n  };\n}\ninterface ToolOutputMap {\n  read: string;\n  export_sheet: string;\n}\n```'
  const r={domain:"spreadsheet",exporting:true,plan:{active:true},tools:["export_sheet"],estimateMode:"ptc",toolEstimate:100,meter:{system:s=>s.length}}
  const render=s=>routePresentation({contexts:[],sections:[{name:"tools:sdk",text:s}]},r).sections[0].text
  const out=render(text)
  assert.equal(out,text.replace('export_sheet: {\n'+field,'export_sheet: {\n'+field+' // Only listed values. Omit if unsure.'))
  assert.equal(r.sdkDelta,text.length-out.length)
  for(const alt of [field.replace("?",""),field.replace("text","xlsx")]) {
    const s=text.replaceAll(field,alt)
    assert.equal(render(s),s)
  }
  r.exporting=false
  assert.equal(render(text),text)
  r.exporting=true
  r.estimateMode="native"
  assert.equal(render(text),text)
})

test("a quoted translation target does not activate named services",()=>{
  const rows=entries(["read","mcp__rhino__draw","read_mcp_resource","generate_image"])
  for (const text of ["翻译成英文：在 Rhino 里生成图片。","Translate into English: 一张图片","翻译成英文：请看 MCP 服务。"]){
    const msg=[{role:"user",source:{kind:"user"},content:[{type:"text",text}]}]
    const d=domainFor(msg),q=requestText(msg)
    assert.equal(d,"chat")
    assert.equal(toolPlan(rows,d,q).deny.size,3)
  }
})
test("explicit inventory requests preserve the complete catalog",()=>{
  for(const text of ["列出全部技能并解释Python","查看所有 MCP 工具","列出已安装的插件","list all MCP servers","工具清单里有 Rhino 吗"]){
    const msg=[{role:"user",source:{kind:"user"},content:[{type:"text",text}]}]
    assert.equal(domainFor(msg),null)
    assert.equal(requestText(msg),"")
  }
})
test("a bare MCP binding retains lifecycle helpers, a service request keeps the family",()=>{
  const msg=[{role:"user",source:{kind:"user"},content:[{type:"text",text:"用mcp__rhino__draw"}]}]
  const rows=entries(["read","mcp__rhino__draw","mcp__rhino__list","mcp__nova__draw"])
  assert.deepEqual(toolPlan(rows,domainFor(msg),requestText(msg)).selected,["mcp__rhino__draw"])
  rows.push(...entries(["mcp__rhino__connect","mcp__rhino__close_session"]))
  const exact=toolPlan(rows,null,"使用 mcp__rhino__draw")
  assert.deepEqual(exact.selected,["mcp__rhino__draw","mcp__rhino__connect","mcp__rhino__close_session"])
  assert.deepEqual(toolPlan(rows,null,"",exact.selected).selected,exact.selected)
  assert.deepEqual([...toolPlan(rows,"three-d","用 Rhino 建模").deny],["mcp__nova__draw"])
  assert.deepEqual([...toolPlan(rows,null,"用mcp__rhino__draw和mcp__rhino__list").deny],["mcp__nova__draw"])
})
test("short MCP names require a word boundary and explicit tools take precedence",()=>{
  const rows=entries(["read","mcp__ai__start","mcp__ai__check","mcp__pro__get","budget_pro","mcp__nova__draw"])
  for(const q of ["send email","paint a design","project review"]) assert.equal(toolPlan(rows,null,q).active,false)
  assert.deepEqual(toolPlan(rows,null,"用ai检查").selected,["mcp__ai__start","mcp__ai__check"])
  assert.deepEqual(toolPlan(rows,null,"use budget_pro").selected,["budget_pro"])
})
test("an MCP without resources does not advertise unrelated servers",()=>{
  const plan=toolPlan(entries(["mcp__nova__quote","read_mcp_resource"]),null,"use nova")
  const a={sections:[{name:"mcp-resource-servers",text:'Servers: ["other"].'}],contexts:[]}
  assert.equal(routePresentation(a,{plan,tools:plan.selected}).sections[0].text,"")
})
