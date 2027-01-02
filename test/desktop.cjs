const path=require("node:path"),assert=require("node:assert/strict")
process.env.NODE_PATH=path.resolve(process.env.DSH_INSTALL_DIR,"../..")
require("node:module").Module._initPaths()
const mod=n=>require(require.resolve("@deepseek-ai/"+n,{paths:[process.env.DSH_INSTALL_DIR]}))
// Only validate the reconstructed program here. Never execute raw model text.
const acorn=require(require.resolve("acorn",{paths:[process.env.DSH_INSTALL_DIR]}))
const rebuild=code=>require("./ptc-subset.cjs")(code,acorn)
for(const program of [
  'let r; r=await tools.quote({input:"ABC"}); inspect(r.includes("USD")?r:"missing")',
  'const [a,b]=await Promise.allSettled([tools.q({}),tools.q({})]); inspect(a.status)',
  'const a=JSON.parse("[1,2]"); inspect(Math.round((a[1]-a[0])/a[0]))'
]) assert.doesNotThrow(()=>acorn.parse(rebuild(program),{ecmaVersion:"latest",allowAwaitOutsideFunction:true}))
for(const program of ['process.exit()', 'const x=1;x=3','inspect(tools["constructor"]({}))','while(true){}','import("fs")'])
  assert.throws(()=>rebuild(program))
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
// Compare the declarations DSH generated for this exact ToolStep with the
// full set of sections the host would admit on a cold start or rebuild.
// Whitespace between tokens may change. Strings, comments and types may not.
function checkTypes(raw,sections) {
  const sdk=sections.find(x=>x.name==="tools:sdk").text
  const guide=sections.find(x=>x.name==="context-router:ptc-guide").text
  assert(guide.startsWith(raw.split("\n\nProgram-only SDK bindings:")[0]+"\n\n"))
  const types=sections.filter(s=>s.name.startsWith("context-router:ptc-type:"))
  const ts=[{text:guide},...types].map(s=>s.text.split("\x60\x60\x60ts\n").at(-1).split("\n\x60\x60\x60")[0]).join("\n")
  const aliases=new Map()
  for(const [,key,value] of ts.matchAll(/^type ([FP]\d+)=(.+);$/gm)) {
    assert(!aliases.has(key))
    aliases.set(key,value)
  }
  const {sdkBase,sdkIndex}=require(path.join(bundle,"router.js"))
  const names=sdkIndex(sdk,sdkBase(guide)).map(x=>x.name).sort()
  assert.equal(guide.includes("Do not batch a first skill load"),names.includes("skill"))
  const tokens=s=>s.match(/"(?:[^"\\]|\\.)*"|\/\*\*.*?\*\/|[\w$]+|[^\s]/g)
  for(const [type,name] of [["ToolArgsMap","PtcIn"],["ToolOutputMap","PtcOut"]]) {
    assert(ts.includes("type "+type+"=Pick<"+name+",ToolName>;"))
    const original=raw.split("interface "+type+" {\n")[1].split("\n}")[0]
    const expected=new Map()
    for(const line of original.split(/(?<=;)\n(?=  (?:\/\*\* |"[\w$.-]+"|[\w$]+: ))/)) {
      const key=line.match(/^  ("[\w$.-]+"|[\w$]+): /m)[1].replaceAll('"',"")
      expected.set(key,tokens(line))
    }
    const found=new Map()
    for(const block of ts.replace("\ninterface PtcBase{","\ninterface PtcIn{").split("interface "+name+"{\n").slice(1)) {
      for(const row of block.split("\n}")[0].split("\n")) {
        const [,head,key,body]=/^((?:\/\*\* .*? \*\/)?)("[\w$.-]+"|[\w$]+):(.+);$/.exec(row)
        const name=key.replaceAll('"',"")
        assert(!found.has(name))
        if(name==="context_router_expand" && type==="ToolArgsMap" && expected.get(name).includes("unknown")){
          assert.match(head,/Only request a missing binding/)
          assert.equal(body,"{query?:string;full?:boolean}")
        } else assert.deepEqual(tokens(head+key+":"+(aliases.get(body)??body)+";"),expected.get(name),type+"."+name)
        found.set(name,true)
      }
    }
    assert.deepEqual([...found.keys()].sort(),names)
    assert.deepEqual([...expected.keys()].sort(),names)
  }
}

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
  const prompt=new SystemPrompt(c,SystemPrompt.Config({}))
  await prompt[mod('cordis').Service.init]()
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
  const probe=(ok,label)=>assert.ok(ok,(ptc?"ptc: ":"native: ")+label)
  const log=[],selection={provider:"test",model:"actual"}
  const data=new ArraySessionData({header:mod("dsh-session").buildSessionHeader("actual-root",{}),inheritedEventCount:0,events:[]},c.sessionData)
  data.surface={nodes:[]}
  const agent={session:data,model:{current:()=>selection}}
  const scope=mod("dsh-scope").createScope(c,agent)
  agent.ctx=scope.ctx
  const dispatch=mod("dsh-agent").agentEvents(scope.ctx,agent)
  const signal=new AbortController().signal
  const {ToolStep}=mod("dsh-tools/pipeline")
  const {isSurfaceEligibleType}=mod("dsh-session")
  const {createToolResultMessage}=mod("dsh-llm")
  let replaceCatalogId=false
  const fixtureReceipt=[{type:"text",text:"fixture receipt"}]
  const events=(type,data)=>{
    // SessionStore snapshots the catalog before publishing session/event.
    if(type==="user/message" && data.source?.kind==="skill-catalog") {
      data=structuredClone(data)
      if(replaceCatalogId)data.id="replacement-"+data.id
    }
    const e={type,data,seq:log.length}
    if(isSurfaceEligibleType(type)) e.surfaceOp="append"
    if(type==="tool/call" || type==="tool/result") {
      const {turn,step}=log.findLast(x=>x.type==="step/start").data
      e.data={turn,step,...data}
      if(type==="tool/result" && data.message?.source?.callId) {
        const {source:{callId},isError,content=fixtureReceipt}=data.message
        e.data.message=createToolResultMessage({callId,content,isError})
        const call=log.findLast(x=>x.type==="tool/call" && x.data.callId===callId && x.data.turn===turn && x.data.step===step)
        if(call)e.sourceEventSeqs=[call.seq]
      }
    }
    log.push(e)
    agent.session.append([e])
    if(e.surfaceOp)agent.session.surface.nodes.push(e.seq)
    c.emit("session/event",agent.session,e)
    return e
  }
  // DSH keeps the model proposal and result visible. The actual call and PTC
  // dispatch are trace records only, linked by sourceEventSeqs and rootCallId.
  const requestCall=({callId,name,arguments:args="{}",...rest})=>{
    const {turn,step}=log.findLast(x=>x.type==="step/start").data
    const message=createAssistantMessage({source:{kind:"model",...selection},content:[{type:"tool-call",id:callId,name,arguments:args}]})
    events("assistant/message",{turn,step,message})
    return events("tool/call",{callId,name,arguments:args,...rest})
  }
  const hide=e=>{
    const s=agent.session
    if(e.type==="tool/ptc-dispatch") {
      // An unfinished dispatch is not a receipt. Keep the log contiguous.
      const read=s.eventAt.bind(s)
      s.eventAt=seq=>seq===e.seq?{...e,type:"tool/ptc-dispatch-start"}:read(seq)
    } else {
      const visible=e.type==="tool/call"?log[e.seq-1]:e
      assert(visible.surfaceOp)
      s.surface.nodes=s.surface.nodes.filter(id=>id!==visible.seq)
    }
  }
  const start=turn=>events("turn/start",{turn})
  const end=turn=>events("turn/end",{turn})
  const checks=[]
  agent.inject=message=>checks.push(message)
  agent.inbox={nextStep:checks,nextTurn:[]}
  let calibrationInput,beforeCapture,admit=false
  async function step(turn,step,text,exercise){
    const messages=text?[createUserMessage({source:{kind:"user"},content:[{type:"text",text}]})]:checks.splice(0)
    for(const message of messages)dispatch.emit("agent/inbox/claimed",{turn,message})
    if(beforeCapture)beforeCapture()
    const toolStep=ToolStep.capture(scope.ctx.tools,agent)
    const assembly=await scope.ctx.systemPrompt.assemble({agent,scope:agent,modelSelection:selection,toolStep,signal,...(admit?{session:agent.session}:{})})
    if(ptc && admit) {
      const guide=assembly.sections.find(x=>x.name==="context-router:ptc-guide")?.text
      if(assembly.sections.find(x=>x.name==="tools:sdk")?.text.includes("type ToolName=keyof PtcBase"))
        checkTypes(root.renderSdk(toolStep),assembly.sections)
      if(guide?.includes("interface RouterFixedArgs {")) {
        const flat=await scope.ctx.systemPrompt.assemble({agent,scope:agent,modelSelection:selection,toolStep,signal})
        const full=flat.sections.find(x=>x.name==="tools:sdk").text
        const current=assembly.sections.find(x=>x.name==="tools:sdk").text
        const prelude=guide.split("Fixed types for the bindings")[1].split("\x60\x60\x60ts\n")[1].split("interface RouterFixedArgs {")[0]
        assert(!current.includes("declare const tools:"))
        const manifest=current.match(/^\/\/ Fixed bindings: (.+)$/m)[1].split(" ")
        let restored=current.replace(/^\/\/ Fixed bindings: .+\n/m,()=>prelude)
        for(const [type,alias] of [["ToolArgsMap","RouterFixedArgs"],["ToolOutputMap","RouterFixedResults"]]) {
          const body=guide.split("interface "+alias+" {\n")[1].split("\n}")[0]
          assert.deepEqual([...body.matchAll(/^  ([\w$]+): /gm)].map(m=>m[1]),manifest)
          const head="interface "+type+" extends "+alias+" {\n"
          restored=restored.replace(head+"\n}",head+"}").replace(head,()=>"interface "+type+" {\n"+body+"\n")
        }
        const original=guide.split("\n\nFixed types for the bindings")[0]
        assert.equal(original.includes("Do not batch a first skill load"),manifest.includes("skill"))
        assert.equal(original.split("\n\nBefore acting on a required skill,")[0]+"\n\n"+restored,full)
      }
    }
    const d=await dispatch.waterfall("agent/pre-step",{turn,step,messages,signal,modelSelection:selection},async()=>({kind:"enter",messages}))
    const pinned=ptc?root.bindings(agent,toolStep):toolStep.declarations
    const entries=pinned.map(t=>t.name)
    if(ptc) {
      const {sdkIndex,sdkBase}=require(path.join(bundle,"router.js"))
      const fixed=sdkBase(assembly.sections.find(s=>s.name==="context-router:ptc-guide")?.text)
      assert.deepEqual(sdkIndex(assembly.sections.find(s=>s.name==="tools:sdk").text,fixed).map(t=>t.name).sort(),entries.slice().sort())
    }
    assert.equal((ptc?root.bindings(agent):c.tools.getAll(agent)).length,all.length+2)
    const trigger=events("step/start",{turn,step})
    const stats=pluginStats(trigger)
    const snapshot=d.messages.find(m=>m.source.kind==="skill-catalog")?.source.routerStep
    if(snapshot) assert.equal(snapshot.estimatedSaved,stats.estimatedSaved)
    if(calibrationInput && ptc && admit) {
      for(const {message} of assembly.systemUpdates(false))events("system/message",{message})
    } else if(calibrationInput && ptc) {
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
    const evidence=assembly.sections.find(s=>s.name==="context-router:evidence")
    const changes=[],guide=[]
    if(admit) for(const {message} of assembly.systemUpdates(false)) {
      for(const s of message.source.sections) {
        if(s.name==="context-router:evidence") changes.push(s.state)
        if(s.name==="context-router:ptc-guide") guide.push(s.state)
      }
      events("system/message",{message})
    }
    const guideText=assembly.sections.find(s=>s.name==="context-router:ptc-guide")?.text
    return {entries,sdkText,evidence,changes,guide,guideText,restate:d.messages.filter(m=>m.source?.kind==="context-router-restate"),admitted:d.messages.filter(m=>m.source.kind==="context-router-skill"),fileCheck:d.messages.filter(m=>m.source?.kind==="context-router-file-check"),repair:d.messages.filter(m=>m.source?.kind==="context-router-read-error"),recap:d.messages.filter(m=>m.source?.kind==='context-router-recap'),resumeRead:d.messages.filter(m=>m.source?.kind==="context-router-resume-read"),filename:d.messages.filter(m=>m.source?.kind==="context-router-filename"),reuse:d.messages.filter(m=>m.source?.kind==="context-router-reuse"),skills:d.messages.find(m=>m.source.kind==="skill-catalog")?.source.entries.map(x=>x.name),stats}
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
  let removeSheet
  for(const name of ["stock_price","mcp__rhino__export","export_sheet"]){
    all.push(name)
    const remove=c.tools.register(defineTool({name,description:name==="export_sheet"?"Excel spreadsheet export":name,parameters:name==="export_sheet"?{content:{type:"string",required:true}}:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
    if(name==="export_sheet")removeSheet=remove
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
    const restored=new ArraySessionData({header:agent.session.header,inheritedEventCount:0,events:structuredClone([...agent.session.snapshotEvents()])},c.sessionData)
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
  if(ptc && host==="0.4.0-alpha.1") {
    assert(plain.sdkText.includes("tools.context_router_expand: (args: {query?:string; full?:boolean}) => Promise<string>"))
  } else if(ptc && plain.sdkText.includes("interface ToolArgsMap {")) {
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
    assert.match(await expand({query:"查股票行情"}),/Already available.*stock_price/)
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
  // Exercise DSH's incremental prompt admission as well as raw assembly.
  admit=true
  const answer=turn=>events("assistant/message",{turn,step:log.findLast(e=>e.type==="step/start").data.step,message:{source:{kind:"model"},content:[{type:"text",text:"OK"}]}})
  const receipts=["missing","error","success","unrelated",...(ptc?["inner-error","different-root"]:[])]
  for(const [i,kind] of receipts.entries()) {
    const n=100+i*3
    start(n)
    const read=await step(n,1,"查股票行情",()=>{
      if(kind!=="missing") {
        const name=kind==="unrelated"?"skill":"stock_price"
        requestCall({name:ptc?"run_code":name,callId:"receipt",arguments:"{}"})
        if(ptc) events("tool/ptc-dispatch",{name,arguments:{},rootCallId:kind==="different-root"?"other":"receipt",isError:kind==="inner-error",content:fixtureReceipt})
        events("tool/result",{message:{source:{callId:"receipt"},isError:kind==="error"}})
      }
      answer(n)
    })
    assert.deepEqual(read.guide,ptc && i===0?["active"]:[])
    if(ptc) assert(/^(?:Program-only SDK bindings:|type ToolName=keyof PtcBase)/.test(read.sdkText))
    assert.deepEqual(read.changes,[])
    end(n);start(n+1)
    const next=await step(n+1,1,"按刚才的结果算一下涨幅")
    assert.deepEqual(next.guide,[])
    assert.equal(next.entries.includes("stock_price"),kind!=="success")
    assert.deepEqual(next.changes,kind==="success"?[]:["active"])
    if(kind!=="success")assert.match(next.evidence.text,/lacks a confirmed result/)
    end(n+1);start(n+2)
    const reset=await step(n+2,1,"换个话题，用 Rhino 建模")
    assert(!reset.entries.includes("stock_price"))
    assert.deepEqual(reset.guide,[])
    assert.deepEqual(reset.changes,kind==="success"?[]:["retired"])
    end(n+2)
  }
  start(120)
  await step(120,1,"查一下股票现价",()=>answer(120))
  end(120);start(121)
  const linked=await step(121,1,"再查这只股票的上周行情",()=>{
    requestCall({name:ptc?"run_code":"stock_price",callId:"history",arguments:"{}"})
    if(ptc)events("tool/ptc-dispatch",{name:"stock_price",rootCallId:"history",arguments:{}})
    events("tool/result",{message:{source:{callId:"history"},isError:false}})
    answer(121)
  })
  assert.match(linked.evidence.text,/lacks a confirmed result/)
  end(121);start(122)
  assert.match((await step(122,1,"把刚才的两项价格整理成 Excel")).evidence.text,/lacks a confirmed result/)
  end(122);start(123)
  assert.deepEqual((await step(123,1,"继续")).changes,["retired"])
  end(123)
  const stopping=turn=>dispatch.serial("agent/turn-stopping",{turn,signal})
  start(124)
  const first=await step(124,1,"在思源笔记里搜索项目",()=>answer(124))
  await stopping(124)
  assert.equal(checks.length,1)
  assert.equal(checks[0].source.kind,"context-router-check")
  assert(!checks[0].content[0].text.includes("项目"))
  if(ptc) {
    assert.match(checks[0].content[0].text,/via run_code/)
    if(first.sdkText.includes("RouterFixedArgs")) {
      assert.match(first.guideText,/interface RouterFixedArgs/)
      assert.match(first.guideText,/interface RouterFixedResults/)
      assert(!first.guideText.includes("siyuan_search"))
      assert(first.sdkText.includes("siyuan_search"))
    }
  }
  const again=await step(124,2,undefined,()=>answer(124))
  assert.deepEqual(again.entries,first.entries)
  assert.deepEqual(again.guide,[])
  await stopping(124)
  assert.equal(checks.length,0)
  end(124)
  for(const [i,reason] of ["error","approval","interrupted","cancel","pending","write","combined","negative"].entries()) {
    const n=125+i
    start(n)
    const query=({write:"创建思源笔记",combined:"搜索思源笔记并删除旧条目",negative:"不用查股票行情"})[reason]??"查一下股票现价"
    await step(n,1,query,()=>{
      if(reason==="error"){
        requestCall({name:ptc?"run_code":"stock_price",callId:"denied",arguments:"{}"})
        events("tool/result",{message:{source:{callId:"denied"},isError:true}})
      }
      events("assistant/message",{turn:n,step:1,interrupted:reason==="interrupted",message:{source:{kind:"model"},content:[{type:"text",text:reason==="approval"?"需要授权":"OK"}]}})
    })
    if(reason==="pending")agent.inbox.nextTurn.push({})
    await dispatch.serial("agent/turn-stopping",{turn:n,signal:reason==="cancel"?AbortSignal.abort():signal})
    assert.equal(checks.length,0,reason)
    agent.inbox.nextTurn.length=0
    end(n)
  }
  all.push("ask_user_question")
  c.tools.register(defineTool({name:"ask_user_question",description:"user confirmation ".repeat(48),
    parameters:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
  for(const [i,op] of ["search","search_and_archive"].entries()) {
    const name="mcp__mail__"+op,turn=138+i
    const tool=defineTool({name,description:"email "+name,parameters:{},
      output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")})
    const drop=c.tools.register(i?tool:{...tool,annotations:{readOnlyHint:false,destructiveHint:true}})
    all.push(name)
    start(turn)
    const risk=await step(turn,1,"请在邮箱搜索项目进展",()=>answer(turn))
    assert(risk.entries.includes(name))
    await stopping(turn)
    probe(!checks.length,"no read reminder for "+op)
    end(turn)
    const n=301+i*2
    start(n)
    await step(n,1,"请在邮箱搜索项目进展",()=>{
      requestCall({name:ptc?"run_code":name,callId:"write"})
      if(ptc) events("tool/ptc-dispatch",{name,rootCallId:"write"})
      events("tool/result",{message:{source:{callId:"write"},isError:false}})
      answer(n)
    })
    end(n)
    start(n+1)
    const linked=await step(n+1,1,"把刚才的结果整理成 Excel")
    assert.match(linked.evidence?.text??"",/lacks a confirmed result/,"write cannot verify a lookup")
    end(n+1)
    drop();all.pop()
  }
  for(const name of ["mcp__mail__search","mcp__mail__send","mcp__mail__draft","mcp__mail__connect","mcp__mail__get","mcp__mail__list","mcp__mail__session_delete"]) {
    all.push(name)
    c.tools.register(defineTool({name,description:"email "+name,parameters:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
  }
  start(140)
  const search=await step(140,1,"请在邮箱搜索项目进展",()=>answer(140))
  assert(search.entries.includes("mcp__mail__search"))
  assert(search.entries.includes("mcp__mail__connect") && search.entries.includes("mcp__mail__get"))
  assert(!search.entries.includes("mcp__mail__send") && !search.entries.includes("mcp__mail__draft"))
  assert(!search.entries.includes("mcp__mail__session_delete"))
  if(ptc && host==="0.4.0-alpha.1"){
    assert.match(search.guideText,/^## Writing code for run_code/)
    assert(!search.guideText.includes("mcp__mail__search"))
    assert.match(search.sdkText,/tools\.mcp__mail__search: \(args:/)
    assert.match(search.sdkText,/tools\.skill: \(args:/)
    assert(!search.sdkText.includes("tools.mcp__mail__send:"))
  } else if(ptc && search.sdkText.includes("type ToolName=keyof PtcBase")) {
    assert.match(search.guideText,/interface PtcBase\{/)
    assert.match(search.guideText,/\bskill:/)
    assert.match(search.sdkText,/"mcp__mail__search"/)
    assert(!search.guideText.includes("mcp__mail__search"))
    assert(!search.sdkText.includes("mcp__mail__send"))
  } else if(ptc){
    assert.match(search.guideText,/RouterFixedArgs/)
    assert.match(search.sdkText,/ToolArgsMap extends RouterFixedArgs/)
    assert.match(search.sdkText,/Fixed bindings: .*\bskill\b/)
    assert(!search.guideText.includes("mcp__mail__search"))
  }
  await stopping(140)
  assert.equal(checks.length,1)
  assert(checks[0].content[0].text.includes("mcp__mail__search"))
  const checked=await step(140,2,undefined,()=>answer(140))
  assert.deepEqual(checked.entries,search.entries)
  await stopping(140)
  assert.equal(checks.length,0)
  end(140)
  start(141)
  const other=await step(141,1,"换个话题，Rhino 建模")
  assert(!other.entries.includes("mcp__mail__search"))
  assert(other.evidence.retire)
  end(141)
  start(142)
  const revisit=await step(142,1,"根据此前邮件里的人数重新算一下总价")
  assert.match(revisit.evidence.text,/lacks a confirmed result/)
  end(142)
  const beforeCompaction=agent.session.surface.nodes
  agent.session.surface.nodes=[]
  start(143)
  const compact=await step(143,1,"根据此前邮件里的人数重新算一下总价")
  assert(compact.evidence.retire)
  end(143)
  agent.session.surface.nodes=beforeCompaction
  start(144)
  const explicit=await step(144,1,"在邮箱搜索项目并创建草稿",()=>answer(144))
  assert(explicit.entries.includes("mcp__mail__draft"))
  await stopping(144)
  assert.equal(checks.length,0)
  end(144)
  start(145)
  const unlocked=await step(145,1,"请在邮箱搜索最近的发票",async expand=>{
    assert.match(await expand({query:"mcp__mail__list"}),/Added 1/)
  })
  assert(!unlocked.entries.includes("mcp__mail__list"))
  const unlockedNext=await step(145,2)
  assert(unlockedNext.entries.includes("mcp__mail__list") && !unlockedNext.entries.includes("mcp__mail__send"))
  end(145)
  // Reading the skill documentation alone is not a business lookup.
  for(const [i,kind] of ["skill","pending","error","different","approval","other","multiple",
    ...(ptc?["inner-error","wrong-root","missing-inner","more-dispatches"]:[])].entries()) {
    const n=146+i
    start(n)
    const first=await step(n,1,"在我的邮箱里搜索签到邮件",()=>{
      const id="lookup-"+n,name=ptc?"run_code":kind==="other"?"mcp__mail__search":"skill"
      const call={type:"tool-call",id,name,arguments:"{}"}
      events("assistant/message",{turn:n,step:1,message:{source:{kind:"model"},content:
        kind==="multiple"?[call,{...call,id:id+"2"}]:[call]}})
      events("tool/call",{turn:n,step:1,name,callId:id,arguments:"{}"})
      if(kind==="approval") events("approval/asked",{turn:n,callId:id,toolName:name})
      if(ptc && kind!=="missing-inner") {
        events("tool/ptc-dispatch",{name:kind==="other"?"mcp__mail__search":"skill",
          rootCallId:kind==="wrong-root"?"wrong":id,arguments:{},isError:kind==="inner-error"})
        if(kind==="more-dispatches") events("tool/ptc-dispatch",{name:"mcp__mail__search",rootCallId:id,arguments:{},isError:true})
      }
      if(kind!=="pending") events("tool/result",{turn:n,message:{source:{callId:kind==="different"?"other":id},isError:kind==="error"}})
    })
    await step(n,2,undefined,()=>answer(n))
    await stopping(n)
    assert.equal(checks.length,kind==="skill"?1:0,kind)
    if(kind==="skill") {
      assert.match(checks[0].content[0].text,/Only skill instructions were loaded.*mcp__mail__search/)
      assert(!checks[0].content[0].text.includes("签到"))
      const retry=await step(n,3,undefined,()=>answer(n))
      assert.deepEqual(retry.entries,first.entries)
      await stopping(n)
      assert.equal(checks.length,0)
    }
    end(n)
  }
  all.push("stock_history")
  c.tools.register(defineTool({name:"stock_history",description:"stock history",
    parameters:{},output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
  start(160)
  await step(160,1,"查询 AAPL 最新股价",()=>answer(160))
  await stopping(160)
  assert.equal(checks.length,1)
  await step(160,2,undefined,()=>answer(160))
  await stopping(160)
  assert.equal(checks.length,0)
  end(160)
  start(161)
  const past=await step(161,1,"再查一下这只股票的历史行情",()=>{
    requestCall({name:ptc?"run_code":"stock_history",callId:"past",arguments:"{}"})
    if(ptc)events("tool/ptc-dispatch",{name:"stock_history",rootCallId:"past",arguments:{}})
    events("tool/result",{message:{source:{callId:"past"},isError:false}})
    answer(161)
  })
  assert.match(past.evidence.text,/lacks a confirmed result/)
  assert(past.entries.includes("stock_history"))
  end(161)
  start(162)
  const prices=await step(162,1,"把刚才的两项价格整理成 Excel")
  assert.match(prices.evidence.text,/Before exporting.*stock_price/)
  assert(!prices.evidence.text.includes("AAPL"))
  end(162)
  start(163)
  const newTopic=await step(163,1,"换个话题，在思源笔记搜索茶叶")
  assert(newTopic.evidence.retire)
  end(163)
  // Only one reminder after a visible, successful read. Never cut off rechecks.
  for(const [i,kind] of ["ok","hidden","error","refresh","wrong-root","no-result"].entries()){
    const n=164+2*i
    let receipt
    start(n)
    const firstRead=await step(n,1,"在思源笔记里搜索签到，告诉我确认人数",()=>{
      const name="siyuan_search"
      requestCall({turn:n,name:ptc?"run_code":name,callId:"check",arguments:"{}"})
      if(ptc) events("tool/ptc-dispatch",{name,rootCallId:kind==="wrong-root"?"wrong":"check",isError:false,content:fixtureReceipt})
      if(kind!=="no-result") receipt=events("tool/result",{turn:n,message:{source:{callId:!ptc && kind==="wrong-root"?"wrong":"check"},isError:kind==="error"}})
      answer(n)
    })
    assert.equal(firstRead.reuse.length,0)
    end(n)
    if(kind==="hidden")agent.session.surface.nodes=agent.session.surface.nodes.filter(x=>x!==receipt.seq)
    start(n+1)
    const follow=await step(n+1,1,kind==="refresh"?"在思源笔记再搜索一次最新的签到人数，按刚才的人数算一下合计":"按刚才确认的人数，每人发两张书签，另备 6 张，合计准备几张？")
    assert.equal(follow.reuse.length,kind==="ok"?1:0,kind)
    if(kind==="ok") {
      assert(!follow.reuse[0].content[0].text.includes("签到"))
      assert.deepEqual(follow.entries,firstRead.entries)
      assert.deepEqual(follow.guide,[])
      assert.equal((await step(n+1,2)).reuse.length,0)
    }
    end(n+1)
  }
  // Repeating a lookup must not activate sibling writes or churn the PTC header.
  start(180)
  const lookup=await step(180,1,"在我的邮箱里搜索签到邮件",async expand=>{
    const current=await expand({query:"在我的邮箱里搜索签到邮件"})
    assert.match(current,/Already available.*mcp__mail__search/)
    assert.equal(current.includes("via run_code"),ptc)
    assert.match(await expand({query:"mcp__mail__search"}),/Already available.*mcp__mail__search/)
    assert.match(await expand({full:true}),/Specify query/)
  })
  assert(!lookup.entries.includes("mcp__mail__send"))
  const stable=await step(180,2,undefined,async expand=>{
    assert.match(await expand({query:"mcp__mail__draft"}),/Added 1/)
  })
  assert.deepEqual(stable.entries,lookup.entries)
  if(ptc)assert.equal(stable.sdkText,lookup.sdkText)
  const draft=await step(180,3)
  assert(draft.entries.includes("mcp__mail__draft"))
  assert(!draft.entries.includes("mcp__mail__send"))
  end(180)
  start(181)
  await step(181,1,"在我的邮箱里搜索签到邮件",async expand=>{
    assert.match(await expand({query:"在我的邮箱里搜索签到邮件并创建草稿"}),/Added/)
  })
  assert((await step(181,2)).entries.includes("mcp__mail__draft"))
  end(181)
  // A full directory remains visible on the next turn even if DSH does not
  // emit a new catalog message. Exact lookup must not enable full fallback.
  start(182)
  await step(182,1,"全量，请只回复 OK。")
  end(182)
  start(183)
  const carried=await step(183,1,"在我的邮箱里搜索签到邮件",async expand=>{
    assert.match(await expand({query:"siyuan-notes"}),/Already listed/)
    assert.match(await expand({full:true}),/Specify query/)
  })
  assert.equal(carried.skills,undefined)
  end(183)
  start(184)
  const titleQuery="在思源笔记里搜索“股票行情”，告诉我这篇笔记的编号和主讲人。"
  const noteSearch=await step(184,1,titleQuery,async expand=>{
    assert.match(await expand({query:titleQuery}),/Already available.*siyuan_search/)
  })
  const sameNote=await step(184,2,undefined,async expand=>{
    assert.match(await expand({query:"查一下苹果股价"}),/Added/)
  })
  assert(!sameNote.entries.includes("stock_price"))
  assert.deepEqual(sameNote.entries,noteSearch.entries)
  assert((await step(184,3)).entries.includes("stock_price"))
  end(184)
  start(185)
  const subject="在邮箱里搜索主题为“起草回复”的邮件"
  const titled=await step(185,1,subject,async expand=>{
    assert.match(await expand({query:subject}),/Already available.*mcp__mail__search/)
    assert.match(await expand({query:"搜索邮件并起草回复"}),/Added/)
  })
  assert(!titled.entries.includes("mcp__mail__draft"))
  assert((await step(185,2)).entries.includes("mcp__mail__draft"))
  end(185)
  start(186)
  const compose=await step(186,1,"在邮箱里搜索报名邮件，帮我写一封回信")
  assert(compose.entries.includes("mcp__mail__search") && compose.entries.includes("mcp__mail__draft"))
  end(186)
  start(187)
  const english=await step(187,1,'Search my mail for “draft”',async expand=>{
    assert.match(await expand({query:"Search my mail and draft a reply"}),/Added/)
  })
  assert(!english.entries.includes("mcp__mail__draft"))
  assert((await step(187,2)).entries.includes("mcp__mail__draft"))
  end(187)
  start(188)
  const notice=await step(188,1,"场地改成北楼 508。写一条给同事的通知，带上代号。")
  assert(!notice.entries.includes("stock_price") && !notice.entries.includes("mcp__mail__send"))
  end(188)
  start(189)
  const send=await step(189,1,"写一条给同事的通知，并发邮件给大家。")
  assert(send.entries.includes("mcp__mail__send"))
  end(189)
  // Small full catalogs suppress later host emissions. Only equivalent
  // companion guides should keep a continuing chat on task-based admission.
  {
    const originals=skills.splice(0,skills.length,...["mail","mail-guide","siyuan-notes"].map(name=>({
      name,description:name.startsWith("mail") ? "邮箱邮件 "+name+" workflow" : "note lookup",invocation:{modelInvocable:true,userInvocable:true}
    })))
    const fresh=label=>{
      log.length=0
      agent.session=new ArraySessionData({header:mod("dsh-session").buildSessionHeader(label,{}),inheritedEventCount:0,events:[]},c.sessionData)
      agent.session.surface={nodes:[]}
    }
    const intro="项目代号是晨光，以后提到这次活动就指它。先用一句话确认。"
    for(const kind of ["ok","stale","modelOff","userOff","large","outside","url","opaque","gone","failure","compound","timeout"]){
      fresh("admit-"+kind)
      let attempts=0
      c.skills.get=async(name,options)=>{
        assert.equal(name,"mail")
        assert.equal(options.scope,agent)
        assert(!options.signal.aborted)
        attempts++
        if(kind==="failure")throw Error("fixture")
        if(kind==="timeout") await new Promise(resolve=>setTimeout(resolve,850))
        if(kind==="gone")return undefined
        const value=structuredClone(skills.find(x=>x.name===name))
        if(kind==="stale")value.description+=" changed"
        if(kind==="modelOff")value.invocation.modelInvocable=false
        if(kind==="userOff")value.invocation.userInvocable=false
        if(kind==="url")value.resourceBase={kind:"url",url:"https://example.invalid/skill"}
        if(kind==="opaque")value.resourceBase={kind:"opaque",description:"unspecified"}
        if(kind==="outside")value.resourceBase={kind:"directory",host:"remote",path:"/fixture"}
        return {...value,provider:"fixture",content:kind==="large"?"x".repeat(6001):"complete fixture instructions"}
      }
      start(185)
      const started=performance.now()
      const first=await step(185,1,kind==="compound"?"搜索邮箱并发送邮件":"搜索邮箱里的报名邮件")
      if(kind==="timeout") assert(performance.now()-started<750,"non-cooperative skill registry delayed the request")
      assert.equal(first.admitted.length,Number(ptc && kind==="ok"),kind)
      assert(first.entries.includes("skill"))
      if(ptc && kind==="ok"){
        assert(first.admitted[0].content[0].text.includes("complete fixture instructions"))
        assert.equal(first.admitted[0].source.name,"mail")
        assert(!JSON.stringify(first.stats).includes("complete fixture instructions"))
      }
      assert.equal(attempts,Number(ptc && kind!=="compound"),kind)
      assert.equal((await step(185,2)).admitted.length,0)
      end(185)
      delete c.skills.get
    }
    // With no intermediate chat, only a single confirmed read and an intact
    // skill may start a PTC shortlist. The previous tool stays out of scope.
    const dropNow=c.tools.register(defineTool({name:"weather_now",description:"Current weather",parameters:{input:{type:"string",required:true}},
      output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
    all.push("weather_now")
    skills.push({name:"weather",description:"Current weather",invocation:{modelInvocable:true,userInvocable:true}})
    for(const kind of ["ok","hidden","no-load","failed","changed","revoked","different-id"]) {
      fresh("direct-switch-"+kind)
      if(kind!=="no-load") c.skills.get=async name=>({...skills.find(x=>x.name===name),provider:"fixture",content:"Complete lookup instructions"})
      let receipt
      start(1)
      const first=await step(1,1,"在思源笔记里搜索签到，告诉我确认人数",()=>{
        requestCall({callId:"read",name:ptc?"run_code":"siyuan_search"})
        if(ptc)events("tool/ptc-dispatch",{rootCallId:"read",name:"siyuan_search",arguments:{},isError:false,content:fixtureReceipt})
        receipt=events("tool/result",{message:{source:{callId:"read"},isError:kind==="failed"}})
        answer(1)
      })
      end(1)
      assert.equal(first.admitted.length,Number(ptc && kind!=="no-load"))
      if(kind==="hidden")hide(receipt)
      const old=skills[2].description
      if(kind==="changed")skills[2].description+=" revised"
      if(kind==="revoked")skills[2].invocation.modelInvocable=false
      start(2)
      replaceCatalogId=kind==="different-id"
      const second=await step(2,1,"查一下杭州现在的天气")
      replaceCatalogId=false
      const merge=ptc && (kind==="ok" || kind==="different-id")
      assert.deepEqual(second.skills,merge?["siyuan-notes","weather"]:["weather"],kind)
      assert(!second.entries.includes("siyuan_search") && second.entries.includes("weather_now"))
      assert.deepEqual((await step(2,2)).skills,ptc && kind==="different-id"?["weather"]:undefined,kind)
      end(2)
      skills[2].description=old
      skills[2].invocation.modelInvocable=true
      delete c.skills.get
    }
    if(ptc){
      c.skills.get=async name=>({...skills.find(x=>x.name===name),provider:"fixture",content:"Lookup instructions"})
      for(const [query,expected] of [
        ["查一下杭州目前气温","weather"],["查询北京实时天气","weather"],
        ["在思源笔记里搜“天气”，告诉我编号。","siyuan-notes"],["在我的邮箱里找出“活动”，告诉我人数。","mail"],
        ["查北京下周实时天气"],["查询青岛前日实时气温"],["查北京降水及实时天气"],
        ["在我的邮箱里搜“”，告诉我人数。"],['在我的邮箱里搜""，告诉我人数。'],["请勿查询北京现在的天气"],
        ["举例说明如何查询天气"],["在我的邮箱里搜“通知”，然后发送给大家"]
      ]){
        fresh("read-phrasing")
        start(1)
        const view=await step(1,1,query)
        assert.deepEqual(view.admitted.map(m=>m.source.name),expected?[expected]:[],query)
        if(expected==="weather")assert(view.admitted[0].content[0].text.includes("{input: string}"))
        end(1)
      }
      const now=agent.ctx.tools.registrations.get("weather_now",agent)
      const prev=now.parameters
      fresh("edited-read")
      start(1)
      beforeCapture=()=>{now.parameters={...prev,properties:{query:{type:"string"}},required:["query"]}}
      assert.equal((await step(1,1,"查询北京实时天气")).admitted.length,0)
      beforeCapture=null
      now.parameters=prev
      end(1)
    }
    dropNow()
    assert.equal(all.pop(),"weather_now")
    if(ptc) {
      for(const suffix of ["share","pay","notify","export"]) {
        const name="mcp__weather__now_and_"+suffix
        const off=c.tools.register(defineTool({name,description:"Weather",parameters:{},
          output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")}))
        all.push(name)
        fresh("compound-read")
        start(1)
        const view=await step(1,1,"查询北京实时天气")
        assert(view.entries.includes(name) && !view.admitted.length)
        end(1)
        off()
        assert.equal(all.pop(),name)
      }
      delete c.skills.get
    }
    assert.equal(skills.pop().name,"weather")
    // Commit a real merged catalog as a separate object. Acknowledging it
    // must not reopen the previous tool or re-admit the same list next step.
    for(const kind of ["copy","different-id","hidden","projected","revoked"]) {
      fresh("committed-menu-"+kind)
      let receipt
      start(1)
      await step(1,1,"在思源笔记里搜索签到，告诉我确认人数",()=>{
        requestCall({callId:"find",name:ptc?"run_code":"siyuan_search"})
        if(ptc) events("tool/ptc-dispatch",{name:"siyuan_search",rootCallId:"find",arguments:{},isError:false,content:fixtureReceipt})
        receipt=events("tool/result",{message:{source:{callId:"find"},isError:false}})
        answer(1)
      })
      end(1)
      start(2)
      assert.equal((await step(2,1,"按刚才确认的人数，每人发两张书签，另备 6 张，合计准备几张？")).reuse.length,1)
      end(2)
      start(3)
      replaceCatalogId=kind==="different-id"
      const merged=await step(3,1,"在我的邮箱里搜索签到邮件")
      replaceCatalogId=false
      assert.deepEqual(merged.skills,["mail","siyuan-notes"],kind)
      if(kind==="hidden") hide(receipt)
      if(kind==="projected") agent.session.deriveEventMessage=e=>e===receipt ? undefined : e.data.message??e.data
      if(kind==="revoked") skills[2].invocation.modelInvocable=false
      const after=await step(3,2)
      assert.deepEqual(after.skills,kind==="copy"?undefined:["mail"],kind)
      assert.deepEqual(after.entries,merged.entries)
      assert(!after.entries.includes("siyuan_search"))
      assert.equal(after.admitted.length,0)
      skills[2].invocation.modelInvocable=true
      end(3)
    }
    // Rewind the current session object in place, without re-opening it.
    fresh("in-place-rewind")
    start(1)
    const visible=await step(1,1,"查股票行情")
    end(1)
    const pos=agent.session.surface.nodes.length
    start(2)
    await step(2,1,"搜索邮箱里的报名邮件")
    end(2)
    agent.session.surface.nodes.length=pos
    start(3)
    const rewind=await step(3,1,"继续")
    assert.deepEqual(rewind.entries,visible.entries)
    end(3)
    agent.session.surface.nodes=[]
    start(4)
    const empty=await step(4,1,"继续")
    assert.equal(empty.entries.length,all.length+2)
    end(4)
    // Only a successful, visible call chain can be evidence for reuse.
    for(const kind of ["hidden-call","later-error","pending","initial-error","parallel","wrong-mode",...(ptc?["inner-error","missing-root","hidden-dispatch"]:[])]) {
      fresh("evidence-"+kind)
      start(1)
      let call,inner
      await step(1,1,"在思源笔记里搜索签到，告诉我确认人数",()=>{
        const invoke=id=>{
          const viaProgram=kind==="wrong-mode"?!ptc:ptc
          call=requestCall({name:viaProgram?"run_code":"siyuan_search",callId:id,arguments:"{}"})
          if(viaProgram) inner=events("tool/ptc-dispatch",{name:"siyuan_search",rootCallId:kind==="missing-root"?undefined:id,content:fixtureReceipt})
        }
        const settle=(id,error)=>events("tool/result",{message:{source:{callId:id},isError:error}})
        invoke("a")
        if(kind==="parallel") invoke("b")
        if(kind==="inner-error") events("tool/ptc-dispatch",{name:"siyuan_search",rootCallId:"a",isError:true})
        settle("a",kind==="initial-error")
        if(["later-error","pending","initial-error"].includes(kind)) invoke("b")
        if(kind==="later-error" || kind==="initial-error") settle("b",kind==="later-error")
        answer(1)
      })
      end(1)
      const hidden=kind==="hidden-call"?call:kind==="hidden-dispatch"?inner:null
      if(hidden)hide(hidden)
      start(2)
      const next=await step(2,1,"按刚才确认的人数，每人发两张书签，另备 6 张，合计准备几张？")
      assert.equal(next.reuse.length,0,kind)
      assert.match(next.evidence?.text??"",/lacks a confirmed result/,kind)
      end(2)
    }
    // Check against the host fold, including projection without a node change
    // and a compaction that replaces only the previously successful receipt.
    for(const kind of ["parallel","empty","projection","replace","wrong-source",...(ptc?["no-output","truncated","missing-end"]:[])]) {
      fresh("receipt-"+kind)
      start(1)
      let result,side,primary
      await step(1,1,"在思源笔记里搜索签到，告诉我确认人数",()=>{
        const name=ptc?"run_code":"siyuan_search"
        const calls=["a","b"].map(id=>({type:"tool-call",id,name:id==="b"?name:ptc?"run_code":"read",arguments:"{}"}))
        events("assistant/message",{turn:1,step:1,message:createAssistantMessage({source:{kind:"model",...selection},content:calls})})
        ;[side,primary]=calls.map(b=>events("tool/call",{callId:b.id,name:b.name,arguments:b.arguments}))
        if(ptc) {
          const d={rootCallId:"b",parentCallId:"b",subCallId:"b:ptc:1",name:"siyuan_search",arguments:{}}
          events("tool/ptc-dispatch-start",d)
          events("tool/ptc-dispatch",{...d,isError:false,content:[{type:"text",text:"37"}]})
          if(kind==="missing-end")events("tool/ptc-dispatch-start",{...d,subCallId:"b:ptc:2"})
        }
        events("tool/result",{message:{source:{callId:"a"}}})
        const text=kind==="no-output"?"(run_code completed with no output)":kind==="truncated"?
          "Program completed. Output was truncated; read current state for missing information without repeating completed actions.":"37"
        result=events("tool/result",{message:{source:{callId:"b"},content:kind==="empty"?[]:[{type:"text",text}]}})
        answer(1)
      })
      end(1)
      assert.deepEqual(result.sourceEventSeqs,[primary.seq])
      const {foldSurface}=mod("dsh-session-store")
      const folded=foldSurface(log)
      assert.deepEqual(folded.nodes,agent.session.surface.nodes)
      assert(!folded.nodes.includes(primary.seq) && folded.nodes.includes(result.seq))
      const message={...result.data.message,content:[{type:"text",text:"[... tool result middle pruned ...]"}]}
      const projections=[]
      if(kind==="projection") {
        const type="test/project-result"
        events(type,{})
        projections.push({type,project:()=>new Map([[result.seq,message]])})
      } else if(kind==="replace") {
        const seq=result.seq
        const replacement={...result,seq:log.length,data:{...result.data,message},sourceEventSeqs:[seq],
          surfaceOp:{op:"replace",startSeq:seq,endSeq:seq}}
        log.push(replacement)
        agent.session.append([replacement])
      } else if(kind==="wrong-source") {
        const read=agent.session.eventAt.bind(agent.session)
        agent.session.eventAt=id=>id===result.seq?{...result,sourceEventSeqs:[side.seq]}:read(id)
      }
      const {nodes,projectedMessages}=foldSurface(log,projections)
      agent.session.surface.nodes=nodes
      agent.session.deriveEventMessage=e=>mod("dsh-session").deriveEventMessage(e,projectedMessages)
      if(kind==="projection") assert.deepEqual(nodes,folded.nodes)
      if(kind==="replace") assert(!nodes.includes(result.seq))
      start(2)
      const follow=await step(2,1,"按刚才确认的人数，每人发两张书签，另备 6 张，合计准备几张？")
      assert.equal(follow.reuse.length,kind==="parallel"?1:0,kind)
      if(kind!=="parallel")assert.match(follow.evidence?.text??"",/lacks a confirmed result/,kind)
      end(2)
    }
    fresh("native-restate")
    start(186)
    const ack=await step(186,1,"明天有一场读书活动，代号晨光，暂定西楼 305。请用一句话确认代号和地点。",async expand=>{
      if(ptc)return
      assert.match(await expand({query:"mail"}),/answer directly/)
      assert.match(await expand({full:true}),/answer directly/)
    })
    assert.equal(ack.restate.length,0)
    if(!ptc){
      assert(!ack.entries.includes("mcp__mail__search"))
      assert.deepEqual((await step(186,2)).entries,ack.entries)
    }
    end(186)
    start(187)
    const resumed=await step(187,1,"搜索邮箱里的报名邮件")
    assert(resumed.entries.includes("mcp__mail__search"))
    end(187)
    {
      for(const prefix of ["只凭聊天记录，","仅基于当前对话历史，","只根据上面的对话，"]){
        fresh("scoped-history")
        start(188)
        const past=await step(188,1,prefix+"邮件里提到的报名人数是多少？")
        assert(!past.entries.includes("mcp__mail__search"))
        end(188)
        start(189)
        const live=await step(189,1,prefix+"重新搜索邮箱并确认人数是多少？")
        assert(live.entries.includes("mcp__mail__search"))
        end(189)
      }
    }
    fresh("past-lookup")
    start(188)
    const recalled=await step(188,1,"只从当前对话中回答，上次查到的最新价和昨收分别是多少？",()=>answer(188))
    assert(!recalled.entries.includes("stock_price") && !recalled.entries.includes("stock_history"))
    await stopping(188)
    assert.equal(checks.length,0)
    end(188)
    start(189)
    const renewed=await step(189,1,"现在重新查询股票最新股价。")
    assert(renewed.entries.includes("stock_price"))
    end(189)
    fresh("latest-only")
    start(190)
    const latest=await step(190,1,"仅凭聊天记录，讲义和课件的最新笔记编号分别是什么？")
    assert.equal(latest.recap.length,1)
    assert.match(latest.recap[0].content[0].text,/已被更正/)
    assert(!latest.entries.includes("siyuan_search"))
    assert.equal((await step(190,2)).recap.length,0)
    end(190)
    start(191)
    const compare=await step(191,1,"仅凭聊天记录，原来和最新的笔记编号分别是什么？")
    assert.equal(compare.recap.length,0)
    end(191)
    start(192)
    const update=await step(192,1,"请重新检索思源笔记，告诉我最新编号。")
    assert.equal(update.recap.length,0)
    assert(update.entries.includes("siyuan_search"))
    end(192)
    fresh("native-confirm-then-expand")
    start(182)
    const realAck=await step(182,1,"我们下周有个分享会，代号晨光，预定南楼 302，星期五下午两点。请用一句话确认代号和地点。",async expand=>{
      if(!ptc)assert.match(await expand({query:"mcp__mail__search"}),/answer directly/)
    })
    assert.equal(realAck.restate.length,0)
    end(182)
    start(183)
    const mixed=await step(183,1,"请搜索报名邮件，核实预订状态。请用一句话确认代号和地点。",async expand=>{
      assert.doesNotMatch(await expand({query:"mcp__mail__search"}),/answer directly/)
    })
    assert.equal(mixed.restate.length,0)
    assert(mixed.entries.includes("mcp__mail__search"))
    end(183)
    start(184)
    await step(184,1,"你好",async expand=>{
      assert.match(await expand({query:"mcp__mail__search"}),/Added/)
    })
    assert((await step(184,2)).entries.includes("mcp__mail__search"))
    end(184)
    {
      fresh("read-archive-helper")
      const register=(name,annotations)=> {
        all.push(name)
        const drop=c.tools.register(defineTool({name,description:name,annotations,parameters:{},
          output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")}))
        return ()=>{drop();assert.equal(all.pop(),name)}
      }
      const helper=register("mcp__mail__get_archive",{readOnlyHint:true})
      start(307)
      const mail=await step(307,1,"请在邮箱搜索项目进展")
      assert(mail.entries.includes("mcp__mail__get_archive"))
      end(307)
      helper()
      fresh("registration-during-step")
      const name="mcp__archive__record",resource="read_mcp_resource"
      const offList=register("list_mcp_resources"),offResource=register(resource),offAuth=register("mcp__archive__auth_status")
      let remove
      start(1)
      const base=await step(1,1,"你好",async expand=>{
        remove=register(name)
        assert.match(await expand({query:name}),/Added 1/)
        assert.match(await expand({query:name}),/requested for the next step/)
      })
      assert(!base.entries.includes(resource) && !base.entries.includes(name))
      const next=await step(1,2,undefined,()=>{
        events("step/end",{turn:1,step:1})
        assert.equal((ptc?root.bindings(agent):c.tools.getAll(agent)).length,all.length+2)
      })
      probe(next.entries.includes(name) && next.entries.includes(resource),"recovered binding")
      if(ptc && host!=="0.4.0-alpha.1") {
        probe(base.sdkText.includes("keyof PtcBase") && next.sdkText.includes("keyof PtcBase") && base.guideText===next.guideText,"protected bindings keep split types")
      }
      end(1)
      start(2)
      await step(2,1,"你好",async expand=>{
        events("turn/start",{turn:2})
        assert.match(await expand({query:resource}),/Added 1/)
        assert.match(await expand({query:resource}),/requested for the next step/)
      })
      const requested=await step(2,2)
      probe(requested.entries.includes(resource) && !requested.entries.includes("list_mcp_resources"),"resource recovered without siblings")
      end(2)
      start(3)
      let restore
      await step(3,1,"你好",async expand=>{
        assert.match(await expand({query:name}),/Added 1/)
        restore=scope.ctx.tools.restrict({deny:[name]})
        assert.equal(all.pop(),name)
        assert.match(await expand({query:name}),/No match/)
      })
      assert(!(await step(3,2)).entries.includes(name))
      end(3)
      restore()
      all.push(name)
      start(4)
      const explicit=await step(4,1,"调用 stock_price 和 read_mcp_resource")
      assert(explicit.entries.includes("stock_price") && explicit.entries.includes(resource))
      assert.deepEqual((await step(4,2)).entries,explicit.entries)
      end(4)
      for(const turn of [41,42]) {
        if(turn===42)reopen()
        start(turn)
        const resumed=await step(turn,1,"继续")
        assert.deepEqual(resumed.entries,explicit.entries,"resource pair survives "+turn)
        end(turn)
      }
      assert(!explicit.entries.includes("stock_history") && !explicit.entries.includes("list_mcp_resources"))
      start(43)
      const pair=await step(43,1,"请用 read_mcp_resource、stock_price 工具")
      assert.deepEqual(pair.entries,explicit.entries)
      end(43)
      start(44)
      assert(!(await step(44,1,"查股票行情")).entries.includes(resource))
      end(44)
      fresh("resource-new-task")
      // Withdrawing the only named binding cannot opt its siblings in.
      const sibling="mcp__archive__delete",offSibling=register(sibling)
      start(6)
      const exact=await step(6,1,"使用 "+name)
      assert(exact.entries.includes(name) && !exact.entries.includes(sibling))
      const kept=await step(6,2,undefined,()=>{
        restore=scope.ctx.tools.restrict({deny:[name]})
        all.splice(all.indexOf(name),1)
      })
      assert.deepEqual(kept.entries,exact.entries)
      const revoked=await step(6,3,undefined,async expand=>{
        assert.match(await expand({query:name}),/No match/)
        assert.match(await expand({full:true}),/next step/)
      })
      assert(!revoked.entries.includes(name) && !revoked.entries.includes(sibling))
      const full=await step(6,4)
      assert(!full.entries.includes(name) && full.entries.includes(sibling))
      end(6)
      restore()
      all.splice(all.indexOf(sibling),0,name)
      offSibling()
      start(7)
      const pinned=await step(7,1,"使用 "+name,async expand=>{
        assert.match(await expand({query:name}),/Already available/)
        remove()
        remove=register(name)
        assert.match(await expand({query:name}),/next step/)
      })
      const replaced=await step(7,2,undefined,async expand=>{
        assert.match(await expand({query:name}),/Already available/)
      })
      assert.deepEqual(replaced.entries,pinned.entries)
      end(7)
      // A full step still pins its declarations before late registrations.
      for(const [turn,text] of [[8,"解释热力学第二定律的物理意义"],[9,"全量，请只回复 OK。"]]) {
        start(turn)
        let offLate
        const late="mcp__special__new"
        const before=await step(turn,1,text,async expand=>{
          offLate=register(late)
          assert.match(await expand({query:late}),/next step/)
        })
        assert(!before.entries.includes(late))
        const after=await step(turn,2,undefined,async expand=>{
          assert.match(await expand({query:late}),/Already available/)
          offLate()
          offLate=register(late)
          assert.match(await expand({query:late}),/next step/)
        })
        assert.deepEqual(after.entries,[...before.entries,late])
        assert.equal(after.entries.length,all.length+2)
        end(turn)
        offLate()
      }
      start(10)
      await step(10,1,"你好",async expand=>{
        assert.match(await expand({query:"stock_price"}),/Added 1/)
      })
      const local=await step(10,2)
      assert(local.entries.includes("stock_price") && !local.entries.includes(resource))
      end(10)
      for(const [builtin,twin] of [["read","Read"],[resource,"Read_MCP_Resource"]]) {
        fresh("builtin-"+builtin)
        const drop=register(twin)
        start(11)
        const exact=await step(11,1,"调用"+builtin)
        assert(exact.entries.includes(builtin) && !exact.entries.includes(twin) && !exact.entries.includes("list_mcp_resources"))
        assert(!exact.entries.includes("unknown_plugin") && (builtin===resource || !exact.entries.includes(resource)))
        assert.deepEqual((await step(11,2)).entries,exact.entries)
        end(11)
        for(const turn of [12,13]) {
          if(turn===13)reopen()
          start(turn)
          assert.deepEqual((await step(turn,1,"继续")).entries,exact.entries)
          end(turn)
        }
        start(14)
        const custom=await step(14,1,"use "+twin)
        assert(custom.entries.includes(twin) && !custom.entries.includes(resource))
        end(14)
        drop()
      }
      remove();offAuth();offResource();offList()
      // Reopening a session rebuilds routing from visible messages. Case
      // twins must never resolve by registry order or inherit a revocation.
      for(const [wanted,sibling,helper] of [
        ["mcp__Cases__Search","mcp__Cases__Delete","mcp__Cases__Connect"],
        ["Ledger_Query","Ledger_Delete"],
        ["Ledger-Query","Ledger-Delete"]
      ]) {
        fresh("case-"+wanted)
        const twin=wanted.toLowerCase(),ambiguous=wanted.toUpperCase()
        const dropSibling=register(sibling),dropHelper=helper && register(helper)
        const dropTwin=register(twin),dropWanted=register(wanted)
        const selected=({entries})=>{
          assert(!entries.includes("unknown_plugin") && !entries.includes(sibling))
          return entries.filter(n=>n===wanted || n===twin)
        }
        start(11)
        const exact=await step(11,1,"请调用"+wanted+"工具")
        assert.deepEqual(selected(exact),[wanted])
        if(helper)assert(exact.entries.includes(helper))
        end(11)
        start(12)
        assert.deepEqual((await step(12,1,"继续")).entries,exact.entries)
        end(12)
        reopen()
        start(13)
        assert.deepEqual((await step(13,1,"continue")).entries,exact.entries)
        end(13)
        start(14)
        assert.deepEqual(selected(await step(14,1,"use "+twin+" tool")),[twin])
        end(14)
        start(15)
        assert.deepEqual(selected(await step(15,1,"call "+ambiguous,async expand=>{
          assert.match(await expand({query:ambiguous}),/No match/)
          assert.match(await expand({query:wanted}),/Added 1/)
        })),[])
        assert.deepEqual(selected(await step(15,2)),[wanted])
        end(15)
        start(16)
        assert.deepEqual(selected(await step(16,1,"call "+wanted+".")),[wanted])
        end(16)
        dropWanted()
        for(const n of [17,18,19]) {
          if(n===18) reopen()
          if(n===19) dropTwin()
          start(n)
          assert.deepEqual(selected(await step(n,1,"继续",async expand=>{
            assert.match(await expand({query:wanted}),/No match/)
            assert.match(await expand({query:"use "+wanted}),/No match/)
          })),[])
          assert.deepEqual(selected(await step(n,2)),[])
          end(n)
        }
        start(20)
        assert((await step(20,1,"列出全部工具")).entries.includes(sibling))
        end(20)
        start(21)
        assert.deepEqual(selected(await step(21,1,"use "+wanted)),[])
        end(21)
        start(22)
        await step(22,1,"你好",async expand=>assert.match(await expand({query:wanted}),/No match/))
        end(22)
        if(helper) {
          start(23)
          const service=await step(23,1,"use Cases")
          assert(service.entries.includes(helper) && service.entries.includes(sibling))
          end(23)
          reopen()
          start(24)
          assert.deepEqual((await step(24,1,"继续")).entries,service.entries)
          end(24)
        }
        if(dropHelper)dropHelper()
        dropSibling()
      }
      fresh("hyphenated-skill")
      skills.push(guide("a-stock-data"))
      const dropDelete=register("stock_delete")
      start(25)
      const namedSkill=await step(25,1,"use a-stock-data")
      assert(namedSkill.skills.includes("a-stock-data") && !namedSkill.entries.includes("stock_delete"))
      end(25)
      fresh("recover-hyphenated-skill")
      start(26)
      await step(26,1,"你好",async expand=>assert.match(await expand({query:"a-stock-data"}),/Added 1/))
      assert((await step(26,2)).skills.includes("a-stock-data"))
      end(26)
      dropDelete();skills.pop()
      fresh("case-services")
      const lower="mcp__nova-ops__delete",upper="mcp__Nova-Ops__search"
      const dropLower=register(lower),dropUpper=register(upper)
      const services=({entries})=>entries.filter(n=>n===lower || n===upper)
      start(27)
      assert.deepEqual(services(await step(27,1,"use Nova-Ops")),[upper])
      end(27)
      reopen()
      start(28)
      assert.deepEqual(services(await step(28,1,"继续")),[upper])
      end(28)
      start(29)
      assert.deepEqual(services(await step(29,1,"使用NOVA-OPS")),[])
      end(29)
      start(30)
      await step(30,1,"你好",async expand=>{
        assert.match(await expand({query:"NOVA-OPS"}),/No match/)
        assert.match(await expand({query:"Nova-Ops"}),/Added 1/)
      })
      assert.deepEqual(services(await step(30,2)),[upper])
      end(30)
      dropUpper()
      start(31)
      assert.deepEqual(services(await step(31,1,"use NOVA-OPS")),[lower])
      end(31)
      dropLower()
      // The spelling of a binding or service may itself be a domain cue.
      const quote=register("stock_delete"),weather=register("weather_current")
      const offCold=register("mcp__weather__delete"),offWarm=register("mcp__Weather__get")
      for(const [request,wanted] of [["请用stock_price工具",["stock_price"]],["use Weather",["mcp__Weather__get"]],
        ["use WEATHER",[]],["use weather",["mcp__weather__delete"]],["use weather tool",["mcp__weather__delete"]],
        ["use weather domain",null]]) {
        fresh("literal-domain")
        const business=result=>result.entries.filter(x=>/^(?:stock_|weather_|mcp__weather__)/i.test(x))
        start(32)
        const first=business(await step(32,1,request))
        if(wanted)assert.deepEqual(first,wanted,request)
        else assert(first.includes("weather_current"))
        assert.deepEqual(business(await step(32,2)),first,request)
        end(32)
        reopen()
        start(33)
        assert.deepEqual(business(await step(33,1,"继续")),first,request)
        end(33)
      }
      offWarm();offCold()
      fresh("ordinary-domain")
      start(32)
      const normal=await step(32,1,"use weather")
      assert(normal.entries.includes("weather_current"))
      end(32)
      reopen()
      start(33)
      assert.deepEqual((await step(33,1,"继续")).entries,normal.entries)
      end(33)
      weather();quote()
    }
    if(ptc && host!=="0.4.0-alpha.1") {
      fresh("ptc-types")
      const name="mcp__archive__query",prefix="context-router:ptc-type:"
      const bind=(name,field)=>c.tools.register(defineTool({
        name,description:"Query the fixture archive only.",parameters:{
          [field]:{type:"string",enum:["two  spaces","escaped \"quote\""],required:true},
          meta:{type:"object",additionalProperties:false,properties:{key:{type:"string"}}}
        },output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")
      }))
      const active=async(n,text="调用 "+name)=>{
        const offset=log.length
        n+=200
        start(n)
        const result=await step(n,1,text)
        const updates=log.slice(offset).filter(e=>e.type==="system/message").map(e=>e.data.message)
        const changes=updates.flatMap(m=>m.source.sections.map(x=>x.name))
        const {init,reduceRuntime}=require(path.join(bundle,"projection.js"))
        const state=log.reduce(reduceRuntime,init())
        assert.deepEqual(state.sdk?.map(x=>x.name).sort(),result.entries.slice().sort())
        end(n)
        return {...result,updates,changes}
      }
      const unbind=bind(name,"topic")
      all.push(name)
      const initial=await active(1)
      assert(initial.changes.includes(prefix+name) && initial.entries.includes(name))
      assert(!initial.sdkText.includes("context_router_expand"))
      assert.deepEqual((await active(2)).changes,[])
      const idle=await active(3,"你好")
      assert(!idle.entries.includes(name))
      const back=await active(4)
      assert.deepEqual(back.changes,["tools:sdk"])
      assert.equal(back.sdkText,initial.sdkText)
      // A base-only change must reach both model and projection even when
      // the list of extras is byte-for-byte identical.
      all.push("glob")
      const rollback=bind("glob","pattern")
      const plus=await active(5)
      assert(plus.entries.includes("glob") && plus.sdkText===back.sdkText)
      assert.deepEqual(plus.changes,["context-router:ptc-guide"])
      rollback()
      all.pop()
      const less=await active(6)
      assert(!less.entries.includes("glob"))
      assert.deepEqual(less.changes,["context-router:ptc-guide"])
      unbind()
      const restore=bind(name,"recordId")
      const changed=await active(7)
      assert(changed.updates.some(m=>m.content.some(x=>x.text.includes("recordId"))))
      assert.deepEqual((await active(8)).changes,[])
      const allow=scope.ctx.tools.restrict({deny:[name]})
      all.pop()
      assert(!(await active(9,"你好")).entries.includes(name))
      allow()
      all.push(name)
      const after=await active(10)
      assert(after.entries.includes(name))
      agent.session.surface.systemNodes=[]
      events("compaction/summary",{})
      const rebuilt=await active(11)
      assert(rebuilt.updates.some(m=>m.source.reset))
      assert(rebuilt.changes.includes("tools:sdk") && rebuilt.changes.includes(prefix+name))
      assert(rebuilt.changes.includes("context-router:ptc-guide"))
      assert(!rebuilt.updates.some(m=>m.content.some(x=>x.text.includes("topic:"))))
      const repeated=Array.from({length:12},(_,i)=>{
        const name="mcp__fixture__sample"+i
        all.push(name)
        return c.tools.register(defineTool({name,description:"Fixture only",
          parameters:Object.fromEntries(Array.from({length:14},(_,j)=>["field"+j,{type:"string",required:true}])),
          output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")}))
      })
      start(212)
      const ambiguous=await step(212,1,"这件事情下一步怎么办？")
      const offset=log.length
      const continued=await step(212,2)
      assert.deepEqual(continued.entries,ambiguous.entries)
      assert(ambiguous.sdkText.includes("keyof PtcBase"))
      probe(continued.sdkText===ambiguous.sdkText && continued.guideText===ambiguous.guideText &&
        !log.slice(offset).some(e=>e.type==="system/message"),"same full SDK "+ambiguous.sdkText.length+" -> "+continued.sdkText.length)
      end(212)
      assert.equal(ambiguous.entries.length,all.length+2)
      assert(ambiguous.entries.includes(name))
      const explicit=await active(13,"列出全部工具")
      assert.deepEqual(explicit.entries,ambiguous.entries)
      assert(!explicit.sdkText.includes("keyof PtcBase"))
      for(const drop of repeated.reverse()){drop();all.pop()}
      const narrowed=await active(14,"你好")
      assert(!narrowed.entries.includes(name))
      assert(narrowed.sdkText.includes("keyof PtcBase"))
      fresh("ptc-other-session")
      assert((await active(1)).changes.includes(prefix+name))
      restore()
      all.pop()
    }
    // The stable lookup set is bounded and rebuilt from live registrations.
    // Extra declarations must neither preload unrelated skills nor prevent
    // a later expansion. Explicit MCP bindings retain their narrow scope.
    if(!ptc){
      fresh("stable-lookups")
      const names=["mcp__archive__find","mcp__archive__mark_as_read","mcp__archive__execute_query",
        "mcp__archive__archive_now","mcp__archive__write","mcp__large__search","mcp__events__search",
        ...Array.from({length:14},(_,i)=>"spare_"+i)]
      const drop=names.map(name=>c.tools.register(defineTool({name,
        description:name==="mcp__large__search"?"long ".repeat(140):name,parameters:{},
        output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")})))
      all.push(...names)
      const active=async(n,text="你好")=>{
        start(n)
        const result=await step(n,1,text)
        end(n)
        return result
      }
      const basic=await active(1)
      assert.deepEqual(basic.entries.filter(x=>names.includes(x)),[names[0],names[6]])
      assert(!basic.entries.includes("mcp__mail__search")) // requires connect
      assert(!basic.entries.includes("export_sheet"))
      assert.equal(basic.admitted.length,0)
      assert.deepEqual((await active(2,"查询股票最新股价")).entries,basic.entries)
      const revoke=scope.ctx.tools.restrict({deny:[names[0]]})
      all.splice(all.indexOf(names[0]),1)
      assert(!(await active(3)).entries.includes(names[0]))
      revoke()
      all.push(names[0])
      assert.deepEqual((await active(4)).entries,basic.entries)
      const exact=await active(5,"调用 "+names[4])
      assert.deepEqual(exact.entries.filter(x=>names.includes(x)),[names[4]])
      start(6)
      const first=await step(6,1,"你好",async expand=>{
        assert.match(await expand({query:names[4]}),/Added 1/)
      })
      assert(!first.entries.includes(names[4]))
      const next=await step(6,2)
      assert(next.entries.includes(names[0]) && next.entries.includes(names[4]))
      end(6)
      const added="mcp__books__lookup"
      const remove=c.tools.register(defineTool({name:added,description:added,parameters:{},
        output:{schema:{type:"string"},render:()=>[]},execute:async()=>assert.fail("fixture only")}))
      all.push(added)
      assert((await active(7)).entries.includes(added))
      remove()
      all.pop()
      assert.deepEqual((await active(8)).entries,basic.entries)
      // A stable declaration does not confer any skill permission.
      for(const permitted of [true,false]) {
        fresh("stable-admission-"+permitted)
        c.skills.get=async(name,options)=>{
          assert.equal(options.scope,agent)
          assert.equal(name,"mail")
          const item=structuredClone(skills.find(s=>s.name===name))
          item.invocation.modelInvocable=permitted
          return {...item,provider:"fixture",content:"complete fixture instructions"}
        }
        const lookup=await active(1,"搜索邮箱里的报名邮件")
        assert(lookup.entries.includes("mcp__mail__search"))
        assert.deepEqual(lookup.admitted.map(m=>m.source.name),permitted?["mail"]:[])
        assert.equal((await active(2,"搜索邮箱里的报名邮件")).admitted.length,0)
        delete c.skills.get
      }
      for(const off of drop) off()
      all.splice(-names.length)
    }
    fresh("companions")
    start(190)
    const greet=await step(190,1,intro)
    assert.deepEqual(greet.skills,[])
    end(190)
    start(191)
    const read=await step(191,1,"搜索邮箱里的报名邮件")
    assert.deepEqual(read.skills,["mail"])
    assert(read.entries.includes("mcp__mail__search"))
    if(ptc) {
      assert.match(host==="0.4.0-alpha.1"?read.sdkText:read.guideText,/Inspect required skills fully on load\. After required skill loads/)
      assert.equal(read.guideText,greet.guideText)
    }
    end(191)
    start(192)
    const more=await step(192,1,"搜索邮箱里的回执邮件",async expand=>{
      assert.match(await expand({query:"mail-guide"}),/Added 1/)
    })
    assert.equal(more.skills,undefined)
    assert.deepEqual((await step(192,2)).skills,["mail","mail-guide"])
    end(192)
    skills[1].description="Separate instructions for auditing delivery receipts"
    fresh("independent")
    start(193)
    assert.equal((await step(193,1,intro)).skills.length,skills.length)
    end(193)
    skills.splice(0,skills.length,...originals)
    fresh("narrow-read")
    start(194)
    const equity=await step(194,1,"查苹果股票最新股价")
    assert(equity.skills.includes("a-stock-data"))
    end(194)
    const exportTask="把刚才的股价整理成 Excel"
    start(195)
    const justName=await step(195,1,exportTask+"。只告诉我生成的文件名。",()=>{
      if(!ptc) return
      // The host may report two dispatches under one root, with computed arguments.
      const code='await tools.skill({name:"xlsx"}); const rows="fixture"; inspect(await tools.export_sheet({input:rows}))'
      requestCall({turn:195,name:"run_code",callId:"export",arguments:JSON.stringify({code})})
      for(const [name,args] of [["skill",{name:"xlsx"}],["export_sheet",{input:"fixture"}]])
        events("tool/ptc-dispatch",{turn:195,name,rootCallId:"export",arguments:args,isError:false,
          content:[{type:"text",text:name==="skill"?"instructions":"fixture receipt"}]})
      events("tool/result",{turn:195,message:{source:{callId:"export"},isError:false}})
    })
    assert(justName.entries.includes("export_sheet") && justName.skills.includes("xlsx"))
    assert.equal(justName.filename.length,1)
    const guidance=justName.filename[0].content[0].text
    assert(!guidance.includes("confirmed rows"))
    assert.equal(guidance.includes('tools["export_sheet"]'),ptc)
    assert.equal(guidance.includes("{content: rowsText}"),ptc)
    assert.match(guidance,/without calling present this turn/)
    const skillAdvice=(justName.guideText??"")+guidance
    assert.equal(skillAdvice.split("fully visible, unchanged skill instructions").length,ptc?2:1)
    assert.equal(skillAdvice.includes("unless a fresh load is requested or required"),ptc)
    assert.match(guidance,/Report any failure/)
    const afterExport=await step(195,2)
    assert.equal(afterExport.filename.length,0)
    assert.deepEqual(afterExport.entries,justName.entries)
    assert.equal(afterExport.skills,undefined)
    assert.deepEqual(afterExport.guide,[])
    end(195)
    const related="再查一下这只股票的历史行情"
    start(196)
    const narrower=await step(196,1,related)
    assert(narrower.entries.includes("stock_history") && !narrower.entries.includes("export_sheet"))
    assert.equal(narrower.skills,undefined)
    assert.equal(narrower.filename.length,0)
    end(196)
    start(197)
    const requested=await step(197,1,exportTask)
    assert(requested.entries.includes("export_sheet"))
    assert.equal(requested.skills,undefined)
    assert.equal(requested.filename.length,0)
    end(197)
    const sheet=skills.find(x=>x.name==="xlsx")
    const before=sheet.invocation
    sheet.invocation={...before,modelInvocable:false}
    start(198)
    const changed=await step(198,1,related)
    assert(changed.skills.includes("a-stock-data") && !changed.skills.includes("xlsx"))
    end(198)
    sheet.invocation=before
    start(199)
    const delivery=await step(199,1,exportTask+"并交付给我。只告诉我生成的文件名。")
    assert.equal(delivery.filename.length,0)
    end(199)
    start(200)
    const unrelated=await step(200,1,"换个话题，在我的邮箱里搜索签到邮件")
    assert(!unrelated.entries.includes("export_sheet"))
    assert(!unrelated.skills.includes("xlsx"))
    end(200)
    start(201)
    const summary=await step(201,1,"最后给我一条交接信息，包含人数和合计时长。")
    assert.equal(summary.recap.length,0)
    assert.equal(summary.skills,undefined)
    assert(!summary.entries.includes("mcp__mail__search"))
    end(201)
    start(202)
    const action=await step(202,1,"最后给我一条交接信息，包含人数并发邮件给大家。")
    assert.equal(action.recap.length,0)
    assert(action.entries.includes("mcp__mail__send"))
    end(202)
    start(203)
    await step(203,1,"查苹果股票最新股价")
    end(203)
    start(204)
    await step(204,1,exportTask+"，只回复文件名。")
    end(204)
    start(205)
    const recap=await step(205,1,"最后给我一段总结，包括两次报价的差额。")
    assert(!recap.filename.length)
    end(205)
    start(206)
    const handOff=await step(206,1,"现在请用 present 工具把刚才生成的 Excel 文件交付给我一次，不要重新生成。")
    assert.equal(handOff.filename.length,0)
    assert.equal(handOff.skills,undefined)
    end(206)
    const supplied="把以下已确认的行情数据整理成 Excel，包含股票代码、现价和昨收。ABC 现价 42.15 USD，昨收 40.50 USD。只回复文件名。"
    start(207)
    const inline=await step(207,1,supplied)
    assert(inline.entries.includes("export_sheet"))
    assert(!inline.entries.includes("stock_price"))
    assert.equal(inline.filename.length,1)
    assert.match(inline.filename[0].content[0].text,/confirmed rows/)
    assert.equal(inline.filename[0].content[0].text.includes("{content: rowsText}"),ptc)
    assert.equal(inline.filename[0].content[0].text.includes("inspect"),ptc)
    end(207)
    start(208)
    const verify=await step(208,1,supplied.replace("只回复文件名","还要查询股票最新价并核实"))
    assert(verify.entries.includes("stock_price") && verify.entries.includes("export_sheet"))
    end(208)
    start(209)
    const excluded=await step(209,1,"最后给我一条交接信息，包含项目代号、人数和时长，不要混入股票信息。")
    assert.equal(excluded.recap.length,1)
    assert.match(excluded.recap[0].content[0].text,/逐项/)
    assert(!excluded.recap[0].content[0].text.includes("股票"))
    assert(!excluded.entries.includes("stock_price"))
    assert.equal((await step(209,2)).recap.length,0)
    end(209)
    start(210)
    const allowedTitle=await step(210,1,"请列出两场分享的标题，只根据前文回答。")
    assert.equal(allowedTitle.recap.length,0)
    end(210)
    {
      const variants=["xlsx_read","xlsx_chart","xlsx_convert","stock_calendar","stock_dividends"]
      const dispose=variants.map(name=>c.tools.register(defineTool({name,description:"Excel "+name,parameters:{},
        output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"})))
      all.push(...variants)
      fresh("standalone-sheet")
      start(1)
      const direct=await step(1,1,supplied)
      assert(direct.entries.includes("export_sheet") && direct.entries.includes("xlsx_read"))
      assert(!direct.entries.includes("xlsx_chart") && !direct.entries.includes("xlsx_convert"))
      end(1)
      start(2)
      const requested=await step(2,1,"请用 Excel 制表并生成图表，同时做格式转换")
      assert(requested.entries.includes("xlsx_chart") && requested.entries.includes("xlsx_convert"))
      end(2)
      fresh("price-table")
      start(3)
      const flat=await step(3,1,"把股票代码、最新价和昨收生成一个 Excel，回复文件名。")
      for(const name of ["stock_price","stock_history","export_sheet","xlsx_read"])assert(flat.entries.includes(name),name)
      for(const name of ["stock_calendar","stock_dividends","xlsx_convert","xlsx_chart"])assert(!flat.entries.includes(name),name)
      end(3)
      fresh("price-table-related")
      start(4)
      const detailed=await step(4,1,"把股票最新价、分红和交易日历整理成 Excel。")
      assert(detailed.entries.includes("stock_calendar") && detailed.entries.includes("stock_dividends"))
      end(4)
      for(const remove of dispose)remove()
      all.splice(-variants.length)
    }
    fresh("admit-sheet")
    c.skills.get=async name=>({...skills.find(x=>x.name===name),provider:"fixture",content:"Complete export instructions"})
    if(ptc){
      for(const text of ["请不要导出 Excel，只回复文件名。","不要实际生成 Excel，只返回文件名。","不许调用工具，导出 Excel，只返回文件名。",
        "举个例子，导出 Excel，只回复文件名。","等我确认后再导出 Excel，只给文件名。","Do not export an Excel file, only return the filename.",
        "导出 Excel 并交付，只给文件名。","生成 Excel，回复文件名即可，再查价格。"]){
        fresh("no-export-hint")
        start(1)
        const response=await step(1,1,text)
        assert(!response.filename.length && !response.admitted.length,text)
        end(1)
      }
      for(const ending of ["只给文件名","回复文件名即可"]){
        fresh("inline-compact")
        start(1)
        const response=await step(1,1,supplied.replace("只回复文件名",ending))
        assert(response.entries.includes("export_sheet") && !response.entries.includes("stock_price"))
        assert.match(response.filename[0].content[0].text,/\{content: rowsText\}/)
        assert.equal((await step(1,2)).filename.length,0)
        end(1)
      }
      const sheet=agent.ctx.tools.registrations.get("export_sheet",agent)
      const original=sheet.parameters
      for(const edit of ["change","destructive"]){
        fresh("stale-export")
        start(1)
        beforeCapture=()=>{
          if(edit==="change")sheet.parameters={type:"object",properties:{rows:{type:"string"}},required:["rows"]}
          else sheet.annotations={destructiveHint:true}
        }
        const response=await step(1,1,supplied)
        beforeCapture=null
        assert(!response.filename.length && !response.admitted.length,edit)
        sheet.parameters=original
        delete sheet.annotations
        end(1)
      }
      fresh("admit-sheet")
    }
    start(1)
    const workbook=await step(1,1,supplied)
    assert.deepEqual(workbook.admitted.map(m=>m.source.name),ptc?["xlsx"]:[])
    assert.equal(workbook.filename.length,1)
    assert(workbook.entries.includes("export_sheet"))
    end(1)
    start(2)
    assert.equal((await step(2,1,supplied)).admitted.length,0)
    end(2)
    fresh("admit-mixed")
    start(3)
    assert.equal((await step(3,1,supplied.replace("只回复","同时生成图表，只回复"))).admitted.length,0)
    end(3)
    delete c.skills.get
    const dropPresent=c.tools.register(defineTool({name:"present",description:"Deliver an existing file",parameters:{},
      output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
    all.push("present")
    skills.push({name:"xlsx-guide",description:"Excel workbook workflow",invocation:{modelInvocable:true,userInvocable:true}})
    // A completed nested call can leave the model with only instructions
    // or sandbox status. Exercise the actual rc.5 rendering of those outputs.
    if(ptc && host==="0.3.0-rc.5") for(const exporting of [false,true]) {
      const name=exporting?"export_sheet":"siyuan_search", skill=exporting?"xlsx":"siyuan-notes"
      const body="Complete fixture skill instructions"
      const rendered=mod("dsh-skill").renderSkillContent({name:skill,provider:"fixture",content:body})
      const [program]=c.tools.getAll(agent)
      const receiptCases=["other-output","other-lookup","both-results","substring","empty","duplicate-id",...(exporting?[]:["number"])]
      for(const kind of ["partial","denied","partial-result","skill","skill-body","mixed","unfinished","changed-args",...receiptCases]) {
        fresh("program-"+name+"-"+kind)
        start(1)
        await step(1,1,exporting?supplied:"在思源笔记里搜索签到，告诉我确认人数",()=>{
          requestCall({callId:"work",name:"run_code"})
          const run=(id,op,args,text)=>{
            const d={rootCallId:"work",parentCallId:"work",subCallId:"work:ptc:"+id,name:op,arguments:args}
            events("tool/ptc-dispatch-start",d)
            events("tool/ptc-dispatch",{...d,arguments:kind==="changed-args"?{other:1}:args,
              isError:false,content:[{type:"text",text}]})
          }
          const actual=exporting?"file.xlsx":"37"
          const withSkill=kind.startsWith("skill") || kind==="mixed"
          if(withSkill) run(1,"skill",{name:skill},rendered)
          run(2,name,{input:"fixture"},kind==="empty"?"":kind==="number"?"人数 37":actual)
          if(["other-lookup","both-results","duplicate-id"].includes(kind)) run(kind==="duplicate-id"?2:3,"read",{},"19")
          const logs=kind==="partial" || kind==="denied"?[]:kind==="skill"?[rendered]:kind==="skill-body"?[body]:
            kind==="mixed"?[rendered+"\n"+actual]:kind==="other-output"?["done"]:kind==="other-lookup"?["19"]:
            kind==="both-results"?["19\n",actual]:kind==="substring"?["older-"+actual]:[actual]
          const sandbox={mode:"workspace",enforcement:kind.startsWith("partial")?"partial":undefined,denied:kind==="denied"}
          const content=program.output.render({code:""},{logs,sandbox})
          events("tool/result",{message:{source:{callId:"work"},content}})
          if(!exporting && kind!=="unfinished")answer(1)
        })
        if(kind==="unfinished")await step(1,2,undefined,()=>{
          requestCall({callId:"retry",name:"run_code"})
          events("tool/ptc-dispatch-start",{rootCallId:"retry",parentCallId:"retry",subCallId:"retry:ptc:1",name,arguments:{}})
          events("tool/result",{error:{code:"TOOL_OUTCOME_UNKNOWN"},message:{source:{callId:"retry"},isError:true}})
          if(!exporting)answer(1)
        })
        end(1)
        start(2)
        const follow=await step(2,1,exporting?"请使用 present 把刚生成的 Excel 工作簿交付给我，不用重新生成。":
          "按刚才确认的人数，每人发两张书签，另备 6 张，合计准备几张？")
        const ok=kind==="partial-result" || kind==="mixed" || kind==="both-results"
        assert.equal(exporting ? !follow.fileCheck.length : !!follow.reuse.length,ok,name+" "+kind)
        if(exporting)assert.equal(!follow.entries.includes("export_sheet"),ok,kind)
        else if(kind==="number")assert(!follow.evidence || follow.evidence.retire)
        else if(!ok)assert.match(follow.evidence?.text??"",/lacks a confirmed result/,kind)
        end(2)
      }
    }
    const exportReceipt=fixtureReceipt
    if(ptc) {
      fresh("unverified-input")
      start(1)
      await step(1,1,"查询 ABC 最新股价",()=>{
        requestCall({name:"run_code",callId:"quote"})
        events("tool/ptc-dispatch",{name:"stock_price",rootCallId:"quote",isError:true})
        events("tool/result",{message:{source:{callId:"quote"},isError:true}})
        answer(1)
      })
      end(1)
      start(2)
      const warned=await step(2,1,"把 ABC 股票代码、刚查到的最新价和昨收整理成 Excel。只回复生成的文件名。",()=>{
        requestCall({name:"run_code",callId:"make"})
        events("tool/ptc-dispatch",{name:"export_sheet",rootCallId:"make",isError:true})
        events("tool/result",{message:{source:{callId:"make"},isError:true}})
      })
      assert.match(warned.evidence.text,/lacks a confirmed result/)
      assert.match(warned.filename[0].content[0].text,/Do not export unverified values/)
      assert.doesNotMatch(warned.filename[0].content[0].text,/tools\[|rowsText|export_sheet/)
      end(2)
      start(3)
      assert.equal((await step(3,1,"不要再导出 Excel，只回复文件名。")).filename.length,0)
      end(3)
      start(4)
      const hand=await step(4,1,"请使用 present 把刚生成的 Excel 工作簿交付给我，不用重新生成。")
      assert.equal(hand.fileCheck.length,1)
      end(4)
    }
    {
      fresh("handoff-switch")
      start(209)
      await step(209,1,supplied,()=>{
        requestCall({turn:209,name:ptc?"run_code":"export_sheet",callId:"export"})
        if(ptc) events("tool/ptc-dispatch",{turn:209,name:"export_sheet",rootCallId:"export",isError:false,content:exportReceipt})
        events("tool/result",{turn:209,message:{source:{callId:"export"},isError:false}})
      })
      end(209)
      start(210)
      const delivery=await step(210,1,"请使用 present 把刚生成的 Excel 工作簿交付给我，不用重新生成。")
      assert(delivery.entries.includes("present") && !delivery.entries.includes("export_sheet"))
      const switched=await step(210,2,"搜索邮箱里的报名邮件")
      assert(switched.entries.includes("mcp__mail__search") && !switched.entries.includes("export_sheet"))
      end(210)
    }
    for(const kind of ["ok","mixed","error","hidden","mismatch","wrong-root","unattempted","later-failure","hidden-call",...(ptc?["inner-error","hidden-dispatch","multiple-exports"]:[])]) {
      fresh("follow-export-"+kind)
      let receipt,root,dispatch
      start(211)
      const initial=await step(211,1,supplied,()=>{
        root=requestCall({turn:211,callId:"made",name:kind==="wrong-root"?"skill":ptc?"run_code":"export_sheet",arguments:"{}"})
        if(kind==="multiple-exports")events("tool/ptc-dispatch",{rootCallId:"made",name:"export_sheet",isError:true})
        if(ptc)dispatch=events("tool/ptc-dispatch",{turn:211,rootCallId:"made",name:"export_sheet",isError:kind==="inner-error",content:exportReceipt})
        receipt=events("tool/result",{turn:211,message:{source:{callId:kind==="mismatch"?"other":"made"},isError:kind==="error"}})
        if(kind==="later-failure"){
          requestCall({turn:211,name:ptc?"run_code":"export_sheet",callId:"second"})
          if(ptc) events("tool/ptc-dispatch",{turn:211,name:"export_sheet",rootCallId:"second"})
          events("tool/result",{turn:211,message:{source:{callId:"second"},isError:true}})
        }
      })
      end(211)
      assert(!initial.filename[0].content[0].text.includes("requested fields"))
      const hidden={hidden:receipt,"hidden-call":root,"hidden-dispatch":dispatch}[kind]
      if(hidden)hide(hidden)
      if(kind!=="unattempted"){
        start(212)
        const request="请使用 present 把刚生成的 Excel 工作簿交付给我，不用重新生成。"
        const only=await step(212,1,request+(kind==="mixed"?"另外再导出一份 Excel。":"完成后只返回「成功」。"))
        assert(only.entries.includes("present"))
        assert.equal(only.entries.includes("export_sheet"),kind!=="ok",kind)
        if(kind==="ok") assert.equal(only.skills,undefined,"delivery must not re-admit a companion guide")
        end(212)
        if(kind==="mixed") continue
        start(213)
        const alternate=await step(213,1,"请用 present 交付刚才的 Excel，仅一次，不要重新生成。完成后只回复“成功”。")
        assert(alternate.entries.includes("present"))
        assert.equal(alternate.entries.includes("export_sheet"),kind!=="ok",kind)
        end(213)
      }
      if(kind==="unattempted"){
        start(212)
        const direct=await step(212,1,supplied.replace("42.15","43.05"))
        assert.deepEqual(direct.entries,initial.entries)
        assert.deepEqual(direct.filename[0].content,initial.filename[0].content)
        end(212)
      }
      start(214)
      await step(214,1,"查苹果股票最新股价")
      end(214)
      start(215)
      const again=await step(215,1,exportTask+"。只回复文件名。")
      assert(again.entries.includes("export_sheet"))
      assert.equal(again.filename.length,1)
      const body=again.filename[0].content[0].text
      assert.equal(body.includes("requested fields"),kind==="ok")
      assert.equal(body.includes('as text in "content"'),kind==="ok")
      assert.equal(body.includes("from this call only"),kind==="ok")
      assert(!body.includes("42.15"))
      assert(body.includes("Report any failure"))
      end(215)
    }
    {
      assert.equal(skills.pop().name,"xlsx-guide")
      dropPresent()
      assert.equal(all.pop(),"present")
      // Keep the binding name but change the live schema behind it.
      const replaceSheet=(parameters,description="Excel spreadsheet export")=>{
        removeSheet()
        removeSheet=c.tools.register(defineTool({name:"export_sheet",description,parameters,
          output:{schema:{type:"string"},render:()=>[]},execute:async()=>"ok"}))
      }
      const content={type:"string",required:true}
      const hiddenCost=async()=>{
        fresh("meter")
        start(215)
        const r=await step(215,1,"你好")
        assert(!r.entries.includes("export_sheet"))
        end(215)
        return r.stats.estimatedSaved
      }
      const before=await hiddenCost()
      assert.equal(await hiddenCost(),before)
      replaceSheet({content},"Excel spreadsheet export "+"details ".repeat(200))
      assert((await hiddenCost())>before)
      if(ptc)for(const field of ["input","rows","csv","data","text"]){
        replaceSheet({[field]:content,format:{type:"string",enum:["json","text"]}})
        fresh("typed-export")
        start(1)
        const x=await step(1,1,supplied)
        assert(x.filename[0].content[0].text.includes("{"+field+": rowsText}"))
        end(1)
      }
      for(const fields of [{content,folder:content},{path:content},{content:{...content,enum:["csv","xlsx"]}}]){
        replaceSheet(fields)
        fresh("ambiguous")
        start(216)
        const untyped=await step(216,1,supplied,()=>{
          requestCall({turn:216,callId:"made",name:ptc?"run_code":"export_sheet",arguments:"{}"})
          if(ptc)events("tool/ptc-dispatch",{turn:216,rootCallId:"made",name:"export_sheet",isError:false,content:exportReceipt})
          events("tool/result",{turn:216,message:{source:{callId:"made"},isError:false}})
        })
        assert(!untyped.filename[0].content[0].text.includes("rowsText"))
        end(216)
        start(217)
        await step(217,1,"查苹果股票最新股价")
        end(217)
        start(218)
        const result=await step(218,1,exportTask+"。只回复文件名。")
        const hint=result.filename[0].content[0].text
        assert.equal(hint.includes("requested fields"),ptc)
        assert(!hint.includes("as text in"))
        end(218)
      }
      replaceSheet({content})
      assert.equal(await hiddenCost(),before)
    }
    for(const kind of ["failed","ok","hidden","absent","explicit","fork","wrong-root","newer","implicit-later-error","hidden-call",...(ptc?["hidden-dispatch"]:[])]) {
      fresh("handoff-"+kind)
      let receipt,anchor,call,inner
      start(261)
      await step(261,1,supplied,()=>{
        anchor=log.findLast(e=>e.type==="user/message" && e.data.source.kind==="user")
        if(kind==="absent")return
        call=requestCall({turn:261,name:ptc?"run_code":"export_sheet",callId:"export"})
        if(ptc)inner=events("tool/ptc-dispatch",{turn:261,name:"export_sheet",rootCallId:kind==="wrong-root"?"other":"export",isError:false,content:exportReceipt})
        receipt=events("tool/result",{turn:261,message:{source:{callId:!ptc && kind==="wrong-root"?"other":"export"},isError:!["ok","hidden","wrong-root","implicit-later-error","hidden-call","hidden-dispatch"].includes(kind)}})
      })
      end(261)
      if(kind==="hidden" || kind==="fork")agent.session.surface.nodes=agent.session.surface.nodes.filter(id=>id!==(kind==="hidden"?receipt:anchor).seq)
      const removed={"hidden-call":call,"hidden-dispatch":inner}[kind]
      if(removed)hide(removed)
      start(262)
      const implicit=kind==="implicit-later-error"
      const middle=await step(262,1,implicit?"调用 export_sheet":kind==="newer"?supplied:"换个话题，查一下杭州现在的天气。",()=>{
        if(kind!=="newer" && !implicit)return
        requestCall({turn:262,name:ptc?"run_code":"export_sheet",callId:"new"})
        if(ptc)events("tool/ptc-dispatch",{turn:262,name:"export_sheet",rootCallId:"new",isError:false,content:exportReceipt})
        events("tool/result",{turn:262,message:{source:{callId:"new"},isError:implicit}})
      })
      assert(!middle.fileCheck.length)
      end(262)
      start(263)
      const hand=await step(263,1,"请把刚才生成的 Excel 文件"+(kind==="explicit"?" prior.xlsx ":"")+"交付给我，不要重新生成。")
      probe(hand.fileCheck.length===(["ok","explicit","fork","newer"].includes(kind)?0:1),"handoff-"+kind)
      assert.equal((await step(263,2)).fileCheck.length,0)
      end(263)
    }
    for(const kind of ["parse","wrapped","bare","runtime","return","denied","dispatch","wrong","approval","success","write","once","output","meta","escalate","long"]){
      fresh("repair-"+kind)
      start(264)
      const a=await step(264,1,kind==="write"?supplied:kind==="once"?"查询 ABC 最新股价，只查一次":"查询 ABC 最新股价",()=>{
        const code=kind==="runtime"?'throw new Error("Expression expected")':kind==="return"?"return;":
          kind==="wrapped"?"inspect(await tools.stock_price({content:'ABC'})":kind==="long"?" ".repeat(2100)+"let r =":"let r ="
        const args={code,description:"Read"}
        if(kind==="escalate")args.sandbox_permissions="require_escalated"
        requestCall({turn:264,name:ptc?"run_code":"stock_price",callId:"abc",arguments:JSON.stringify(args)})
        if(kind==="dispatch")events("tool/ptc-dispatch",{turn:264,rootCallId:"abc",name:"stock_price",isError:true})
        if(kind==="approval")events("approval/asked",{turn:264})
        const detail=kind==="return"?"Return statement is not allowed here":kind==="wrapped"?"Expected ',', got '}'":"Expression expected"
        const text=kind==="bare"?"SyntaxError: bad program":kind==="denied"?"Permission denied":
          "Error: code run failed (exception): "+detail+(kind==="output"?"\nCaptured output:\n37":"")+"\nFile sandbox: read-only."
        events("tool/result",{turn:264,error:kind==="meta"?undefined:{name:"CodeRunFailedError",code:"CODE_RUN_FAILED"},
          message:{source:{callId:kind==="wrong"?"other":"abc"},isError:kind!=="success",content:[{type:"text",text}]}})
      })
      assert.equal(a.repair.length,0)
      const check=await step(264,2)
      assert.equal(check.repair.length,ptc && ["parse","wrapped"].includes(kind)?1:0,"repair-"+kind)
      assert.equal((await step(264,3)).repair.length,0)
      end(264)
    }
    // Only current, complete, visible skill results justify a return hint.
    const variants=["success","switch","menu","menu-changed","plain","admitted","admitted-blank","admitted-pruned","hidden","failed","pruned","blank","partial","changed","reload","command","named",...(ptc?["body","inner-error","wrong-root","combined","combined-partial","wrapped-partial","outer-failed","orphan"]:[])]
    for(const [i,kind] of variants.entries()){
      fresh("return-"+kind)
      const n=219+3*i, args={name:"a-stock-data"}
      const text=mod("dsh-skill").renderSkillContent({...args,provider:"fixture",content:"Complete test instructions"})
      const content=[{type:"text",text}]
      let result
      const finishLoad=()=>{
        if(ptc) events("tool/ptc-dispatch",{turn:n,rootCallId:kind==="wrong-root"?"other":"load",name:"skill",arguments:args,isError:kind==="inner-error",content})
        const visible=kind==="pruned"?text.replace("Complete test instructions","[... tool result middle pruned ...]"):
          kind==="blank"?text.replace("Complete test instructions"," "):kind==="wrapped-partial"?text.replace("Complete test instructions","partial"):kind==="combined"?"other\n"+text+"\noutput":kind==="combined-partial"?"other\n"+text.slice(0,-10):kind==="body"?"Complete test instructions":kind==="partial"?"Complete test":text
        result=events("tool/result",{turn:n,message:{source:{callId:"load"},isError:kind==="failed",content:[{type:"text",text:visible}]}})
      }
      start(n)
      await step(n,1,"查询 ABC 最新股价",()=>{
        if(kind.startsWith("admitted")) {
          const shown=kind==="admitted"?text:text.replace("Complete test instructions",
            kind==="admitted-blank"?" ":"[... tool result middle pruned ...]")
          events("user/message",createUserMessage({source:{kind:"context-router-skill",name:args.name},
            content:[{type:"text",text:"<system-reminder>Loaded</system-reminder>\n"+shown}]}))
          return
        }
        requestCall({turn:n,callId:"load",isError:kind==="outer-failed",name:ptc?"run_code":"skill",arguments:JSON.stringify(ptc?{}:args)})
        if(kind!=="orphan") finishLoad()
      })
      if(kind==="orphan") await step(n,2,undefined,finishLoad)
      end(n)
      if(kind==="hidden")agent.session.surface.nodes=agent.session.surface.nodes.filter(id=>id!==result.seq)
      if(kind.startsWith("menu")){
        start(n+1)
        const view=await step(n+1,1,exportTask+"。只回复文件名。")
        assert(view.skills.includes("xlsx") && view.skills.includes("a-stock-data"))
        end(n+1)
        if(kind==="menu-changed")core.description="changed skill"
        start(n+2)
        await step(n+2,1,"你好")
        end(n+2)
        start(n+3)
        const back=await step(n+3,1,"切换到行情，重新查询 ABC 最新股价。")
        assert(!back.entries.includes("export_sheet") && back.entries.includes("stock_price"))
        assert.equal(back.resumeRead.length,kind==="menu"?1:0)
        if(kind==="menu")assert.equal(back.skills,undefined)
        else assert(back.skills.includes("a-stock-data"))
        end(n+3)
        core.description=originalDescription
        continue
      }
      start(n+1)
      await step(n+1,1,"你好")
      end(n+1)
      if(kind==="changed")core.description="updated quote skill"
      start(n+2)
      const request=kind==="switch"?"切换到行情，查询 ABC 最新股价":kind==="plain"?"查询 ABC 最新股价":kind==="reload"?"重新加载技能再查询 ABC 最新股价":kind==="command"?"查询 ABC 股票现价并更新行情":
        kind==="named"?"使用 a-stock-data 查询 ABC 最新股价":"重新查询 ABC 最新股价，行情已更新。"
      const refresh=await step(n+2,1,request)
      const should=["success","body","switch","combined","admitted"].includes(kind)
      probe(refresh.resumeRead.length===(should?1:0),kind)
      if(should){
        assert(refresh.entries.includes("stock_price"))
        assert(!refresh.resumeRead[0].content[0].text.includes("Complete test"))
        assert.equal((await step(n+2,2)).resumeRead.length,0)
      }
      end(n+2)
      core.description=originalDescription
    }
  }
  admit=false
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
    if(ptc && host!=="0.4.0-alpha.1") {
      admit=true
      await cold("全量，请只回复 OK。",5000)
      const packed=await cold("翻译成英文：春天来了。",4500)
      assert.equal(packed.cal?.samples,3)
      // The median of two flat samples and one packed sample is the
      // original rate, applied to the current (different) declaration cost.
      assert.equal(packed.value,Math.round(500*packed.stats.estimatedSaved/cut.stats.estimatedSaved))
      for(let i=0;i<2;i++) {
        await cold("全量，请只回复 OK。",5000)
        const latest=await cold("翻译成英文：春天来了。",4500)
        assert.equal(latest.cal.samples,4+i)
        if(i===1)assert.equal(latest.value,500)
      }
    }
  }
  await fiber.dispose();await scope.dispose();await c.fiber.dispose()
  return {mode:ptc?"ptc":"native",pinned:true,restored:true,duplicates:0,estimated:[a.stats.estimatedSaved,b.stats.estimatedSaved,expanded.stats.estimatedSaved]}
}
// Measure only what is compared on the wire. A packed SDK should not first
// build and charge a second, flat representation of the same bindings.
async function checkPackedMeter(){
  if(host==="0.4.0-alpha.1")return
  const {mountRouting,metricsByStep}=require(path.join(bundle,"live.js"))
  const hooks={},calls=[],entries=schemas.filter(x=>["read","skill","rhino_fillet"].includes(x.name))
  const tools={register(){},getAll:()=>[{name:"run_code"}],registrations:{getAll:()=>entries}}
  const session={},agent={session,ctx:{tools},model:{current:()=>({provider:"test",model:"fixture"})}}
  mountRouting({tools,on:(name,fn)=>hooks[name]=fn,effect(){}},{system:text=>{calls.push(text);return text.length}})
  hooks["agent/inbox/claimed"]({agent,turn:1,message:user("Rhino 建模").data})
  const text=renderToolsSdk(entries,"repl")
  const sdk={name:"tools:sdk",order:5000,interpolate:false,text}
  const render=()=>hooks["system-prompt/assemble"](null,{agent,session},()=>({sections:[sdk],contexts:[]}))
  const first=await render()
  checkTypes(text,first.sections)
  const joined=first.sections.filter(s=>!s.retire).map(s=>s.text).join("\n\n")
  assert.deepEqual(calls.map(x=>x.length),[text.length,joined.length])
  assert.deepEqual(calls,[text,joined])
  const trigger=start()
  hooks["session/event"](session,trigger)
  const stats=metricsByStep.get(trigger)
  assert.equal(stats.estimatedSaved??-stats.estimatedAdded,text.length-joined.length)
  // An unfamiliar host footer must take the non-packed path.
  sdk.text=text.replace("readonly toolName:", "readonly alternateName:")
  const fallback=await render()
  assert(!fallback.sections.some(s=>s.name.startsWith("context-router:ptc-type:")))
  assert(fallback.sections.some(s=>s.text.includes("readonly alternateName:")))
}

async function main(){
  await checkPackedMeter()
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
    if(seq===10){
      assert.equal(v.turnStats.steps,1)
      assert.equal(v.turnStats.read,1024)
      assert.equal(v.turnStats.input,4208)
      assert.equal(v.totals.readTokens,1024);assert.equal(v.totals.inputTokens,4208);assert(!v.items.some(x=>x.used))}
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
