import test from "node:test"
import assert from "node:assert/strict"
import {plan} from "../router.js"

const item=(name,groups,chars=10,kind="sdk")=>({name,groups,chars,kind})
const base=(over={})=>({route:{provider:"fixture",model:"m"},incomplete:false,window:65536,tools:[],sdk:null,skills:[],recent:[],project:[],anchor:null,repair:false,intent:{groups:[],exact:[],focus:[],plain:false,linked:false,offline:false},...over})

test("adaptive policy distinguishes dynamic, stable and fixed",()=>{
  const tools=[item("stock_price",["finance"],5),item("stock_kline",["finance"],6),item("web_search",["web"],7),item("read",["code"],5)]
  const first=plan(base({tools,intent:{groups:["finance"],exact:[],focus:[],plain:false,linked:false,offline:false}}))
  assert.equal(first.policy,"dynamic")
  assert.ok(first.hard.includes("sdk:stock_price"))
  assert.ok(first.optional.length>0)
  const stable=plan(base({tools,anchor:{full:false,keys:["sdk:stock_price"]},intent:{groups:["finance"],exact:[],focus:[],plain:false,linked:true,offline:false}}))
  assert.equal(stable.policy,"stable")
  assert.equal(stable.strategy,"reuse")
  const fixed=plan(base({tools,intent:{groups:["finance","web","code"],exact:[],focus:[],plain:false,linked:false,offline:false}}))
  assert.equal(fixed.policy,"fixed")
  assert.equal(fixed.strategy,"fresh")
  assert.equal(fixed.hard.length,4)
})

test("full fallback recovers only after a linked repair step",()=>{
  const tools=[item("stock_price",["finance"],5),item("stock_kline",["finance"],6),item("web_search",["web"],7)]
  const full=base({tools,window:24,anchor:{full:true,keys:[]},repair:false,intent:{groups:["finance"],exact:[],focus:[],plain:false,linked:false,offline:false}})
  assert.equal(plan(full).reason,"keptFull")
  const repaired={...full,repair:true,intent:{...full.intent,linked:true}}
  const result=plan(repaired)
  assert.equal(result.policy,"recover")
  assert.equal(result.recovery,true)
  assert.ok(result.selected.includes("sdk:stock_price"))
  assert.notEqual(result.reason,"keptFull")
})

test("hard and optional sets stay within the candidate budget",()=>{
  const tools=[item("stock_price",["finance"],5),item("stock_kline",["finance"],6),item("a-stock-data",["finance"],8)]
  const result=plan(base({tools,window:24,intent:{groups:["finance"],exact:[],focus:[],plain:false,linked:false,offline:false}}))
  assert.ok(result.required>=5)
  assert.ok(result.hard.length>=1)
  assert.ok(result.selected.every(key=>result.hard.includes(key)||result.optional.includes(key)))
  assert.ok(result.suggestedChars<=24)
})

test("fixed broad policy reports budget overflow instead of scoring full as a prediction",()=>{
  const tools=[item("stock_price",["finance"],110),item("web_search",["web"],110),item("rhino_mesh",["cad"],110)]
  const result=plan(base({tools,window:32,intent:{groups:["finance","web","cad"],exact:[],focus:[],plain:false,linked:false,offline:false}}))
  assert.equal(result.budget,8);assert.equal(result.required,330);assert.equal(result.reason,"overBudget")
  assert.equal(result.policy,"fixed");assert.equal(result.uncertain,true)
})

test("stable reuse does not grow from unrelated optional candidates",()=>{
  const tools=[item("stock_price",["finance"],5),item("stock_kline",["finance"],6),item("stock_recent",["finance"],4)]
  const reused=plan(base({tools,anchor:{full:false,keys:["sdk:stock_price"]},
    intent:{groups:["finance"],exact:[],focus:[],plain:false,linked:true,offline:false}}))
  assert.equal(reused.policy,"stable");assert.equal(reused.strategy,"reuse")
  assert.deepEqual(reused.selected,["sdk:stock_price"])
})
