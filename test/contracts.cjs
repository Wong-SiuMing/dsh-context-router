// No desktop profile, provider network, React, DOM, or actual MCP transport.
const assert=require("node:assert/strict")
const {names,skills,cases,holdout,audit,cross,final,fresh,unseen}=require("./bench.js")
const {runExperiment,prefixExperiment,traces}=require("./experiment.js")
const {simulate,sdk,header,context,user,row,catalog}=require("./fixture.js")
async function registerView(mod){
  const factories=new Map(),slot="conversation.view"
  const capture={load:({id,factory})=>factories.set(id,factory)}
  assert.equal(globalThis.window,undefined)
  globalThis.window={__ModuleLoader__:capture}
  try {mod("dsh-client-ui-slots/client");require(process.env.ROUTER_TEST_BUNDLE ? require("node:path").join(process.env.ROUTER_TEST_BUNDLE,"client.js") : "../client.js")} finally {delete globalThis.window}
  const noRender=id=>assert.fail(`Unexpected renderer import: ${id}`)
  const core=factories.get("@deepseek-ai/dsh-client-ui-slots")(noRender)
  const client=factories.get(require("../package.json").name)(noRender)
  let ns,dictionary,language="zh"
  const locale={
    bind(key){return id=>{assert.equal(key,ns);return dictionary[language][id]}},
    register(key,messages){
    ns=key;dictionary=messages;assert.deepEqual(Object.keys(messages.en).sort(),Object.keys(messages.zh).sort())
    for(const lang of ["en","zh"])for(const k of ["confirmed","conflict","interrupted","lastMiss","carried","clear",
      "required","budget","overBudget","missingDomain","unclear","incomplete","recentMatches","fresh","expand","reuse","keptFull","catalogChanged","noWindow"])assert(messages[lang][k])
    return ()=>{ns=undefined;dictionary=undefined}
  }}
  const result=await require("./registry.cjs").mount(mod,core,client,locale,slot,lang=>{language=lang})
  assert.equal(ns,undefined);return result
}
async function localModel(mod,ctx){
  const {LlmAdapter,LlmRuntime}=mod("dsh-llm")
  new LlmRuntime(ctx)
  const routes={lab1:8192,lab2:65536},seen=[]
  class Offline extends LlmAdapter {
    async resolveModel(provider,id){return {provider,id,name:id,context:{contextWindow:routes[provider]}}}
    async *stream(options){seen.push([options.provider,options.model]);yield {type:"finish",reason:"stop"}}
  }
  ctx.llm.registerAdapter(Object.keys(routes),new Offline())
  const signal=AbortSignal.timeout(3000),model="unlisted/adapter-test",sequence=[],counts=[]
  for(const provider of Object.keys(routes)){
    const prepared=await ctx.llm.prepareCall({provider,model},signal)
    const options={...prepared.config,tools:Array.from({length:32},(_,i)=>row("rhino_"+i)),messages:[],signal}
    const results=[];for await(const chunk of prepared.stream(options))results.push(chunk)
    assert.equal(results.at(-1).reason,"stop")
    const [p,m]=seen.at(-1);assert.equal(p,provider);assert.equal(m,model)
    sequence.push(user("建模"),header(p,m,options.tools.map(x=>x.name)),context(p,m,prepared.context.contextWindow))
    const v=simulate(...sequence);assert.equal(v.window,routes[provider]);counts.push(v.items.filter(x=>x.selected).length)
  }
  assert(counts[0]>0 && counts[0]<counts[1]);assert.equal(counts[1],32);assert.equal(seen.length,2)
  return {offlineCalls:seen.length,counts}
}
function declarations(mod,ctx){
  const {createMcpToolDefinition}=mod("dsh-mcp-client")
  const {renderToolsSdk}=mod("dsh-tool-registry-ptc"),render=rows=>renderToolsSdk(rows,"repl")
  const schemas=names.map(name=>({...row(name),description:"Synthetic fixture: "+name,
    parameters:{type:"object",properties:{query:{type:"string"},limit:{type:"integer"}},required:["query"]},
    output:{type:"object",properties:{ok:{type:"boolean"},rows:{type:"array",items:{type:"string"}}}}}))
  const definition=createMcpToolDefinition(ctx,{name:"mcp__rhino__fillet",rawName:"fillet",description:"round an edge",
    inputSchema:schemas[0].parameters,call:()=>assert.fail("No MCP dispatch allowed")})
  const mcp=render([{name:definition.name,description:definition.description,parameters:definition.parameters,output:definition.output.schema}])
  const v=simulate(sdk(mcp),user("建模"),header("lab","any",["run_code"]))
  assert.equal(v.status,"shadow");assert.equal(v.items[0].name,definition.name)
  const before=JSON.stringify(schemas),bench=[]
  for(const [label,suite] of Object.entries({cases,holdout,audit,cross,final,fresh,unseen}))for(const window of [65536,8192]){
    const result=runExperiment(schemas,render,suite,window)
    assert(result.candidate<result.full);assert(!result.reasons.invalid && !result.reasons.drift)
    if(suite!==unseen)assert.equal(result.missed,0)
    bench.push({label,...result})
  }
  const prefix=prefixExperiment(schemas,render,8192)
  assert.equal(prefix.static.changes,0);assert.equal(prefix.dynamic.changes,4)
  const series=Object.entries(traces).flatMap(([name,steps])=>[8192,65536].map(w=>({
    name,...prefixExperiment(schemas,render,w,steps)
  })))
  for(const r of series){
    assert.deepEqual(r.dynamic.failures,[]);assert.deepEqual(r.stable.failures,[])
    assert.equal(r.static.total,r.static.steps*render(schemas).length)
  }
  assert(series.filter(x=>x.name==="alternating").every(r=>r.stable.changes<r.dynamic.changes && r.stable.nonshared<r.dynamic.nonshared))
  const pressure=series.find(x=>x.name==="widening" && x.window===8192).stable
  assert.equal(pressure.decisions[3],"overBudget");assert(["keptFull","fresh","recover"].includes(pressure.decisions[4]))
  assert.equal(pressure.decisions[8],"fresh")
  const quote=(list)=>simulate(sdk(render(list)),user(audit.at(-1).text),catalog(...skills),
    header("lab","any",["run_code"]),context("lab","any",8192))
  const normal=quote(schemas),large=quote(schemas.map(x=>x.name==="stock_kline" ? {...x,description:"x".repeat(3000)} : x))
  const pick=normal.items.filter(i=>i.selected).map(i=>i.name)
  assert.equal(normal.status,"shadow");assert(audit.at(-1).need.every(k=>pick.includes(k)))
  assert.equal(large.reason,"overBudget");assert(large.items.every(i=>i.selected))
  const stress={budget:normal.budget,required:normal.required,pick,oversized:large.required,reason:large.reason}
  assert.equal(before,JSON.stringify(schemas));return {mcpSchema:true,bench,prefix,series,stress}
}
module.exports=async (mod,ctx)=>({view:await registerView(mod),model:await localModel(mod,ctx),...declarations(mod,ctx)})
