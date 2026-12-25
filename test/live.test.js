import {test} from "node:test"
import assert from "node:assert/strict"
import {requestedTool} from "../live.js"
import {installLiveGate} from "../live.js"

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
