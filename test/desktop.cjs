const path=require("node:path"),assert=require("node:assert/strict")
process.env.NODE_PATH=path.resolve(process.env.DSH_INSTALL_DIR,"../..")
require("node:module").Module._initPaths()
const mod=n=>require(require.resolve("@deepseek-ai/"+n,{paths:[process.env.DSH_INSTALL_DIR]}))
const ctx=new (mod("cordis").Context)()
const {SessionDataService,ArraySessionData}=mod("dsh-session-data")
new SessionDataService(ctx)
new (mod("dsh-session-projection").SessionProjectionRegistry)(ctx)
const bundle=process.env.ROUTER_TEST_BUNDLE || path.resolve(__dirname,"..")
const plugin=require(path.join(bundle,"index.js")), fixture=require("./fixture.js")
const {renderToolsSdk}=mod("dsh-tool-registry-ptc")
const {createMessage,createUserMessage,createAssistantMessage}=mod("dsh-llm")
const host=mod("dsh/package.json").version
const {evaluatePluginCompatibility}=mod("dsh-app-boot")
const manifest=require(path.join(bundle,"package.json"))
assert.equal(manifest.dsh.bundle.patch,"./cordis.patch.yml")
assert(require("node:fs").readFileSync(path.resolve(bundle,manifest.dsh.bundle.patch),"utf8").includes("name: '"+manifest.name+"'"))
assert.equal(evaluatePluginCompatibility(manifest,{},host),undefined)
assert(evaluatePluginCompatibility(manifest,{},"0.3.0-rc.6"))
const {start,header,context,reply,sdk,user,inner,call,catalog,row,event}=fixture
const native = ["stock_price","file-read","siyuan_search","skill","rhino_fillet"]
const schemas = native.map(name=>({...row(name),description:"example text",
  parameters:{type:"object",properties:{nested:{type:"object",properties:{ok:{type:"boolean"}}}}},
  output:{type:"object",properties:{words:{type:"array",items:{type:"string"}}}}}))
const events = [start(),sdk(renderToolsSdk(schemas,"repl")),user("帮我建模"),catalog("sculta"),header("routeA","private-v1",["run_code"]),
  context("routeA","private-v1",16384),reply("routeA","private-v1"),call("run_code"),inner("rhino_fillet"),
  event("step/end",{}),start(2),header("routeB","private-v1",["file-read"]),context("routeB","private-v1"),reply("routeB","private-v1",2)]
events[1].data.message=createMessage({role:"system",...events[1].data.message})
for(const i of [2,3])events[i].data=createUserMessage(events[i].data)
for(const i of [6,13])events[i].data.message=createAssistantMessage({content:[],source:events[i].data.message.source})
const session=(events,id="fixture")=>new ArraySessionData({header:mod("dsh-session").buildSessionHeader(id,{}),inheritedEventCount:0,events},ctx.sessionData)
function interleave(snapshot){
  const a=session([],"fixture-a"),b=session([],"fixture-b")
  const push=(data,e,seq)=>{
    const ev=Object.freeze({...e,seq})
    data.append([ev]);ctx.emit("session/event",data,ev)
    return snapshot(data)
  }
  const response=reply("routeC","model-c")
  response.data.usage={inputTokens:72,outputTokens:9}
  response.data.message=createAssistantMessage({content:[],source:response.data.message.source})
  const other=[start(),header("routeC","model-c",["file-read"]),context("routeC","model-c",8192),response,call("file-read"),event("step/end",{})]
  const before=JSON.stringify(other)
  for(let i=0;i<10;i++){
    const previousB=i ? structuredClone(snapshot(b)) : null
    const currentA=structuredClone(push(a,events[i],i))
    if(i)assert.deepEqual(snapshot(b),previousB)
    if(i<other.length)push(b,other[i],i)
    assert.deepEqual(snapshot(a),currentA)
  }
  const values=v=>[v.provider,v.model,v.window,v.tools,v.input,v.output,v.cache,v.confirmed]
  assert.deepEqual(values(snapshot(a)),["routeA","private-v1",16384,5,3184,97,1024,true])
  assert.deepEqual(values(snapshot(b)),["routeC","model-c",8192,1,72,9,null,true])
  assert.deepEqual(snapshot(b).items.map(x=>x.name),["file-read"])
  assert.equal(JSON.stringify(other),before)
}

async function verifyRoot(ptc) {
  const c=new (mod("cordis").Context)()
  new SessionDataService(c)
  new (mod("dsh-session-projection").SessionProjectionRegistry)(c)
  const {SystemPrompt}=mod("dsh-system-prompt")
  new SystemPrompt(c,SystemPrompt.Config({}))
  const {ToolsService,defineTool}=mod("dsh-tools")
  new ToolsService(c)
  let root
  if(ptc){
    root=new (mod("dsh-tool-registry-ptc").PtcToolRegistry)(c,{name:"run_code",runtime:{language:"typescript",programFormat:"repl"}})
    root.mountRoot()
  } else mod("dsh-tool-registry-native").apply(c)
  const all=["read","mcp__rhino__draw","siyuan_search","unknown_plugin"]
  for(const name of all)c.tools.register(defineTool({name,description:name,parameters:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
  const skills=["dsh-doc","imagegen","sculta","siyuan-notes","docx"].map(name=>({name,description:name,invocation:{modelInvocable:true,userInvocable:true}}))
  c.provide("skills",{snapshot:async()=>({skills,complete:true})})
  c.provide("workingDirectory",{host:()=>undefined,ensure:async()=>"."})
  c.provide("profileContext",{installAnchor:require.resolve("@deepseek-ai/dsh/package.json")})
  mod("dsh-tool-skill").apply(c)
  const fiber=c.plugin(plugin);await fiber
  const log=[],selection={provider:"test",model:"actual"}
  const data=new ArraySessionData({header:mod("dsh-session").buildSessionHeader("actual-root",{}),inheritedEventCount:0,events:[]},c.sessionData)
  data.surface={nodes:[]}
  const agent={session:data,model:{current:()=>selection}}
  const scope=mod("dsh-scope").createScope(c,agent)
  agent.ctx=scope.ctx
  const dispatch=mod("dsh-agent").agentEvents(scope.ctx,agent)
  const signal=new AbortController().signal
  const {ToolStep}=mod("dsh-tools/pipeline")
  const events=(type,data)=>{const e={type,data,seq:log.length};log.push(e);agent.session.append([e]);agent.session.surface.nodes.push(e.seq);c.emit("session/event",agent.session,e);return e}
  const start=turn=>events("turn/start",{turn})
  const end=turn=>events("turn/end",{turn})
  let calibrationInput
  async function step(turn,step,text,exercise){
    const messages=text?[createUserMessage({source:{kind:"user"},content:[{type:"text",text}]})]:[]
    for(const message of messages)dispatch.emit("agent/inbox/claimed",{turn,message})
    const toolStep=ToolStep.capture(scope.ctx.tools,agent)
    const assembly=await scope.ctx.systemPrompt.assemble({agent,scope:agent,modelSelection:selection,toolStep,signal})
    const d=await dispatch.waterfall("agent/pre-step",{turn,step,messages,signal,modelSelection:selection},async()=>({kind:"enter",messages}))
    const pinned=ptc?root.bindings(agent,toolStep):toolStep.declarations
    const entries=pinned.map(t=>t.name)
    if(ptc)assert.deepEqual(require(path.join(bundle,"router.js")).sdkIndex(assembly.sections.find(s=>s.name==="tools:sdk").text).map(t=>t.name).sort(),entries.slice().sort())
    assert.equal((ptc?root.bindings(agent):c.tools.getAll(agent)).length,all.length+2)
    const trigger=events("step/start",{turn,step})
    const stats=pluginStats(trigger)
    const snapshot=d.messages.find(m=>m.source.kind==="skill-catalog")?.source.routerStep
    if(snapshot) assert.equal(snapshot.estimatedSaved,stats.estimatedSaved)
    if(calibrationInput && ptc) {
      const {message}=sdk(assembly.sections.find(s=>s.name==="tools:sdk").text).data
      events("system/message",{message:createMessage({role:"system",...message})})
    }
    for(const m of d.messages)events("user/message",m)
    if(calibrationInput) {
      const tools=toolStep.declarations.map(t=>mod("dsh-tools").projectToolSchema(t,false))
      events("request/header",{header:{config:selection,tools}})
      events("request/context",{...selection,contextWindow:65536})
      const message=createAssistantMessage({source:{kind:"model",...selection},content:[{type:"text",text:"OK"}]})
      events("assistant/message",{turn,step,message,usage:{inputTokens:calibrationInput,outputTokens:1}})
    } else if(turn===1 && step===1) {
      events("request/header",header(selection.provider,selection.model,ptc?["run_code"]:entries).data)
      const value=data=>c.sessionProjections.getProjections(data).values.dshContextRouter.routing.estimatedSaved
      assert.equal(value(agent.session),stats.estimatedSaved)
      const replay=new ArraySessionData({header:agent.session.header,inheritedEventCount:0,events:structuredClone(log)},c.sessionData)
      assert.equal(value(replay),stats.estimatedSaved)
    }
    const expand=pinned.find(t=>t.name==="context_router_expand")
    assert.equal(expand.parameters.properties.query.type,"string")
    assert.equal(expand.parameters.properties.full.type,"boolean")
    assert.equal(expand.parameters.properties.query.maxLength,160)
    assert.equal(expand.parameters.additionalProperties,false)
    const sdkText=assembly.sections.find(s=>s.name==="tools:sdk")?.text
    if(exercise) await exercise(args=>expand.execute(args,{agent}))
    events("step/end",{turn,step})
    return {entries,sdkText,skills:d.messages.find(m=>m.source.kind==="skill-catalog")?.source.entries.map(x=>x.name),stats}
  }
  const pluginStats=e=>require(path.join(bundle,"live.js")).metricsByStep.get(e)
  start(1)
  const a=await step(1,1,"生成图片")
  assert.deepEqual(a.skills,["dsh-doc","imagegen"])
  assert.equal(a.stats.removed,3)
  assert.deepEqual(a.entries.sort(),["context_router_expand","read","skill"])
  const b=await step(1,2)
  assert.equal(b.skills,undefined)
  end(1)
  // Compare the reduced declaration against independent full registry rendering.
  const meter=mod("dsh-token-meter/estimate")
  const cost=defs=>{
    const tools=defs.map(t=>mod("dsh-tools").projectToolSchema(t,false))
    if(!ptc) return meter.estimateToolsTokens({tools})
    const text=renderToolsSdk(tools.map((t,i)=>({...t,output:defs[i].output.schema})),"repl")
    return meter.estimateSystemMessage({content:[{type:"text",text}]})
  }
  const defs=ptc?root.bindings(agent):c.tools.getAll(agent)
  // Compare to the actual SDK sent to the model, which can share repeated
  // types and render the registered recovery arguments more precisely.
  const routed=ptc ? meter.estimateSystemMessage({content:[{type:"text",text:b.sdkText}]})
    : cost(defs.filter(t=>b.entries.includes(t.name)))
  const delta=cost(defs)-routed
  assert(delta>0 && Math.abs(b.stats.estimatedSaved-delta)<=1,JSON.stringify({ptc,delta,stats:b.stats}))
  assert(a.stats.estimatedSaved>b.stats.estimatedSaved)
  assert.deepEqual(b.entries.sort(),a.entries)
  start(2)
  const cad=await step(2,1,"Rhino 建模")
  assert(cad.entries.includes("mcp__rhino__draw") && !cad.entries.includes("siyuan_search") && cad.skills.includes("sculta"))
  end(2);start(3)
  const mixed=await step(3,1,"Rhino 建模并生成图片")
  assert.deepEqual(mixed.skills,["dsh-doc","imagegen","sculta"])
  assert(mixed.entries.includes("mcp__rhino__draw") && !mixed.entries.includes("siyuan_search"))
  const continued=await step(3,2)
  assert.deepEqual(continued.entries,mixed.entries)
  assert.equal(continued.skills,undefined)
  end(3);agent.session.surface.nodes=[];start(4)
  const chat=await step(4,1,"你好",async expand=>{
    assert.match(await expand({}),/Specify query/)
    assert.match(await expand({full:true}),/Specify query/)
    assert.match(await expand({query:"zzzz_missing_999"}),/No match/)
    assert.match(await expand({full:true}),/next step/)
  })
  assert.deepEqual(chat.skills,["dsh-doc"])
  const expanded=await step(4,2)
  assert.equal(expanded.entries.length,all.length+2)
  assert.equal(expanded.skills.length,skills.length)
  assert.equal(expanded.stats.estimatedSaved,0)
  end(4)
  const hooks=[]
  for (const name of ["mcp__nova__start","mcp__nova__quote","mcp__other__list","nova_dashboard"]){
    all.push(name)
    hooks.push(c.tools.register(defineTool({name,description:name.endsWith("quote")?"报关单审核":name,parameters:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"})))
  }
  skills.push({name:"nova-audit",description:"审核报关单",invocation:{modelInvocable:true,userInvocable:true}})
  start(5)
  const newJob=await step(5,1,"用nova审核报关单")
  assert.deepEqual(newJob.skills,["dsh-doc","nova-audit"])
  assert(newJob.entries.includes("nova_dashboard") && newJob.entries.includes("mcp__nova__start") && newJob.entries.includes("mcp__nova__quote"))
  assert(!newJob.entries.includes("mcp__other__list"))
  end(5);start(6)
  const follow=await step(6,1,"继续")
  assert.deepEqual(follow.entries,newJob.entries)
  assert.equal(follow.skills,undefined)
  end(6)
  for (const stop of hooks) stop()
  all.splice(-4);skills.pop()
  start(7)
  const after=await step(7,1,"核对报关单")
  assert(!after.entries.some(n=>n.includes("nova")) && !after.skills.includes("nova-audit"))
  end(7)
  agent.session.surface.nodes=[]
  start(8)
  const named=await step(8,1,"use unknown_plugin")
  assert(named.entries.includes("unknown_plugin") && !named.entries.includes("mcp__rhino__draw"))
  assert.deepEqual(named.skills,["dsh-doc"])
  const next=await step(8,2)
  assert.deepEqual(next.entries,named.entries)
  assert.equal(next.skills,undefined)
  end(8)
  start(9)
  const full=await step(9,1,"生成图片并同步到未知服务")
  assert.equal(full.entries.length,all.length+2)
  assert.equal(full.skills.length,skills.length)
  end(9)
  // Real native/SDK capture over a single session, with scoped recovery.
  for(const name of ["stock_price","mcp__rhino__export","export_sheet"]){
    all.push(name)
    c.tools.register(defineTool({name,description:name==="export_sheet"?"Excel spreadsheet export":name,parameters:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
  }
  for(const name of ["a-stock-data","xlsx","pdf"]) skills.push({name,description:name,invocation:{modelInvocable:true,userInvocable:true}})
  start(10)
  const finance=await step(10,1,"查股票行情",async expand=>{
    assert.match(await expand({query:"mcp__rhino__draw"}),/Added 1/)
    assert.match(await expand({query:"xlsx"}),/Added 1/)
    assert.match(await expand({query:"xlsx"}),/Already/)
  })
  assert(!finance.entries.includes("mcp__rhino__draw") && !finance.skills.includes("xlsx"))
  const precise=await step(10,2)
  assert.deepEqual(precise.entries.filter(n=>!finance.entries.includes(n)),["mcp__rhino__draw"])
  assert.deepEqual(precise.skills.filter(n=>!finance.skills.includes(n)),["xlsx"])
  assert.equal((await step(10,3)).skills,undefined)
  end(10)
  start(11)
  await step(11,1,"查股票行情")
  end(11);start(12)
  const combined=await step(12,1,"把上面的结果整理成 Excel")
  for(const name of ["stock_price","export_sheet"]) assert(combined.entries.includes(name))
  assert(!combined.entries.includes("mcp__rhino__draw"))
  assert(combined.skills.includes("a-stock-data") && combined.skills.includes("xlsx"))
  end(12);start(13)
  for(let i=1;i<=8;i++) {
    const repeat=await step(13,i,i===1?"继续":undefined)
    assert.deepEqual(repeat.entries,combined.entries)
    assert.equal(repeat.skills,undefined)
  }
  end(13);start(14)
  const switched=await step(14,1,"换个话题，查思源笔记",()=>{
    events("assistant/message",{turn:14,step:1,message:{source:{kind:"model"},content:[{type:"text",text:"下一步需要使用 Excel。"}]}})
  })
  assert(switched.entries.includes("siyuan_search") && !switched.entries.includes("stock_price") && !switched.skills.includes("xlsx"))
  const added=await step(14,2,undefined,()=>{
    events("tool/call",ptc?{name:"run_code",arguments:JSON.stringify({code:"await tools.mcp__rhino__draw({})"})}:{name:"mcp__rhino__draw",arguments:"{}"})
    events(ptc?"tool/ptc-dispatch":"tool/call",{name:"skill",arguments:{name:"pdf"}})
    events("tool/result",{message:{content:[{type:"text",text:"下一步使用股票行情"}]}})
  })
  assert(added.entries.includes("export_sheet") && added.entries.includes("siyuan_search") && added.skills.includes("xlsx"))
  const auto=await step(14,3)
  assert(auto.entries.includes("mcp__rhino__draw") && !auto.entries.includes("mcp__rhino__export"))
  assert(auto.skills.includes("pdf") && !auto.skills.includes("a-stock-data"))
  end(14)
  start(15)
  const initial=await step(15,1,"你好",async expand=>{
    assert.match(await expand({query:"mcp__rhino__not_registered"}),/No match/)
    assert.match(await expand({query:"unknown_plugin"}),/Added 1/)
    assert.match(await expand({full:true}),/Specify query/)
  })
  const one=await step(15,2)
  assert.deepEqual(one.entries.filter(n=>!initial.entries.includes(n)),["unknown_plugin"])
  assert.equal(one.skills,undefined)
  end(15)
  // Repeat entire task changes in one session, with no reset of the surface.
  for(let turn=16;turn<80;turn++){
    const cycle=(turn-16)%4
    start(turn)
    const r=await step(turn,1,["查股票","导出为 Excel","继续","换个话题，帮我用 Rhino 建模"][cycle])
    assert.equal(r.entries.includes("stock_price"),cycle!==3)
    assert.equal(r.entries.includes("export_sheet"),cycle===1||cycle===2)
    assert.equal(r.entries.includes("mcp__rhino__draw"),cycle===3)
    assert.equal(r.skills===undefined,cycle===2)
    assert(!r.entries.includes("unknown_plugin"))
    end(turn)
  }
  start(80)
  const unrelated=await step(80,1,"生成 Excel 表记录差旅费用",()=>{
    events("assistant/message",{turn:80,step:1,message:{source:{kind:"model"},content:[
      {type:"tool-call",name:"unknown_plugin",arguments:"{}"},
      {type:"tool-call",name:"run_code",arguments:JSON.stringify({code:"// await tools.stock_price({})"})}
    ]}})
  })
  assert(!unrelated.entries.includes("mcp__rhino__draw") && unrelated.skills.includes("xlsx"))
  const retry=await step(80,2)
  assert(retry.entries.includes("unknown_plugin") && !retry.entries.includes("stock_price"))
  end(80)
  start(81)
  const original=await step(81,1,"查股票行情")
  end(81)
  // Attach a fresh session wrapper, as after closing and reopening the tab.
  const reopen=()=>{
    const restored=new ArraySessionData({header:mod("dsh-session").buildSessionHeader("actual-root",{}),inheritedEventCount:0,events:[...agent.session.snapshotEvents()]},c.sessionData)
    restored.surface={nodes:agent.session.surface.nodes.slice()}
    agent.session=restored
  }
  reopen()
  start(82)
  const detail=await step(82,1,"再详细一点")
  assert.deepEqual(detail.entries,original.entries)
  assert.equal(detail.skills,undefined)
  end(82)
  start(83)
  const report=await step(83,1,"把上面的结果整理成 Excel")
  assert(report.entries.includes("stock_price") && report.entries.includes("export_sheet"))
  end(83)
  reopen()
  start(84)
  const resumed=await step(84,1,"继续刚才的任务")
  assert.deepEqual(resumed.entries,report.entries)
  assert.equal(resumed.skills,undefined)
  skills.reverse()
  assert.equal((await step(84,2)).skills,undefined)
  skills.push({name:"unused-addon",description:"unrelated",invocation:{modelInvocable:true,userInvocable:true}})
  const extra=await step(84,3)
  assert.equal(extra.skills,undefined)
  assert.equal(extra.stats.catalogSize,skills.length)
  skills.find(x=>x.name==="xlsx").description="Excel workbook editor"
  assert((await step(84,4)).skills.includes("xlsx"))
  end(84)
  reopen()
  agent.session.surface.nodes=[]
  start(85)
  const compacted=await step(85,1,"继续")
  assert.equal(compacted.entries.length,all.length+2)
  assert.equal(compacted.skills.length,skills.length)
  end(85)
  // A tool-only recovery must not reload an unrelated directory. The next
  // step can still request a skill by name, even without a discovery skill.
  const savedSkills=skills.splice(0,skills.length,...skills.filter(s=>["xlsx","docx"].includes(s.name)))
  start(86)
  const plain=await step(86,1,"把 Hello 翻成中文。只回复译文。",async expand=>{
    assert.match(await expand({query:"unknown_plugin"}),/Added 1/)
  })
  assert.deepEqual(plain.skills,[])
  if(ptc && plain.sdkText.includes("interface ToolArgsMap {")) {
    assert.match(plain.sdkText,/context_router_expand: \{\s*query\?:\s*string;\s*full\?:\s*boolean;?\s*\}/)
    assert(!plain.sdkText.includes("context_router_expand: unknown;"))
  }
  const recovered=await step(86,2,undefined,async expand=>{
    assert.match(await expand({query:"xlsx"}),/Added 1/)
  })
  assert.deepEqual(recovered.entries.filter(n=>!plain.entries.includes(n)),["unknown_plugin"])
  assert.equal(recovered.skills,undefined)
  const withSkill=await step(86,3)
  assert.deepEqual(withSkill.skills,["xlsx"])
  assert.deepEqual(withSkill.entries,recovered.entries)
  end(86)
  start(87)
  const noCompanion=await step(87,1,"用 Rhino 建模")
  assert(noCompanion.entries.includes("mcp__rhino__draw"))
  assert.deepEqual(noCompanion.skills,[])
  end(87)
  skills.splice(0,skills.length,...savedSkills)
  start(88)
  const direct=await step(88,1,"使用 mcp__rhino__draw")
  assert(direct.entries.includes("mcp__rhino__draw") && !direct.entries.includes("mcp__rhino__export"))
  assert.deepEqual((await step(88,2)).entries,direct.entries)
  end(88)
  start(89)
  const carry=await step(89,1,"继续")
  assert.deepEqual(carry.entries,direct.entries)
  assert.equal(carry.skills,undefined)
  end(89)
  start(90)
  const translated=await step(90,1,"翻译成英文：你好，然后把结果导出成 Excel")
  assert(translated.entries.includes("export_sheet") && !translated.entries.includes("mcp__rhino__draw"))
  end(90)
  start(91)
  await step(91,1,"查股票行情")
  end(91)
  start(92)
  const cadJob=await step(92,1,"换个话题，用 Rhino 建模")
  assert(!cadJob.entries.includes("stock_price"))
  end(92)
  start(93)
  const earlier=await step(93,1,"把上上轮的结果整理成 Excel")
  assert(earlier.entries.includes("stock_price") && earlier.entries.includes("export_sheet"))
  assert(!earlier.entries.includes("mcp__rhino__draw"))
  end(93)
  reopen()
  start(94)
  assert.deepEqual((await step(94,1,"继续")).entries,earlier.entries)
  end(94)
  start(95)
  const revise=await step(95,1,"给这张表换个格式，转成 PDF")
  assert(revise.entries.includes("stock_price") && revise.entries.includes("export_sheet"))
  end(95)
  start(96)
  const reset=await step(96,1,"忽略上面的结果，重新用 Rhino 建模")
  assert(reset.entries.includes("mcp__rhino__draw") && !reset.entries.includes("stock_price") && !reset.entries.includes("export_sheet"))
  end(96)
  start(97)
  await step(97,1,"使用 mcp__rhino__draw")
  end(97)
  reopen()
  start(98)
  assert.deepEqual((await step(98,1,"继续")).entries,direct.entries)
  end(98)
  const guide=name=>({name,description:"股票行情 "+name+" workflow",invocation:{modelInvocable:true,userInvocable:true}})
  const core=skills.find(s=>s.name==="a-stock-data"),originalDescription=core.description
  core.description=guide(core.name).description
  skills.push(guide("stock-guide"))
  start(99)
  const subset=await step(99,1,"查股票行情",async expand=>{
    assert.match(await expand({query:"stock-guide"}),/Added 1/)
  })
  assert(subset.skills.includes(core.name) && !subset.skills.includes("stock-guide"))
  const requested=await step(99,2)
  assert(requested.skills.includes("stock-guide") && requested.skills.includes(core.name))
  assert.deepEqual(requested.entries,subset.entries)
  assert.equal((await step(99,3)).skills,undefined)
  end(99)
  core.description=originalDescription
  skills.pop()
  {
    // Fresh sessions, real host declarations and SDK, synthetic usage. No network.
    const cold=async(text,input)=>{
      log.length=0
      agent.session=new ArraySessionData({header:mod("dsh-session").buildSessionHeader("cold-"+(++id),{}),inheritedEventCount:0,events:[]},c.sessionData)
      agent.session.surface={nodes:[]}
      calibrationInput=input
      start(1)
      const {stats}=await step(1,1,text)
      end(1)
      const view=c.sessionProjections.getProjections(agent.session).values.dshContextRouter
      return {stats,cal:view.calibration,value:view.routing.estimatedSaved}
    }
    let id=0
    const full=await cold("全量，请只回复 OK。",5000)
    assert.equal(full.stats.estimatedSaved,0)
    const cut=await cold("翻译成英文：春天来了。",4500)
    assert(cut.stats.estimatedSaved>=128,JSON.stringify(cut))
    const calibrated=await cold("Translate into English: 春天来了。",4500)
    assert.equal(calibrated.cal?.source,"auto",JSON.stringify({ptc,full,cut,calibrated}))
    assert.equal(calibrated.value,500)
    assert.equal(calibrated.cal.confidence,"low")
    assert.equal((await cold("All tools. Reply only OK.",5000)).stats.estimatedSaved,0)
    const second=await cold("翻译成英文：春天来了。",4500)
    assert.equal(second.cal.samples,2)
    assert.equal(second.cal.confidence,"medium")
  }
  await fiber.dispose();await scope.dispose();await c.fiber.dispose()
  return {mode:ptc?"ptc":"native",pinned:true,restored:true,duplicates:0,estimated:[a.stats.estimatedSaved,b.stats.estimatedSaved,expanded.stats.estimatedSaved]}
}
async function main(){
  console.log(JSON.stringify([await verifyRoot(false),await verifyRoot(true)]))

  const contracts=await require("./contracts.cjs")(mod,ctx)
  ctx.provide("tools",{register:()=>{}})
  const fiber=ctx.plugin(plugin);await fiber
  const skillEntries=[
    {name:"dsh-doc",description:"Read DSH plugin development docs."},
    {name:"find-skills",description:"Find a relevant skill."},
    {name:"imagegen",description:"Generate and edit images."},
    {name:"docx",description:"Create and edit Word documents."},
  ]
  const skillMessage={id:"skill-catalog-fixture",role:"user",source:{kind:"skill-catalog",form:"catalog",entries:skillEntries},
    content:[{type:"text",text:["<system-reminder>","<available_skills>",...skillEntries.map(e=>"- `"+e.name+"`: "+e.description),"</available_skills>","</system-reminder>"].join("\n")}] }
  const skillHook=ctx.on("agent/pre-step",async(payload,next)=>{
    const decision=await next()
    return decision?.kind==="enter" ? {...decision,messages:[...decision.messages,skillMessage]} : decision
  })
  const routed=await ctx.waterfall("agent/pre-step",{messages:[{role:"user",source:{kind:"user"},content:[{type:"text",text:"请帮我生成图片"}]}]},
    async()=>({kind:"enter",messages:[]}))
  assert.deepEqual(routed.messages[0].source.entries.map(e=>e.name),skillEntries.map(e=>e.name))
  assert.match(routed.messages[0].content[0].text,/`docx`/)
  skillHook()
  // Exercise the catalog helper separately from the scoped production route.
  const {installSkillCatalogFilter}=require(path.join(bundle,"catalog-filter.js"))
  const stopCandidate=installSkillCatalogFilter(ctx)
  const invocation={id:"explicit-skill-invocation",role:"user",source:{kind:"skill-invocation",name:"imagegen",form:"instructions"},content:[{type:"text",text:"synthetic opaque invocation"}]}
  const catalogBefore=JSON.stringify(skillMessage)
  const candidate=await ctx.waterfall("agent/pre-step",{messages:[{role:"user",source:{kind:"user"},content:[{type:"text",text:"请帮我生成图片"}]}]},
    async()=>({kind:"enter",messages:[skillMessage,invocation]}))
  assert.deepEqual(candidate.messages[0].source.entries.map(e=>e.name),["dsh-doc","find-skills","imagegen"])
  assert.equal(candidate.messages[1],invocation)
  assert.equal(JSON.stringify(skillMessage),catalogBefore)
  const mixed=await ctx.waterfall("agent/pre-step",{messages:[{role:"user",source:{kind:"user"},content:[{type:"text",text:"生成图片并同步给未知服务"}]}]},
    async()=>({kind:"enter",messages:[skillMessage]}))
  assert.deepEqual(mixed.messages[0].source.entries.map(e=>e.name),skillEntries.map(e=>e.name))
  const incomplete={...skillMessage,source:{...skillMessage.source,incomplete:true}}
  const incompleteResult=await ctx.waterfall("agent/pre-step",{messages:[{role:"user",source:{kind:"user"},content:[{type:"text",text:"生成图片"}]}]},
    async()=>({kind:"enter",messages:[incomplete]}))
  assert.deepEqual(incompleteResult.messages[0].source.entries.map(e=>e.name),skillEntries.map(e=>e.name))
  stopCandidate()
  let masks=0
  const visibleTools=[{name:"read",description:"Read a local text file."},{name:"rhino_fillet",description:"Fillet a Rhino edge."}]
  const gateSession=session([],"gate-safety")
  const gateAgent={session:gateSession,ctx:{tools:{getAll:()=>visibleTools,get:name=>visibleTools.find(t=>t.name===name),restrict:()=>{masks++;return ()=>{}}}}}
  ctx.emit("agent/created",{agent:gateAgent})
  const gateStart=Object.freeze({type:"turn/start",data:{turn:1},time:1000,seq:0})
  gateSession.append([gateStart]);ctx.emit("session/event",gateSession,gateStart)
  ctx.emit("agent/inbox/claimed",{agent:gateAgent,turn:1,message:{role:"user",source:{kind:"user"},content:[{type:"text",text:"调用 read"}]}})
  assert.equal(masks,0,"workspace entry must not restrict tool permissions")
  ctx.emit("agent/disposed",{agent:gateAgent})
  const service=ctx.sessionProjections, key="dshContextRouter", data=session([]), updates=[]
  const unsubscribe=service.onChanged((_,k,v)=>{if(k===key)updates.push(v)})
  const snapshot=d=>{const p=service.getProjections(d);assert.equal(p.error,undefined);return p.values[key]}
  assert(!service.summaryKeys().has(key))
  const json = JSON.stringify(events)
  for(const [seq,e] of events.entries()){
    const ev=Object.freeze({...e,seq});data.append([ev]);ctx.emit("session/event",data,ev)
    const v=snapshot(data);assert.deepEqual(v,updates.at(-1))
    if(seq===10){assert.equal(v.totals.readTokens,1024);assert.equal(v.totals.inputTokens,4208);assert(!v.items.some(x=>x.used))}
    if(seq===11){assert.deepEqual(v.items.map(x=>x.name),["file-read"]);assert(!("lastMiss" in v && v.lastMiss))}
    if(seq===8){assert.equal(v.tools,5);assert.equal(v.skills,1);assert.deepEqual(v.items.filter(x=>x.used).map(x=>x.name),["rhino_fillet"]);assert.equal(v.window,16384)}
  }
  const last=snapshot(data);assert.equal(last.provider,"routeB");assert.equal(last.window,null);assert.equal(last.mode,"native");assert(last.confirmed)
  assert.deepEqual(last,snapshot(session([...data.snapshotEvents()])))
  unsubscribe();interleave(snapshot);assert.deepEqual(snapshot(data),last)
  assert.equal(JSON.stringify(events),json);await fiber.dispose();assert.equal(snapshot(data),undefined)
  console.log(JSON.stringify({host,contracts,events:events.length,updates:updates.length,innerTools:5,replay:true,interleaved:true,disposed:true}))
  await ctx.fiber.dispose()
}
main().catch(e=>{console.error(e);process.exitCode=1})
