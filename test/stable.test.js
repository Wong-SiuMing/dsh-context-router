import {test} from "node:test"
import assert from "node:assert/strict"
import {reduce,view} from "../projection.js"
import {names,skills,measure,final,fresh} from "./bench.js"
import {prefixExperiment,traces} from "./experiment.js"
import {start,header,context,user,catalog,call,event,reply,replay,simulate,row,sdk,rawSdk} from "./fixture.js"
const h=header("p","m",names), win=context("p","m",8192), end=event("step/end",{})
const setup=[start(),h,win,catalog(...skills)],price=[...setup,user("查股价"),reply("p","m"),end]
const list=v=>v.items.filter(x=>x.selected).map(x=>x.name)
test("连续同题：已确认才锁定；结算不改写当前推荐",()=>{
  const v=simulate(...price);assert.equal(v.strategy,"fresh")
  assert.equal(simulate(...price,start(2)).strategy,"reuse")
  assert.deepEqual(list(v),list(simulate(...price,start(2))))
  assert.equal(simulate(...price.slice(0,-2),end,start(2)).strategy,"fresh")
})
test("追问增补，保留原组合与加载器；之后不缩回",()=>{
  const seq=[...price,user("再查官网"),start(2)], v=simulate(...seq)
  assert.equal(v.strategy,"expand");assert([...list(simulate(...price)),"web_search","web_fetch"].every(n=>list(v).includes(n)))
  const again=simulate(...seq,reply("p","m",2),end,start(3),user("再查股价"))
  assert.equal(again.strategy,"reuse");assert.deepEqual(list(again),list(v))
})
test("换题在步骤前后均清除旧组合；离线指令不继承网页",()=>{
  const q=user("换个话题，查官网")
  for(const events of [[q,start(2)],[start(2),q]]) {
    const v=simulate(...price,...events);assert.equal(v.strategy,"fresh");assert(!list(v).includes("stock_price"))
  }
  const v=simulate(...setup,user("查官网"),reply("p","m"),end,start(2),user("继续，不要联网，读 cfg.json"))
  assert(list(v).includes("read"));assert(!list(v).includes("web_fetch"))
})
test("换路由、窗口或工具模式不能借用之前的组合",()=>{
  for(const events of [[header("q","m",names)],[header("p","z",names)],[context("p","m",16384)],
      [sdk(rawSdk(names)),header("p","m",["run_code"])]] ){
    assert.equal(simulate(...price,start(2),...events).strategy,"fresh")
  }
})
test("退役能力只触发当前目录回退，不能复活",()=>{
  const remaining=names.filter(n=>n!=="stock_price")
  const v=simulate(...price,start(2),header("p","m",remaining))
  assert.equal(v.reason,"catalogChanged");assert(!list(v).includes("stock_price"));assert.equal(v.chars,v.suggested)
})
test("同名但体积变大时重新计费，不以旧成本放行",()=>{
  const wide=structuredClone(h);wide.data.header.tools.find(x=>x.name==="stock_price").description="x".repeat(2400)
  const seq=[...price,start(2),wide,user("再查官网")]
  const v=simulate(...seq);assert.equal(v.reason,"overBudget");assert(v.required>v.budget)
  assert.equal(simulate(...seq,reply("p","m",2),end,start(3),h).reason,"keptFull")
  assert.equal(simulate(...seq,reply("p","m",2),end,start(3),h,user("查官网")).strategy,"fresh")
})
test("实际漏项只触发下一步全量；不能抬高本步覆盖",()=>{
  const seq=[...price.slice(0,-1),call("read"),end]
  const v=simulate(...seq);assert.equal(v.coverage,"0/1");assert(!list(v).includes("read"))
  const next=simulate(...seq,start(2),call("read"));assert.equal(next.reason,"keptFull");assert.equal(next.coverage,null)
  assert.equal(next.totals.hits,0);assert.equal(next.totals.used,1)
})
test("中断、路由冲突和未知窗口不提交锚点",()=>{
  const stop=reply("p","m");stop.data.interrupted=true
  for(const input of [[stop],[reply("q","m")],[context("p","m"),reply("p","m")]]){
    assert.equal(replay(...price.slice(0,-2),...input,end).staged,null)
  }
})
test("引用 URL 不假设为本地文件，不保存路径或正文",()=>{
  const s=replay(...setup,user("比较 https://example.invalid/PRIVATE_MARK.json 与截图"),reply("p","m"),end)
  const sel=list(view(s));assert(sel.includes("web_fetch")&&sel.includes("read_image")&&!sel.includes("glob"))
  assert(!JSON.stringify(s).includes("PRIVATE_MARK"))
})
test("恢复已暂存或沿用中的投影可重放",()=>{
  const seq=[...price,start(2),user("然后查官网"),reply("p","m",2),end,start(3)]
  for(let i=price.length;i<=seq.length;i++){
    const state=JSON.parse(JSON.stringify(replay(...seq.slice(0,i))))
    assert.deepEqual(view(seq.slice(i).reduce(reduce,state)),simulate(...seq))
  }
})
test("历史漏项在 PTC 及原生回归通过，弱位置提示不单独锁定",()=>{
  for(const suite of [final,fresh])for(const mode of ["ptc","native"])for(const w of [8192,65536]){
    const r=measure(mode,w,undefined,suite);assert.equal(r.missed,0);assert(r.fallback<=suite.length/2)
  }
  assert.equal(simulate(...setup,user("看看本地的那个")).reason,"unclear")
})
test("同一交替轨迹的声明变化减少，非共用量从文本测量",()=>{
  const r=prefixExperiment(names.map(row),rows=>rawSdk(rows.map(x=>x.name)),8192,traces.alternating)
  assert.equal(r.static.changes,0);assert.equal(r.dynamic.changes,9);assert.equal(r.stable.changes,3)
  for(const t of [r.dynamic,r.stable]) {assert.deepEqual(t.failures,[]);assert.equal(t.total-t.shared,t.nonshared)}
})
