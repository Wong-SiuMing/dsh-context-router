import {test} from "node:test"
import assert from "node:assert/strict"
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {localCalibration} from "../calibration.js"
import {runtimeView,init} from "../projection.js"
import {start,user,header,context,reply,event,catalog} from "./fixture.js"

const route={provider:"sample-provider",model:"sample-model"}
const meter={declared:tools=>100*tools.length,message:m=>m.content[0].text.length}
const stats={removed:2,mcp:1,catalogSize:2,sections:0,estimatedSaved:300,basis:{mode:"native",tools:200,skills:100}}
const rows=auto=>auto.samples(route,"native")
function observe(auto,cut,edit=()=>{}){
  const {provider,model}=route
  const tools=["skill","private-tool","mcp__sample__query"], entries=["core","private-skill"]
  const cat=catalog(...(cut?entries.slice(0,1):entries))
  cat.data.content=[{type:"text",text:"s".repeat(cut?100:200)}]
  const response=reply(provider,model)
  response.data.message.content=[{type:"text",text:"OK"}]
  response.data.usage={inputTokens:cut?950:900,cacheReadTokens:cut?0:500,cacheWriteTokens:cut?50:100}
  const events=[start(),user("private-prompt"),cat,header(provider,model,cut?["skill"]:tools),context(provider,model,8000),response]
  const session={eventAt:i=>events[i]}
  edit(events,session)
  const args=[session,{seq:events.length,data:{turn:1,step:1}},cut?stats:{...stats,removed:0,mcp:0,estimatedSaved:0,basis:undefined},
    cut?tools.slice(1):[],entries.map(name=>({name}))]
  auto.observe(...args)
  return ()=>auto.observe(...args)
}

test("automatic pairs count cache, isolate routes, reject replay and defer to a matching manual profile",async()=>{
  const auto=await localCalibration(null,meter)
  const replay=observe(auto,true)
  const state={...init(),route,tools:[{name:"skill"}],routing:stats}
  const view=(manual=[])=>runtimeView(state,manual,auto)
  assert.equal(view().calibration.source,"learning")
  observe(auto,false)
  replay()
  observe(auto,false)
  assert.deepEqual(rows(auto),[[2,1,200,100,500]])
  assert.deepEqual(auto.samples(route,"ptc"),[])
  for(const change of [{provider:"other"},{model:"other"}]) assert.deepEqual(auto.samples({...route,...change},"native"),[])
  assert.equal(view().routing.estimatedSaved,500)
  assert.equal(view([{...route,native:[[2,1,200,100,411]]}]).routing.estimatedSaved,411)
  assert.equal(view([{...route,native:[[2,1,900,100,411]]}]).calibration.source,"auto")
  assert.equal(stats.estimatedSaved,300)
})

test("long, inherited, interrupted, retried, mismatched and non-comparable requests never form pairs",async()=>{
  for(const edit of [
    e=>e[1].data.content[0].text="x".repeat(257),(_,s)=>s.inheritedEventCount=1,
    e=>e[5].data.interrupted=true,e=>e.push(event("assistant/attempt",{})),
    e=>e[4].data.model="other",e=>e[4].data.contextWindow=10000,
    e=>e[3].data.header.tools[0].name="changed",e=>e[2].data.content[0].text="changed",
    e=>e[1].data.content[0].type="image",e=>e[5].data.message.content[0].type="tool-call",
    e=>e[5].data.usage.inputTokens=2200,e=>delete e[5].data.usage
  ]){
    const auto=await localCalibration(null,meter)
    observe(auto,false)
    observe(auto,true,edit)
    assert.deepEqual(rows(auto),[],String(edit))
  }
})

test("profile cache only saves completed numeric pairs with hashed keys and ignores stale or corrupt data",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"_tmp_router-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,"data","dsh-context-router","calibration-v1.json")
  const auto=await localCalibration(dir,meter)
  observe(auto,false)
  await auto.flush()
  await assert.rejects(readFile(file),{code:"ENOENT"})
  observe(auto,true)
  await auto.flush()
  const text=await readFile(file,"utf8")
  assert.doesNotMatch(text,/private|sample|skill|mcp|prompt|model|provider/)
  const [saved]=JSON.parse(text)
  assert.match(saved.key,/^[a-f0-9]{64}$/)
  assert.deepEqual(rows(await localCalibration(dir,meter)),[[2,1,200,100,500]])
  await writeFile(file,JSON.stringify([{...saved,time:1},{...saved,row:[0,1,0,0,0]}]))
  assert.deepEqual(rows(await localCalibration(dir,meter)),[])
  await writeFile(file,"{")
  assert.deepEqual(rows(await localCalibration(dir,meter)),[])
})
