import {test} from "node:test"
import assert from "node:assert/strict"
import {requestedTool,installLiveGate,mountRouting,routePresentation} from "../live.js"

const names = new Set(["read","write","web_fetch"])
const msg = (text, extra={}) => ({role:"user",source:{kind:"user"},content:[{type:"text",text}],...extra})

test("live gate accepts only an explicit singleton native tool request", () => {
  assert.equal(requestedTool(msg("调用 read"), names), "read")
  assert.equal(requestedTool(msg("use web_fetch tool"), names), "web_fetch")
  assert.equal(requestedTool(msg("调用 read 和 write"), names), null)
  assert.equal(requestedTool(msg("读取文件"), names), null)
})

test("live gate rejects non-user, attachments, and unknown names", () => {
  assert.equal(requestedTool({...msg("调用 read"),role:"assistant"}, names), null)
  assert.equal(requestedTool({...msg("调用 read"),source:{kind:"runtime-context"}}, names), null)
  assert.equal(requestedTool({...msg("调用 read"),content:[{type:"text",text:"调用 read"},{type:"image",url:"x"}]}, names), null)
  assert.equal(requestedTool(msg("调用 skill"), names), null)
})

function fakeContext(definitionsList=[{name:"read"},{name:"write"}]) {
  const handlers = new Map()
  const on = (name, fn) => {
    const list = handlers.get(name) ?? []
    list.push(fn); handlers.set(name, list)
    return () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1) }
  }
  const emit = (name, ...args) => { for (const fn of [...(handlers.get(name) ?? [])]) fn(...args) }
  const names = definitionsList.map(tool => tool.name)
  let allowed = null
  let restrictCalls = 0
  const definitions = new Map(definitionsList.map(tool => [tool.name, tool]))
  const tools = {
    getAll() { return names.filter(name => allowed === null || allowed.has(name)).map(name => definitions.get(name)) },
    get(name) { return allowed !== null && !allowed.has(name) ? undefined : definitions.get(name) },
    restrict({allow,deny}) {
      restrictCalls++
      const previous = allowed
      allowed = allow ? new Set(allow) : new Set(names.filter(name => !(deny ?? []).includes(name)))
      return () => { allowed = previous }
    },
  }
  const session = {}
  const agent = {session,ctx:{tools}}
  return {on,emit,agent,tools,get restrictCalls(){return restrictCalls}}
}

test("idle preserves the Agent record for a followup turn", async () => {
  const ctx = fakeContext()
  const stop = installLiveGate(ctx)
  ctx.emit("agent/created", {agent:ctx.agent})
  const claim = turn => {
    ctx.emit("session/event", ctx.agent.session, {type:"turn/start",data:{turn}})
    ctx.emit("agent/inbox/claimed", {agent:ctx.agent,turn,message:msg("调用 read")})
    const captured = ctx.tools.getAll(ctx.agent).map(tool => tool.name)
    ctx.emit("agent/status", {agent:ctx.agent,status:"idle"})
    return captured
  }
  assert.deepEqual(claim(1), ["read"])
  assert.deepEqual(ctx.tools.getAll(ctx.agent).map(tool => tool.name), ["read", "write"])
  assert.deepEqual(claim(2), ["read"])
  assert.equal(ctx.restrictCalls, 2)
  stop()
})

test("native auto-index keeps generic tools and only matching specialist", () => {
  const ctx = fakeContext([
    {name:"skill",description:"Load a skill by name."},
    {name:"read",description:"Read a local file."},
    {name:"imagegen",description:"Generate images and illustrations."},
    {name:"stock_price",description:"Read stock prices."},
  ])
  const stop = installLiveGate(ctx)
  ctx.emit("agent/created", {agent:ctx.agent})
  ctx.emit("session/event", ctx.agent.session, {type:"turn/start",data:{turn:1}})
  ctx.emit("agent/inbox/claimed", {agent:ctx.agent,turn:1,message:msg("请帮我生成图片")})
  assert.deepEqual(ctx.tools.getAll(ctx.agent).map(tool=>tool.name),["skill","read","imagegen"])
  stop()
  assert.deepEqual(ctx.tools.getAll(ctx.agent).map(tool=>tool.name),["skill","read","imagegen","stock_price"])
})

test("native auto-index fails open on duplicate or malformed declarations", () => {
  for (const definitions of [
    [{name:"skill",description:"generic"},{name:"imagegen",description:"images"},{name:"imagegen",description:"duplicate"}],
    [{name:"skill"},{name:"imagegen",description:"images"},{name:"stock_price",description:"stocks"}],
  ]) {
    const ctx = fakeContext(definitions)
    const stop = installLiveGate(ctx)
    ctx.emit("agent/created", {agent:ctx.agent})
    ctx.emit("session/event", ctx.agent.session, {type:"turn/start",data:{turn:1}})
    ctx.emit("agent/inbox/claimed", {agent:ctx.agent,turn:1,message:msg("请帮我生成图片")})
    assert.deepEqual(ctx.tools.getAll(ctx.agent).map(tool=>tool.name),definitions.map(tool=>tool.name))
    stop()
  }
})

test("PTC keeps the complete tool surface when scoped bindings are unavailable", () => {
  const handlers = new Map()
  const on = (name, fn) => { const list = handlers.get(name) ?? []; list.push(fn); handlers.set(name, list); return () => {} }
  const emit = (name, ...args) => { for (const fn of [...(handlers.get(name) ?? [])]) fn(...args) }
  const runCode = {name:"run_code"}
  let restrictCalls = 0
  const tools = {
    getAll() { return [runCode] },
    get(name) { return name === "run_code" ? runCode : undefined },
    restrict({allow}) {
      if (allow.length !== 1 || allow[0] !== "read") throw new Error("unknown binding")
      restrictCalls++
      return () => {}
    },
  }
  const agent = {session:{},ctx:{tools}}
  const stop = installLiveGate({on})
  emit("agent/created", {agent})
  emit("session/event", agent.session, {type:"turn/start",data:{turn:1}})
  emit("agent/inbox/claimed", {agent,turn:1,message:msg("调用 read")})
  assert.equal(restrictCalls, 0)
  assert.deepEqual(tools.getAll(agent).map(tool => tool.name), ["run_code"])
  stop()
})

test("capture reads each registry once before restriction and checks the live survivors",()=>{
  const names=["read","stock_price","mcp__mail__search"]
  for(const ptc of [false,true]) for(const mismatch of [false,true]) {
    const {agent,tools,on,emit}=fakeContext(names.map(name=>({name,description:name})))
    const list=tools.getAll, reads=[]
    tools.getAll=()=>{reads.push("catalog");return list()}
    if(mismatch) tools.get=()=>undefined
    if(ptc) agent.ctx.tools={registrations:tools,restrict:tools.restrict,
      getAll(){reads.push("root");return [{name:"run_code"}]}}
    agent.model={current:()=>({provider:"p",model:"m"})}
    let dispose
    mountRouting({tools:{register(){}},on,effect:f=>{dispose=f()}})
    emit("agent/inbox/claimed",{agent,turn:1,message:msg("查股票行情")})
    assert.deepEqual(reads,ptc?["root","catalog","catalog"]:["catalog","catalog"])
    assert.deepEqual(list().map(t=>t.name),mismatch?names:["read","stock_price"])
    dispose()
    assert.deepEqual(list().map(t=>t.name),names)
  }
})

test("plugin guidance respects overlapping prefixes, exact MCP owners and current visibility",()=>{
  const groups=["foo","foo-bar","dsh-foo-bar","orchid","violet","aster","daisy","marigold","host"]
  const bundles=["foo","@example/dsh-foo-bar","orchid","violet","aster","daisy","marigold","@deepseek-ai/host"]
  const deny=new Set(["foo_write","foo_bar_upload","orchid_write","mcp__violet__read",
    "mcp__Aster__read","mcp__daisy_field__read","marigoldish_read","host_read"])
  const r={domain:"spreadsheet",tools:["FOO_BAR_read","mcp__orchid__ping"],plan:{active:true,deny}}
  const visible=()=>routePresentation({contexts:[],sections:groups.map(name=>({name:name+":help",text:name}))},r,bundles)
    .sections.filter(s=>s.text).map(s=>s.text)
  assert.deepEqual(visible(),groups.filter(name=>name!=="violet"))
  groups.push("mcp--violet");bundles.push("mcp--violet")
  r.tools.length=0
  assert.deepEqual(visible(),["aster","daisy","marigold","host"])
  deny.clear()
  assert.deepEqual(visible(),groups)
})

test("context and section matching share one lazy traversal per assembly",()=>{
  const groups=Array.from({length:32},(_,i)=>"orchid"+i)
  let reads=0
  const deny={*[Symbol.iterator]() {
    for(const group of groups) {reads++;yield "mcp__"+group+"__ping"}
  }}
  const r={domain:"spreadsheet",tools:[],plan:{active:true,deny}}
  const rows=groups.map(name=>({name:name+":help",text:"optional"}))
  assert.deepEqual(routePresentation({contexts:rows.slice(0,1),sections:[]},r,groups).contexts,[])
  assert.equal(reads,1)
  const result=routePresentation({contexts:rows,sections:rows.slice().reverse()},r,groups)
  assert.equal(reads,1+groups.length)
  assert.deepEqual(result.contexts,[])
  assert(result.sections.every(s=>s.text===""))
  assert.equal(r.omittedSections,2*groups.length)
})

test("only the owning agent and turn may expand or release a scoped restriction",async()=>{
  const rows=["read","stock_price","mcp__mail__search"].map(name=>({name,description:name}))
  const a=fakeContext(rows), b=fakeContext(rows)
  const handlers=new Map()
  let expand,dispose
  mountRouting({tools:{register:t=>{expand=t.execute}},on:(n,f)=>handlers.set(n,f),effect:f=>{dispose=f()}})
  const model={current:()=>({provider:"p",model:"m"})}
  const session={surface:{nodes:[]}}
  const claim=(ctx,turn,text)=>{
    Object.assign(ctx.agent,{session,model})
    handlers.get("agent/inbox/claimed")({agent:ctx.agent,turn,message:msg(text)})
  }
  const visible=ctx=>ctx.tools.getAll().map(x=>x.name)
  claim(a,1,"查股票行情")
  assert.deepEqual(visible(a),["read","stock_price"])
  claim(b,2,"查邮件")
  assert.equal(visible(a).length,rows.length)
  const scoped=["read","mcp__mail__search"]
  assert.deepEqual(visible(b),scoped)
  handlers.get("agent/disposed")({agent:a.agent})
  handlers.get("session/event")(session,{type:"turn/end",data:{turn:1}})
  const pre=handlers.get("agent/pre-step")
  const decision={kind:"enter",messages:[]}
  assert.equal(await pre({agent:b.agent,turn:1},async()=>decision),decision)
  assert.deepEqual(visible(b),scoped)
  assert.match(await expand({query:"stock_price"},{agent:a.agent}),/No further/)
  await pre({agent:b.agent,turn:2,step:1,messages:[]},async()=>decision)
  assert.equal(visible(b).length,rows.length)
  for(const query of ["  ","x".repeat(161),"bad\nquery"]){
    assert.match(await expand({query},{agent:b.agent}),/Specify/)
    assert.match(await expand({full:true},{agent:b.agent}),/Specify/)
  }
  assert.match(await expand({query:"stock_price"},{agent:b.agent}),/Added 1/)
  dispose()
  assert.equal(visible(b).length,rows.length)
})
