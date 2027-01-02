import {test} from "node:test"
import assert from "node:assert/strict"
import {mkdtemp,readFile,writeFile,rm,utimes,mkdir,readdir} from "node:fs/promises"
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

test("automatic pairs exclude contradictory provider totals and invalid output counters",async()=>{
  for(const [fields,accepted] of [
    [{outputTokens:10,totalTokens:910},false],
    [{outputTokens:10,totalTokens:1510},true],
    [{totalTokens:1510},true],
    [{outputTokens:-1},false]
  ]) {
    const auto=await localCalibration(null,meter)
    observe(auto,false,e=>Object.assign(e[5].data.usage,fields))
    observe(auto,true)
    assert.equal(rows(auto).length,Number(accepted))
  }
})

test("independent profile writers append their own pairs without replacing or replaying the shared history",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"_tmp_router-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const add=(auto,delta)=>{
    observe(auto,false,e=>e[5].data.usage.inputTokens+=delta)
    observe(auto,true)
  }
  const saved=async()=>rows(await localCalibration(dir,meter)).map(row=>row[4]).sort((a,b)=>a-b)
  const seed=await localCalibration(dir,meter)
  add(seed,0)
  await seed.flush()
  const first=await localCalibration(dir,meter),second=await localCalibration(dir,meter)
  add(first,1)
  await first.flush()
  add(second,2)
  await second.flush()
  assert.deepEqual(await saved(),[500,501,502])
  for(const writer of [first,second]) {
    add(writer,3)
    add(writer,4)
  }
  await Promise.all([first.flush(),second.flush()])
  assert.deepEqual(await saved(),[500,501,502,503,503,504,504])
})

test("an expired lock recovers and shared cache rewrites retain only validated numeric history",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"_tmp_router-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,"data","dsh-context-router","calibration-v1.json")
  const auto=await localCalibration(dir,meter)
  observe(auto,false)
  observe(auto,true)
  await auto.flush()
  const [row]=JSON.parse(await readFile(file,"utf8"))
  await writeFile(file,JSON.stringify([{...row,prompt:"private"}, {...row,key:"private"}, {...row,time:1}]))
  await mkdir(file+".lock")
  const stale=join(file+".lock","655454f4-96aa-4205-b5d9-494013978852.tmp")
  await writeFile(stale,"interrupted")
  await utimes(stale,1,1)
  await utimes(file+".lock",1,1)
  const writers=[auto,...await Promise.all(Array.from({length:3},()=>localCalibration(dir,meter)))]
  for(const [i,writer] of writers.entries()) {
    observe(writer,false,e=>e[5].data.usage.inputTokens+=i+1)
    observe(writer,true)
  }
  await Promise.all(writers.map(w=>w.flush()))
  const text=await readFile(file,"utf8")
  assert.deepEqual(JSON.parse(text).map(x=>x.row[4]).sort(),[500,501,502,503,504])
  assert.doesNotMatch(text,/private|prompt/)
  assert.deepEqual(await readdir(join(dir,"data","dsh-context-router")),["calibration-v1.json"])
})

test("a live writer's staging file survives a competing save",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"_tmp_router-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const root=join(dir,"data","dsh-context-router")
  const lock=join(root,"calibration-v1.json.lock")
  const owner=join(lock,"655454f4-96aa-4205-b5d9-494013978852.tmp")
  await mkdir(lock,{recursive:true})
  await writeFile(owner,"pending")
  // The parent directory can predate the most recent write.
  await utimes(lock,1,1)
  const other=await localCalibration(dir,meter)
  observe(other,false)
  observe(other,true)
  await other.flush()
  assert.deepEqual(rows(other),[[2,1,200,100,500]])
  assert.deepEqual(await readdir(root),["calibration-v1.json.lock"])
  assert.equal(await readFile(owner,"utf8"),"pending")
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

test("matched controls minimize worst normalized imbalance, independent of order or observed saving",async()=>{
  for(const reverse of [false,true]) for(const dimension of ["prompt","catalog","tools"]) {
    const auto=await localCalibration(null,{
      ...meter,declared:tools=>100*tools.length+(tools[0].offset??0)
    })
    const distant=e=>{
      if(dimension==="prompt") e[1].data.content[0].text+="x".repeat(10)
      if(dimension==="catalog") e[2].data.content[0].text+="xxx"
      if(dimension==="tools") e[3].data.header.tools[0].offset=5
      e[5].data.usage.inputTokens+=240
    }
    for(const edit of reverse?[distant,undefined]:[undefined,distant]) observe(auto,false,edit)
    observe(auto,true)
    assert.deepEqual(rows(auto),[[2,1,200,100,500]],dimension)
    observe(auto,true)
    assert.equal(rows(auto)[1][4],740,"consume a control only once")
  }
})

test("unknown windows and invalid metering cannot calibrate a request",async()=>{
  for(const edit of [
    e=>delete e[4].data.contextWindow,e=>e[4].data.contextWindow=-1,
    e=>e[5].data.usage.cacheReadTokens=Number.MAX_SAFE_INTEGER,
    e=>e[5].data.usage.inputTokens=1.5,
    e=>e[3].data.header.tools[0].name="",
    e=>e[5].data.message.content=null,
    e=>e.push(e.splice(3,1)[0]),
    e=>e.push(e.splice(4,1)[0]),
    e=>e.push(e.splice(1,1)[0]),
    e=>e[2].data.content[0].text="bad-meter"
  ]) {
    const auto=await localCalibration(null,{...meter,message:m=>m.content[0].text==="bad-meter"?-1:meter.message(m)})
    observe(auto,false,edit)
    observe(auto,true,edit)
    assert.deepEqual(rows(auto),[],String(edit))
  }
})

test("invalid cache rows never displace a valid pair, and timestamps order the current window",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"_tmp_router-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,"data","dsh-context-router","calibration-v1.json")
  const auto=await localCalibration(dir,meter)
  observe(auto,false)
  observe(auto,true)
  await auto.flush()
  const [sample]=JSON.parse(await readFile(file,"utf8"))
  const valid=Array.from({length:25},(_,i)=>({...sample,time:sample.time-1000+i,row:[2,1,200,100,400+i]}))
  const invalid={...sample,row:[2,1,Number.MAX_SAFE_INTEGER,100,999]}
  await writeFile(file,JSON.stringify([...valid.reverse(),invalid]))
  const restored=await localCalibration(dir,meter)
  assert.deepEqual(rows(restored).map(r=>r[4]),Array.from({length:24},(_,i)=>401+i))
})

test("a tie uses the latest control, and an invalid outcome never selects a second control",async()=>{
  for(const value of [945,0]) {
    const auto=await localCalibration(null,meter)
    observe(auto,false)
    observe(auto,false,e=>e[5].data.usage.inputTokens=value)
    observe(auto,true)
    assert.deepEqual(rows(auto),value?[[2,1,200,100,545]]:[])
    observe(auto,true)
    assert.deepEqual(rows(auto).at(-1),[2,1,200,100,500])
  }
})
