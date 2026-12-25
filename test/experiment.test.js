import {test} from "node:test"
import assert from "node:assert/strict"
import {measure,holdout,names,skills} from "./bench.js"
import {compare} from "./experiment.js"
import {event,start,header,context,user,sdk,reply,rawSdk,simulate,sample,row} from "./fixture.js"
import baseline from "./baseline-0.1.json" with {type:"json"}
const schemas=names.map(row), render=rows=>rawSdk(rows.map(x=>x.name)),full=render(schemas)
const seq=[start(),sdk(full),user("查行情"),header("test","any",["run_code"]),context("test","any",8192)]
const v=simulate(...seq)
for(const [i,window] of [65536,8192].entries()) {
  test(`固定回归及原生/PTC 一致性 · ${window}`,()=>{
    const m=measure("native",window)
    const ptc=measure("ptc",window)
    // The two declaration surfaces may classify metadata differently; both must keep required coverage.
    assert.equal(ptc.required,m.required);assert.equal(ptc.missed,m.missed)
    assert.equal(m.required,78);assert.equal(m.missed,0);assert.equal(m.fallback,window===8192?2:1)
    assert.equal(ptc.fallback,1)
    assert(m.extra<baseline[i].extra);assert.equal(baseline[i].required,m.required)
    assert.equal(m.universe,m.rows.length*(names.length+skills.length))
    assert(m.rows.every(r=>r.pick.every(n=>[...names,...skills].includes(n))))
  })
  test(`独立样本报告计入回退，不以全部保留冒充命中 · ${window}`,()=>{
    const m=measure("ptc",window,undefined,holdout)
    assert.equal(m.required,35);assert.equal(m.rows.length,12);assert.equal(m.missed,0);assert(m.fallback<=3)
    assert.equal(m.selected,m.required-m.missed+m.extra)
  })
}
test("声明对照不修改输入，保持声明顺序",()=>{
  const before=JSON.stringify({schemas,v}),r=compare(schemas,full,v,render)
  assert.equal(r.reason,"subset");assert.equal(r.count,2);assert(r.candidate<full.length)
  assert.equal(JSON.stringify({schemas,v}),before)
})
test("窗口未知、声明漂移、格式损坏、生成器抛错均保留全量",()=>{
  for(const r of [compare(schemas,full,{...v,window:null},render),compare(schemas,full,{...v,status:"unverified"},render),
    compare(schemas,full+" ",v,render),compare([...schemas].reverse(),full,v,render),
    compare(schemas,full,v,x=>x===schemas?full:"bad"),compare(schemas,full,v,()=>{throw Error()})]) {
    assert.notEqual(r.reason,"subset");assert.equal(r.full,r.candidate)
  }
})
test("最近已结算遗漏跨步可查，不混入下一步调用",()=>{
  const x=simulate(...sample,start(2),reply("fixture","model-X",2),event("step/end",{}))
  assert.deepEqual(x.lastMiss,{turn:1,step:1,keys:["sdk:read_image"]})
  assert.equal(x.coverage,null);assert(!x.items.some(i=>i.used));assert.equal(x.totals.evaluated,1)
})
test("待核实、沿用、冲突和中断分别显示",()=>{
  const stop=reply("test","any");stop.data.interrupted=true
  assert.equal(v.routeState,"pending"); assert.equal(simulate(...seq,start(2)).routeState,"carried")
  assert.equal(simulate(...seq,reply("else","any")).routeState,"conflict")
  assert.equal(simulate(...seq,stop).routeState,"interrupted")
})
