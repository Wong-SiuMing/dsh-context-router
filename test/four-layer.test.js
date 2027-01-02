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
test("PTC exports follow dispatches, not code shape or unexecuted delivery text",()=>{
  const code='const rows="sample-only"; await tools.skill({name:"xlsx"}); inspect(await tools.export_sheet({input:rows})); // tools.present({})'
  const base=[start(),sdk(rawSdk(["skill","export_sheet","present"])),catalog("xlsx"),
    header("x","m",["run_code"]),reply("x","m"),
    event("tool/call",{name:"run_code",callId:"outer",arguments:JSON.stringify({code})})]
  const measure=(...calls)=>runtimeView([...base,...calls,event("tool/result",{message:{source:{callId:"outer"}}}),event("step/end",{})].reduce(reduceRuntime,init()))
  const called=view=>view.items.filter(x=>x.used).map(x=>x.name).sort()
  assert.deepEqual(called(measure()),[])
  const result=measure(inner("skill",{name:"xlsx"}),inner("export_sheet",{input:"sample-only"}))
  assert.deepEqual(called(result),["export_sheet","skill","xlsx"])
  assert.equal(result.untracked,false)
  assert(!JSON.stringify(result).includes("sample-only"))
})
test("repeat dispatches leave the projection alone while distinct skills and native durations still update",()=>{
  const s=[start(),sdk(rawSdk(["read","skill"])),catalog("xlsx","docx"),header("p","m",["run_code"]),
    inner("read"),inner("skill",{name:"xlsx"})].reduce(reduceRuntime,init())
  assert.equal(reduceRuntime(s,inner("read")),s)
  assert.equal(reduceRuntime(s,inner("skill",'{"name":"xlsx"}')),s)
  const changed=reduceRuntime(s,inner("skill",{name:"docx"}))
  assert.deepEqual(changed.actual,["sdk:read","sdk:skill","skill:xlsx","skill:docx"])
  assert.deepEqual(s.actual,["sdk:read","sdk:skill","skill:xlsx"])
  const missing=reduceRuntime(changed,inner("skill",{name:"other"}))
  assert(runtimeView(missing).untracked)
  assert.equal(reduceRuntime(missing,inner("other")),missing)
  const result=(id,time)=>event("tool/result",{message:{source:{callId:id}}},time)
  const native=[start(),header("p","m",["read"]),call("read"),result("outer",2430),
    event("tool/call",{name:"read",callId:"again"},2500),result("again",2590)].reduce(reduceRuntime,init())
  assert.equal(native.toolMs,120)
  assert.deepEqual(native.actual,["native:read"])
})

test("advanced panel labels and filters reflect records in both languages",async()=>{
  let factory,component,labels,toggle,search,cursor
  const state=[],buttons=new Map()
  globalThis.window={__ModuleLoader__:{load:entry=>{factory=entry.factory}}}
  try {await import("../client.js")} finally {delete globalThis.window}
  const React={
    useState(v){
      const i=cursor++
      if(i>=state.length)state[i]=v
      return [state[i],value=>{state[i]=value}]
    },
    createElement(tag,props,...children) {
      if(typeof tag==="function")return tag(props)
      if(tag==="details" && props?.onToggle && props.open===undefined)toggle=props.onToggle
      if(tag==="input")search=props.onChange
      if(tag==="button")buttons.set(children[0],props.onClick)
      return children.flat(Infinity).filter(Boolean).join(" ")
    }
  }
  factory(id=>{assert.equal(id,"react");return React}).apply({
    effect:fn=>fn(),locale:{register:(_,l)=>{labels=l}},
    slots:{inject:(_,fn)=>fn(),register:(_,c)=>{component=c}}
  })
  const v=runtimeView([start(),header("x","m",["read","stock_price"]),reply("x","m"),call("read"),event("step/end",{})].reduce(reduceRuntime,init()))
  for(const lang of ["zh","en"]){
    state.length=0
    const render=()=>{
      cursor=0;buttons.clear()
      return component({useProjection:()=>v,t:key=>{assert(labels[lang][key],key);return labels[lang][key]}})
    }
    assert.doesNotMatch(render(),/stock_price/)
    assert.equal(buttons.size,0)
    toggle({currentTarget:{open:true}})
    assert.match(render(),/stock_price/)
    v.routing=null
    assert(render().includes(labels[lang].estimatedSaved+" —"))
    v.routing={removed:1,mcp:1,sections:0,estimatedSaved:0}
    assert(render().includes(labels[lang].estimatedSaved+" 0 tokens"))
    v.routing={removed:1,mcp:0,sections:0,estimatedAdded:86}
    assert(render().includes(labels[lang].estimatedAdded+" ≈ 86 tokens"))
    v.routing={removed:1,mcp:1,sections:0,estimatedSaved:731}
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
    assert(render().includes(labels[lang].turnInput+" 4,208 tokens"))
    assert(render().includes(labels[lang].turnHits+" 24.3%"))
    assert(render().includes(labels[lang].turnMiss+" 3,184 tokens"))
    assert.doesNotMatch(render(),/遗漏|模拟|模拟值|Suggested|Missed|simulation/i)
    buttons.get(labels[lang].used)()
    assert.doesNotMatch(render(),/stock_price/)
    buttons.get(labels[lang].unused)()
    assert.match(render(),/stock_price/)
    search({target:{value:"no-match"}})
    assert.doesNotMatch(render(),/stock_price/)
    toggle({currentTarget:{open:false}})
    assert.doesNotMatch(render(),/stock_price/)
    toggle({currentTarget:{open:true}})
    assert.doesNotMatch(render(),/stock_price/)
    search({target:{value:labels[lang].finance}})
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
import {toolPlan,routePresentation,routeCatalog} from "../live.js"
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

test("PTC independent refresh keeps order only for an identical set and always reads current types",()=>{
  const render=(names,previous,field="string")=>{
    const rows=t=>names.map(name=>"  "+name+": "+t+";").join("\n")
    const text="\ninterface ToolArgsMap {\n"+rows(field)+"\n}\ninterface ToolOutputMap {\n"+rows("number")+"\n}\n"+"```"
    const r={plan:{active:true},tools:names,estimateMode:"ptc",previousOrder:previous,meter:{system:s=>s.length}}
    const result=routePresentation({contexts:[],sections:[{name:"tools:sdk",text}]},r)
    return {text:result.sections[0].text,order:r.sdkOrder}
  }
  const a=render(["stock_price","stock_history"])
  const b=render(["stock_history","stock_price"],a.order)
  assert.deepEqual(b,a)
  const changed=render(["stock_history","stock_price"],a.order,"boolean")
  assert.match(changed.text,/stock_price: boolean;/)
  assert.notEqual(changed.text,a.text)
  const swapped=render(["mail_search","stock_price"],a.order)
  assert.deepEqual(swapped.order,["mail_search","stock_price"])
  assert(!swapped.text.includes("stock_history"))
  assert.deepEqual(render(["mail_search","stock_price","stock_history"],a.order).order,
    ["mail_search","stock_price","stock_history"])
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

test("catalog reuse checks instructions, invocation flags and visible content",()=>{
  let prior
  const session={surface:{nodes:[1]},eventAt:()=>prior}
  const send=(rule="Use skills",invocable=true)=>{
    const source={kind:"skill-catalog",form:"catalog",entries:[
      {name:"xlsx",description:"Excel spreadsheets",invocation:{modelInvocable:invocable}},
      {name:"imagegen",description:"generate images"}]}
    const text=["<system-reminder>",rule,"<available_skills>","- `xlsx`: Excel spreadsheets","- `imagegen`: generate images","</available_skills>","</system-reminder>"].join("\n")
    const r={agent:{session},domain:"spreadsheet",skills:[],plan:{selected:["export_sheet"]},removed:1,mcp:0,omittedSections:0}
    return routeCatalog({kind:"enter",messages:[{role:"user",source,content:[{type:"text",text}]}]},r,[user("Export as Excel").data]).messages
  }
  prior=event("user/message",send()[0])
  assert.equal(prior.data.source.entries.length,1)
  assert.equal(send().length,0)
  assert.match(send("Updated guidance")[0].content[0].text,/Updated guidance/)
  assert.equal(send(undefined,false)[0].source.entries[0].invocation.modelInvocable,false)
  session.surface.nodes=[]
  assert.equal(send().length,1)
})

test("PTC linked growth preserves the prior order in both maps without reviving absent tools",()=>{
  const sdk=names=>"SDK\n"+rawSdk(names)+"\n```"
  const render=(tools,sdkOrder)=>{
    const r={plan:{active:true},tools,estimateMode:"ptc",sdkOrder}
    const text=routePresentation({contexts:[],sections:[{name:"tools:sdk",text:sdk([...tools,"skill"])}]},r).sections[0].text
    return [text,r.sdkOrder]
  }
  const [,prior]=render(["stock_price"])
  const tools=["export_sheet","stock_price"]
  assert.equal(render(tools,prior)[0],sdk(["skill","stock_price","export_sheet"]))
  assert.equal(render(tools)[0],sdk(["skill",...tools]))
  assert.equal(render(["export_sheet"],prior)[0],sdk(["skill","export_sheet"]))
})

test("turn counters handle cache writes, retries, repeated endings, missing receipts and reset",()=>{
  const end=event("step/end",{})
  const answer=reply("x","m")
  answer.data.usage.cacheWriteTokens=300
  let s=[start(),header("x","m",["read"]),event("assistant/attempt",{}),answer,end,end,
    start(2),reply("x","m",2),event("step/end",{step:1,turn:1}),end,start(3),end].reduce(reduceRuntime,init())
  assert.deepEqual(runtimeView(s).turnStats,{lastStep:3,steps:2,skipped:1,input:8716,read:2048,output:194,retries:1})
  assert.equal(s.totals.inputTokens,8716)
  const missing=reply("x","m",4)
  missing.data.usage={inputTokens:40}
  s=[start(4),missing,end].reduce(reduceRuntime,s)
  assert.equal(s.turnStats.read,null)
  assert.equal(s.totals.readTokens,null)
  assert.equal([start(5),reply("x","m",5),end].reduce(reduceRuntime,s).totals.readTokens,null)
  assert.equal(s.turnStats.output,null)
  s=reduceRuntime(s,event("step/start",{step:1,turn:2}))
  assert.equal(s.turnStats.steps,0)
  assert.equal(s.turnStats.input,0)
  assert.equal(s.totals.inputTokens,8756)
})

test("automatic calibration trims an isolated outlier, explicit overrides win",()=>{
  const provider="demo",model="sample"
  const routerStep={removed:83,mcp:47,sections:0,estimatedSaved:23942,basis:{mode:"ptc",tools:23942,skills:0}}
  const s=[start(),event("user/message",{source:{kind:"skill-catalog",entries:[],routerStep}}),
    header(provider,model,["run_code"])].reduce(reduceRuntime,init())
  const rows=[40000,41000,42000].map(n=>[83,47,23942,0,n])
  const get=(pairs,manual)=>runtimeView(s,manual,{samples:()=>pairs})
  assert.equal(get(rows.slice(0,2)).calibration.source,"auto")
  assert.equal(get([...rows,[83,47,23942,0,80000]]).calibration.confidence,"low")
  assert.equal(get(rows).calibration.source,"auto")
  assert.equal(get(rows).routing.estimatedSaved,41000)
  assert.equal(get([[83,47,23942,0,80000],...rows,rows[0],rows[1]]).calibration.samples,5)
  assert.equal(get(rows,[{provider,model,ptc:[rows[0]]}]).routing.estimatedSaved,40000)
  const sample=n=>[83,47,23942,0,n]
  for(const tail of [1000,100000]) {
    const trial=get([...rows,sample(tail),sample(43000)])
    assert.equal(trial.routing.estimatedSaved,41500)
    assert.equal(trial.calibration.source,"auto")
    assert.equal(trial.calibration.samples,4)
  }
  assert.equal(get([...rows,sample(91000),sample(90000)]).calibration.confidence,"low")
  assert.equal(get([...rows,sample(8000),sample(95000)]).calibration.confidence,"low")
  assert.equal(get(rows,[{provider,model,ptc:[...rows,sample(43000),sample(120000)]}]).calibration.samples,5)
})

test("collect all matching overrides and otherwise use recent calibration",()=>{
  const route={provider:"demo",model:"sample"}
  const routerStep={removed:20,mcp:10,sections:0,estimatedSaved:3000,basis:{mode:"native",tools:2000,skills:1000}}
  const s=[start(),event("user/message",{source:{kind:"skill-catalog",entries:[],routerStep}}),
    header(route.provider,route.model,["read"])].reduce(reduceRuntime,init())
  const row=value=>[20,10,2000,1000,value]
  const recent=[4000,4100,4200].map(row)
  const unrelated=[{...route,provider:"other",native:recent},{...route,ptc:recent},{...route,native:[[1,0,128,0,123]]}]
  const get=(manual,pairs)=>runtimeView(s,manual,{samples:()=>pairs})
  for(const manual of [[],unrelated]) {
    assert.equal(get(manual,recent.slice(1)).routing.estimatedSaved,4150)
    assert.equal(get(manual,[...recent,row(9000)]).routing.estimatedSaved,4150)
    assert.equal(get(manual,recent).routing.estimatedSaved,4100)
  }
  const manual=[...unrelated,{...route,native:[row(6000)]},{...route,native:[row(6200)]}]
  const v=get(manual,recent)
  assert.equal(v.routing.estimatedSaved,6100)
  assert.deepEqual(v.calibration,{samples:2,confidence:"medium"})
})

test("quoted search terms and labels do not introduce unrelated capabilities",()=>{
  const tools=entries(["read","mcp__siyuan__search","mcp__siyuan__list","mcp__mail__search",
    "stock_price","xlsx_read","pdf_extract","mcp__rhino__draw","generate_image"])
  const skills=entries(["find-skills","siyuan-notes","a-stock-data","xlsx","sculta","pdf"])
  for(const [q,required,exclude] of [
    ["在思源笔记中搜索“股票行情”",["mcp__siyuan__search"],["stock_price","a-stock-data"]],
    ["在思源笔记中检索「Rhino 建模」并导出 Excel",["mcp__siyuan__search","xlsx_read","xlsx"],["mcp__rhino__draw","sculta"]],
    ['Search my notes for "stock price"',["mcp__siyuan__search"],["stock_price","a-stock-data"]],
    ['Search my inbox for "stock price"',["mcp__mail__search"],["stock_price","a-stock-data"]],
    ["生成一张海报，标题为“股票行情”",["generate_image"],["stock_price"]],
    ["把“股票行情”写入 Excel 单元格",["xlsx_read","xlsx"],["stock_price","a-stock-data"]],
    ["在思源笔记中搜索“Excel”，再查一下苹果股价",["mcp__siyuan__search","stock_price","a-stock-data"],["xlsx_read","xlsx"]],
    ["在思源笔记里搜索“行情”并生成 PDF",["mcp__siyuan__search","pdf_extract","pdf"],["stock_price"]],
  ]) {
    const msg=[user(q).data], text=requestText(msg), domain=domainFor(msg)
    const plan=toolPlan(tools,domain,text)
    const names=[...plan.selected,...(skillsFor(domain,skills,text,[],true)??skills).map(x=>x.name)]
    for(const key of required) assert(names.includes(key),q+" "+key)
    for(const key of exclude) assert(!names.includes(key),q+" "+key)
    assert.equal(msg[0].content[0].text,q)
  }
  for(const q of ["使用“Rhino”建模","用思源笔记整理“股票行情”","在思源笔记中搜索“mcp__rhino__draw”","在思源笔记里搜索“Excel”里的数据"]) {
    const msg=[user(q).data]
    assert(!requestText(msg) || requestText(msg).includes("“"),q)
  }
})

test("short text-only requests stay closed, named and external work stays available",()=>{
  const classify=q=>domainFor([user(q).data])
  for(const q of [
    "把“天气真好。”翻译成英文。只要译文。",
    "请拟一份通知，写明开始时间。",
    "上面的两笔支出合计多少？",
    "不用再查，按刚才的报价计算差额。",
    "地点改成图书馆二楼，会议定于明早八点，请用一句话确认时间地点。",
    "把重点列出来，仅用对话里的内容。",
    "列一份不超过 80 字的清单，不要提及行情。"
  ]) assert.equal(classify(q),"chat",q)
  for(const q of [
    "请记住我的项目地址，以后按此送达，用一句话确认地点。", "算一下这张发票一共多少元", "从附件提取上面的金额合计多少？",
    "写一份通知，发给同事", "把上面的一共多少写入 Excel", "把刚才的两项合计多少，顺便订票",
    "用 mcp__nova__add 计算刚才的差额", "查一下气温，用一句话确认",
    "请用报销插件计算上面的差额", "刚才的订单一共多少元并且提交付款"
  ]) assert.notEqual(classify(q),"chat",q)
  assert.equal(classify("换个话题，查一下明天的天气"),"weather")
  assert.equal(classify("在思源笔记里搜索“天气”"),"notes")
  const rows=entries(["mcp__weather__now","mcp__weather__forecast","mcp__mail__search","web_search"])
  const plan=toolPlan(rows,"weather","天气")
  assert.deepEqual([...plan.deny],["mcp__mail__search"])
})

test("a text interlude reuses only a still-identical visible shortlist",()=>{
  let prior
  const session={surface:{nodes:[1]},eventAt:()=>prior}
  const emit=(domain,description)=>{
    const source={kind:"skill-catalog",form:"catalog",entries:[
      {name:"xlsx",description},{name:"imagegen",description:"images"}]}
    const text=["Use skills","<available_skills>","- `xlsx`: "+description,
      "- `imagegen`: images","</available_skills>"].join("\n")
    const r={agent:{session},domain,skills:[],plan:{selected:[]},removed:1,mcp:0,omittedSections:0}
    return routeCatalog({kind:"enter",messages:[{role:"user",source,content:[{type:"text",text}]}]},r,[user(domain==="chat"?"你好":"导出 Excel").data]).messages
  }
  prior=event("user/message",emit("spreadsheet","Excel")[0])
  assert.equal(prior.data.source.entries.length,1)
  assert.equal(emit("chat","Excel").length,0)
  assert.equal(emit("chat","Excel v2").length,1)
  session.surface.nodes=[]
  assert.equal(emit("chat","Excel").length,1)
})

test("a recent working set never preloads skills, survives a return and expires on changes",()=>{
  let prior
  const session={surface:{nodes:[1]},eventAt:()=>prior}
  const entries=["mail","weather","siyuan","xlsx","pdf","imagegen","travel"].map(name=>({
    name,description:name,invocation:{modelInvocable:true,userInvocable:true}
  }))
  const emit=(domain,reuse=false,extra=new Set())=>{
    const source={kind:"skill-catalog",form:"catalog",entries:structuredClone(entries)}
    const text=["A skill is a reusable set of task-specific instructions. The following skills are available in this session:","<available_skills>",...source.entries.map(x=>"- `"+x.name+"`: "+x.description),"</available_skills>"].join("\n")
    const r={agent:{session},domain,reuse,extra,menuReceipt:reuse?2:domain==="chat"?1:null,skills:[],plan:{selected:["lookup"],target:"lookup"},removed:1,mcp:0,omittedSections:0}
    const result=routeCatalog({kind:"enter",messages:[{role:"user",source,content:[{type:"text",text}]}]},r,[])
    if(result.messages.length)prior=event("user/message",result.messages[0])
    return {names:result.messages[0]?.source.entries.map(e=>e.name),active:r.skills}
  }
  session.surface.nodes.push(2)
  assert.deepEqual(emit("mail").names,["mail"])
  assert.equal(emit("mail",true).names,undefined)
  assert.deepEqual(emit("weather"),{names:["mail","weather"],active:["weather"]})
  assert.deepEqual(emit("mail"),{names:undefined,active:["mail"]})
  // A bound tool was requested after the initial turn. The visible menu
  // need not shrink if the matching subset and its permissions still agree.
  const extra=new Set(["mcp__mail__inbox"])
  assert.deepEqual(emit("mail",false,extra),{names:undefined,active:["mail"]})
  entries[1].invocation.modelInvocable=false
  assert.deepEqual(emit("mail",false,extra).names,["mail"])
  assert.equal(emit("mail").names,undefined)
  entries[1].invocation.modelInvocable=true
  emit("mail",true)
  emit("weather")
  emit("notes")
  emit("spreadsheet")
  assert.equal(emit("pdf").names.length,5)
  assert.deepEqual(emit("image").names,["imagegen"])
  emit("image",true)
  session.surface.nodes=[1]
  assert.deepEqual(emit("weather").names,["weather"])
  assert.equal(emit("chat").names,undefined)
  assert.deepEqual(emit("notes"),{names:["siyuan","weather"],active:["siyuan"]})
  session.surface.nodes=[]
  assert.deepEqual(emit("mail").names,["mail"])
})

test("only an explicitly continuing session may retain a small initial skill list",()=>{
  const source={kind:"skill-catalog",form:"catalog",entries:[{name:"xlsx",description:"spreadsheets"}]}
  const text=["<system-reminder>","Use skills","<available_skills>","- `xlsx`: spreadsheets","</available_skills>","</system-reminder>"].join("\n")
  const decision={kind:"enter",messages:[{role:"user",source,content:[{type:"text",text}]}]}
  const send=(continuing,size)=>{
    const r={agent:{session:{}},domain:"chat",skills:[],continuing,plan:{selected:[]},
      meter:{message:m=>m.source.entries.length?size:100}}
    return routeCatalog(decision,r,[user("本次对话中请用一句话确认").data]).messages[0].source.entries.length
  }
  assert.equal(send(true,300),1)
  assert.equal(send(true,301),0)
  assert.equal(send(false,250),0)
  assert.equal(send(true,NaN),0)
  assert.equal(toolPlan(entries(["stock_price","skill","context_router_expand"]),"chat").deny.has("stock_price"),true)
})

test("recall does not re-open a file or suppress an actual fresh request",()=>{
  const classify=q=>domainFor([user(q).data])
  assert.equal(classify("之前保存股价的 Excel 叫什么？直接根据前文回答。"),"chat")
  for(const text of ["先打开上次的 Excel，直接根据前文回答。","查询最新股价，直接根据前文回答。",
    "请使用上次的 mcp__mail__search，直接根据前文回答。","重新生成之前的 Excel，直接根据前文回答。"])
    assert.notEqual(classify(text),"chat")
})

test("MCP initial, recovery and carried requests close over the same visible lifecycle helpers",()=>{
  const wanted="mcp__Mail__search", helper="mcp__Mail__connect", close="mcp__Mail__close_session"
  for(const present of [[],[helper],[close],[helper,close]]) {
    const rows=entries(["skill",wanted,...present,"mcp__Mail__send","mcp__other__connect","mcp__other__search"])
    for(const list of [rows,[...rows].reverse()]){
      const initial=toolPlan(list,null,"use "+wanted)
      const recovered=toolPlan(list,"targeted","",[],new Set([wanted]))
      const carried=toolPlan(list,null,"",initial.selected)
      for(const plan of [initial,recovered,carried]){
        assert.deepEqual(new Set(plan.selected),new Set([wanted,...present]))
        assert.deepEqual(plan.servers,new Set(["Mail"]))
        assert(plan.deny.has("mcp__Mail__send"))
      }
    }
  }
})

test("a conflicting or interrupted response has no attributable request or settled usage",()=>{
  const good=reply("a","m")
  for(const sequence of [
    [event("request/context",{provider:"b",model:"m"}),good],
    [reply("a","other")],
    [{...good,data:{...good.data,interrupted:true}}]
  ]) {
    const s=[start(),header("a","m",["read"]),...sequence,event("step/end",{})].reduce(reduceRuntime,init())
    const v=runtimeView(s)
    for(const field of ["inputTotal","input","output","cache","cacheWrite"]) assert.equal(v[field],null,field)
    assert.equal(v.turnStats.steps,0)
    assert.equal(v.turnStats.skipped,1)
    assert.equal(v.totals.inputTokens,undefined)
  }
})

test("a repeated or late step cannot re-open settled counters or overwrite a newer turn",()=>{
  const end=event("step/end",{})
  const base=[start(),header("a","m",["read"]),reply("a","m"),end,
    event("step/start",{turn:2,step:1}),{...reply("a","m"),data:{...reply("a","m").data,turn:2}},end].reduce(reduceRuntime,init())
  const late=[start(),reply("a","m"),event("step/end",{turn:1,step:1})].reduce(reduceRuntime,base)
  assert.deepEqual(late,base)
  assert.deepEqual(reduceRuntime(base,event("step/start",{turn:2,step:1})),base)
})

test("late retries, calls and tagged declarations cannot rewrite a finished step",()=>{
  for(const answered of [true,false]) {
    const settled=[start(),header("p","m",["read"]),...(answered?[reply("p","m")]:[]),
      event("step/end",{})].reduce(reduceRuntime,init())
    for(const type of ["assistant/attempt","tool/call","tool/ptc-dispatch","tool/result"]) {
      for(const id of [{},{turn:1,step:1}]) {
        const late=event(type,{...id,name:"read",callId:"late"})
        assert.equal(reduceRuntime(settled,late),settled,type)
      }
    }
    const old=[header("old","m",[]),event("request/context",{provider:"old",model:"m"}),
      catalog("obsolete"),sdk(rawSdk(["obsolete"]))]
    for(const message of old) {
      Object.assign(message.data,{turn:1,step:1})
      for(const s of [settled,reduceRuntime(settled,start(2)),reduceRuntime(settled,event("step/start",{turn:2,step:1}))])
        assert.equal(reduceRuntime(s,message),s,message.type)
    }
    // DSH can announce the next request before step/start.
    for(const id of [{},{turn:1,step:2}]) {
      const next=header("next","m",["read"])
      Object.assign(next.data,id)
      const s=[next,start(2),reply("next","m",2),event("step/end",{})].reduce(reduceRuntime,settled)
      assert.equal(s.route.provider,"next")
      assert.equal(s.turnStats.steps,Number(answered)+1)
    }
  }
})

test("optional usage totals reject double-counted cache without inferring missing output",()=>{
  for(const [fields,expected] of [
    [{inputTokens:undefined,outputTokens:10,totalTokens:90},null],
    [{outputTokens:10,totalTokens:110},null],
    [{outputTokens:10,totalTokens:195},185],
    [{outputTokens:10},185],
    [{totalTokens:195},185],
    [{totalTokens:100},null],
    [{outputTokens:10,totalTokens:195.5},null]
  ]) {
    const answer=reply("p","m")
    answer.data.usage={inputTokens:100,cacheReadTokens:80,cacheWriteTokens:5,...fields}
    const s=[start(),header("p","m",["read"]),answer,event("step/end",{})].reduce(reduceRuntime,init())
    assert.equal(runtimeView(s).inputTotal,expected)
    if(expected===null) assert.equal(runtimeView(s).output,null)
    assert.equal(s.turnStats.skipped,Number(expected===null))
    assert.equal(s.totals.inputTokens,expected??undefined)
    assert.equal(s.totals.readTokens,expected===null?undefined:80)
  }
})

test("additional guidance has a nonnegative cost on the wire and after replay",async()=>{
  let spec
  await apply({tools:{register(){}},on(){},effect(){},sessionProjections:{register:s=>{spec=s}}})
  const {metricsByStep}=await import("../live.js")
  const rows=entries(["imagegen","xlsx"])
  const menu={source:{kind:"skill-catalog",form:"catalog",entries:rows},content:[{type:"text",text:
    ["<available_skills>",...rows.map(e=>"- `"+e.name+"`: "+e.description),"</available_skills>"].join("\n")}]}
  const r={agent:{session:{}},domain:"chat",skills:[],meter:{message:()=>5},
    toolEstimate:20,skillEstimate:0,sectionEstimate:-120,removed:1,mcp:0,omittedSections:0,estimateMode:"ptc"}
  const routed=routeCatalog({kind:"enter",messages:[menu]},r,[])
  const step=start(),record=event("user/message",routed.messages[0])
  metricsByStep.set(step,record.data.source.routerStep)
  for(const input of [[step],[start(),structuredClone(record)]]) {
    const s=[...input,header("a","m",["run_code"])].reduce(reduceRuntime,init())
    spec.stateSchema.parse(s)
    const view=spec.wire.viewSchema.parse(spec.wire.view(s))
    assert.equal(view.routing.estimatedAdded,100)
    assert.equal(view.routing.estimatedSaved,undefined)
    assert.equal(runtimeView(reduceRuntime(s,reply("a","other"))).routing.estimatedAdded,null)
  }
})

test("tool facts revalidate in-place renames and exclude unrelated session writes",()=>{
  const rows=entries(["read","mcp__acct__query","mcp__acct__connect","mcp__acct__close_order","mcp__acct__session_delete","mcp__other__start","mcp__acct__open_position","mcp__acct__close_ticket","mcp__acct__start_job"])
  const select=()=>toolPlan(rows,null,"mcp__acct__query").selected
  assert.deepEqual(select(),["mcp__acct__query","mcp__acct__connect"])
  rows[2].name="mcp__other__connect"
  rows[5].name="mcp__acct__open_session"
  assert.deepEqual(select(),["mcp__acct__query","mcp__acct__open_session"])
  rows[5].name="mcp__acct__send"
  assert.deepEqual(select(),["mcp__acct__query"])
  rows.splice(5,1)
  assert.deepEqual(select(),["mcp__acct__query"])
})

test("settlement is idempotent across route, mode, interruption, retry, stream and counter variants",async()=>{
  let spec
  await apply({tools:{register(){}},on(){},effect(){},sessionProjections:{register:s=>{spec=s}}})
  const yesNo=[true,false]
  for(const ptc of yesNo) for(const conflict of yesNo) for(const interrupted of yesNo)
    for(const retry of yesNo) for(const malformed of yesNo)
    for(const [usage,total] of [
      [{inputTokens:30,cacheReadTokens:0,cacheWriteTokens:5},35],
      [{inputTokens:9},9],
      [{inputTokens:10,cacheReadTokens:-1},null],
      [{inputTokens:4,cacheWriteTokens:0.5},null],
      [{inputTokens:Number.MAX_SAFE_INTEGER,cacheReadTokens:1},null],
      [{inputTokens:8,outputTokens:-1},null]
    ]) {
      const response=reply("local",conflict?"other":"m")
      Object.assign(response.data,{interrupted,usage})
      if(malformed) response.data.stream=[{type:"text-chunks",texts:[null]}]
      const end=event("step/end",{turn:1,step:1})
      const events=[start(),header("local","m",ptc?["run_code"]:["skill"]),
        ...(retry?[event("assistant/attempt",{})]:[]),response,end,end]
      const s=events.reduce(reduceRuntime,init())
      const v=spec.wire.viewSchema.parse(spec.wire.view(spec.stateSchema.parse(s)))
      const expected=conflict||interrupted?null:total
      assert.equal(v.inputTotal,expected)
      assert.equal(v.turnStats.input,expected??0)
      assert.equal(v.turnStats.steps,Number(expected!==null))
      assert.equal(v.turnStats.skipped,Number(expected===null))
      assert.equal(v.turnStats.retries,Number(retry))
      if(malformed) assert.equal(v.firstMs,null)
    }
})

test("PTC signature layout preserves other declarations and rejects broken blocks",()=>{
  const prefix="Program-only SDK bindings:\n\n```ts\ndeclare class ToolCallError extends Error {}\n```"
  const block=(key,desc)=>"\n\nAvailable `run_code` tool `"+key+"`:\n\n"+desc+
    "\n```ts\ntools."+key+": (args: unknown) => Promise<string>\n```"
  const other=block("mail_search","Search mail")
  const expand=block("context_router_expand","Request missing tool/skill by query for next step. After no match use full=true.")
  const text=prefix+other+expand
  const r={plan:{active:true},tools:["mail_search"],estimateMode:"ptc",toolEstimate:0,meter:{system:s=>s.length}}
  const render=(text,required=false)=>routePresentation({contexts:[],sections:[{name:"tools:sdk",text,required}]},r).sections[0].text
  const out=render(text)
  assert(out.startsWith(prefix+other))
  assert(out.endsWith("tools.context_router_expand: (args: {query?:string; full?:boolean}) => Promise<string>\n```"))
  assert.deepEqual(sdkIndex(out).map(t=>t.name),["mail_search","context_router_expand"])
  assert.equal(r.sdkDelta,text.length-out.length)
  assert(r.sdkDelta<0)
  assert.equal(render(out),out)
  assert.equal(render(text,true),text)
  for(const broken of [text.slice(0,-1),text+other,text.replace("tools.mail_search","tools.mail_write"),
    text.replace("declare class","declare type"),text.replace("Search mail","Search mail\n```ts\ntools.broken: bad\n```")]) {
    assert.equal(sdkIndex(broken),null)
    assert.equal(render(broken),broken)
  }
  r.meter.system=()=>-1
  render(text)
  assert.equal(r.sdkDelta,null)
})

test("unknown resource list syntax leaves the server section and SDK selection intact",()=>{
  const r={plan:{active:true,servers:new Set(["notes"]),allowResources:true},tools:[],meter:{system:s=>s.length}}
  const server={name:"mcp-resource-servers",text:"Servers: [notes, not JSON]."}
  const out=routePresentation({contexts:[],sections:[server,{name:"genui:notes",text:"optional"}]},r)
  assert.equal(out.sections[0],server)
  assert.equal(out.sections[1].text,"")
  assert.equal(r.omittedSections,1)
})

test("invalid step boundaries cannot corrupt the wire or attach later usage to the last step",async()=>{
  let spec
  await apply({tools:{register(){}},on(){},effect(){},sessionProjections:{register:s=>{spec=s}}})
  const settled=[start(),header("p","m",["read"]),reply("p","m"),event("step/end",{})].reduce(reduceRuntime,init())
  for(const value of [null,undefined,NaN,-1,false,[],{},1.25,"2",Number.MAX_SAFE_INTEGER+1]) {
    for(const key of ["turn","step"]) {
      const s=[event("step/start",{turn:2,step:1,[key]:value}),reply("p","m"),event("step/end",{})].reduce(reduceRuntime,settled)
      spec.stateSchema.parse(s)
      const v=spec.wire.viewSchema.parse(spec.wire.view(s))
      assert.deepEqual(v.totals,settled.totals)
      assert.equal(v.inputTotal,null)
    }
  }
  const current=reduceRuntime(settled,start(2))
  for(const type of ["assistant/attempt","tool/call","tool/ptc-dispatch","tool/result"]) {
    for(const data of [{turn:1,step:1},{turn:0,step:2}])
      assert.equal(reduceRuntime(current,event(type,{...data,name:"read",callId:"old"})),current)
  }
})

test("malformed events preserve settlement boundaries and the current turn across replay",async()=>{
  let spec
  await apply({tools:{register(){}},on(){},effect(){},sessionProjections:{register:s=>{spec=s}}})
  const first=[start(),header("p","m",["read"]),event("assistant/attempt",{}),reply("p","m"),event("step/end",{})]
  const settled=first.reduce(reduceRuntime,init())
  for(const broken of [event("step/start",{turn:1,step:null}),event("system/message",{}),header("p","m",["x","x"])]) {
    const bad=spec.stateSchema.parse(reduceRuntime(settled,broken))
    const replayed=first.reduce(reduceRuntime,bad)
    assert.deepEqual(replayed.totals,settled.totals)
    assert.deepEqual(replayed.turnStats,settled.turnStats)
    const recovered=[start(2),header("q","m",["write"]),reply("q","m",2),event("step/end",{})].reduce(reduceRuntime,bad)
    const v=spec.wire.viewSchema.parse(spec.wire.view(spec.stateSchema.parse(recovered)))
    assert.equal(v.provider,"q")
    assert.equal(v.inputTotal,4208)
    assert.equal(v.totals.inputTokens,8416)
    assert.deepEqual(v.turnStats,{lastStep:2,steps:2,skipped:0,input:8416,read:2048,output:194,retries:1})
    const fresh=reduceRuntime(bad,event("step/start",{turn:2,step:1}))
    assert.equal(fresh.turnStats.input,0)
    assert.equal(fresh.totals.inputTokens,4208)
  }
})

test("exact MCP dependencies form an idempotent closure over the current registry only",()=>{
  const servers=["alpha","beta","gamma"]
  const names=servers.flatMap(s=>["read","open_session","session_close","start_job","close_ticket","delete"].map(n=>"mcp__"+s+"__"+n))
  for(let mask=1;mask<8;mask++) for(let visible=0;visible<8;visible++) {
    const requested=servers.filter((s,i)=>mask&(1<<i))
    const seed=new Set(requested.map(s=>"mcp__"+s+"__read"))
    const rows=entries(names.filter(n=>!n.endsWith("__open_session") || visible&(1<<servers.indexOf(n.split("__")[1]))))
    const choose=extra=>new Set(toolPlan(rows,"targeted","",[],extra).selected)
    const closed=choose(seed)
    const expected=rows.map(r=>r.name).filter(n=>requested.includes(n.split("__")[1]) && /__(read|open_session|session_close)$/.test(n))
    assert.deepEqual(closed,new Set(expected))
    assert.deepEqual(choose(closed),closed)
    for(const name of seed) assert([...choose(new Set([name]))].every(n=>closed.has(n)))
  }
})
