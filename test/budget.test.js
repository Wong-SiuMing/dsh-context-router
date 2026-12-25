import {test} from "node:test"
import assert from "node:assert/strict"
import {view} from "../projection.js"
import {prefixStats} from "./experiment.js"
import {audit,cross,measure,names,skills} from "./bench.js"
import {start,header,context,user,catalog,call,event,reply,replay,simulate} from "./fixture.js"
const h=header("p","m",names), win=context("p","m",8192), end=event("step/end",{})
const setup=[start(),h,win,catalog(...skills)]
const picked=v=>v.items.filter(i=>i.selected).map(x=>x.name)
test("行情与工作簿组合不依靠全量回退过关",()=>{
  const v=simulate(...setup,user(audit.at(-1).text))
  assert.equal(v.status,"shadow");assert(audit.at(-1).need.every(k=>picked(v).includes(k)))
  assert.equal(v.budget,2048);assert(v.required<=v.suggested && v.suggested<=v.budget)
})
test("体积不足整组回退，且不评分不学习",()=>{
  const wide=structuredClone(h);wide.data.header.tools.find(x=>x.name==="stock_price").description="示".repeat(2200)
  const s=replay(...setup,wide,user("股价做成 Excel"),reply("p","m"),call("stock_price"),end)
  const v=view(s);assert.equal(v.reason,"overBudget");assert(v.required>v.budget);assert.equal(v.coverage,null)
  assert.equal(v.chars,v.suggested);assert.equal(v.totals.skipped,1);assert.deepEqual(s.learned,[])
})
test("预算恰好可容纳时不会触发回退；少一字符则回退",()=>{
  const seq=[...setup,user("股价做成 Excel")]
  const n=simulate(...seq).required
  assert.equal(simulate(...seq,context("p","m",4*n)).status,"shadow")
  assert.equal(simulate(...seq,context("p","m",4*n-1)).reason,"overBudget")
})
test("混合领域缺失时仅回退到本次可见目录",()=>{
  const v=simulate(...setup,user("股价做成 Excel"),header("p","m",["stock_price","web_fetch"]))
  assert.equal(v.reason,"missingDomain");assert.deepEqual(picked(v),["stock_price","web_fetch"])
})
test("追问保留原组合，改换主题后不继承",()=>{
  const seq=[...setup,user("把股价写进 Excel"),user("继续，查官网")]
  assert(["stock_price","stock_kline","xlsx","skill","web_search"].every(k=>picked(simulate(...seq)).includes(k)))
  assert(!picked(simulate(...seq,user("换个话题，帮我建模"))).includes("stock_price"))
})
test("同名工具与技能的近期权重隔离，未完成步骤不回填",()=>{
  const seq=[start(),header("p","m",["sculta","skill"]),catalog("sculta"),win,user("建模"),reply("p","m"),call("sculta")]
  assert.equal(simulate(...seq).recentMatches,0);const s=replay(...seq,end,start(2))
  assert.deepEqual(s.recent[0],["native:sculta"]);assert.equal(view(s).recentMatches,1)
})
test("八步后近期偏好失效，冲突不写入",()=>{
  const seq=[...setup,user("股价"),reply("p","m"),call("stock_price"),end]
  assert.equal(simulate(...seq,start(2)).recentMatches,1)
  assert.equal(simulate(...seq,...Array.from({length:9},(_,i)=>start(i+2))).recentMatches,0)
  assert.deepEqual(replay(...setup,user("行情"),reply("other","m"),call("stock_price"),end).learned,[])
})
test("技能和加载器不能拆开，长声明无法挤占全部非必要预算",()=>{
  const wide=structuredClone(h);wide.data.header.tools.find(x=>x.name==="skill").description="x".repeat(5000)
  const v=simulate(...setup,wide,user("建模"));assert.equal(v.status,"shadow");assert(!picked(v).includes("sculta"))
  assert(picked(v).includes("rhino_mesh"));assert.equal(v.suggested<=v.budget,true)
})
test("已知窗口不超预算或明确回退，候选均来自当前目录",()=>{
  for(const w of [64,256,1024,2048,8192,65536,1000000])for(const {text} of [...audit,...cross]){
    const v=simulate(...setup,context("p","m",w),user(text))
    assert(v.budget<=32768);if(v.status==="shadow")assert(v.suggested<=v.budget);else assert.equal(v.suggested,v.chars)
    if(v.items.some(i=>i.kind==="skill" && i.selected))assert(picked(v).includes("skill"))
  }
})
test("跨域调参样例无新增遗漏，不靠全面回退",()=>{
  for(const suite of [audit,cross])for(const mode of ["native","ptc"]){
    const result=measure(mode,8192,undefined,suite);assert.equal(result.missed,0);assert(result.fallback<=2)
  }
})
test("前缀只比较相邻 SDK，含首次冷启动",()=>{
  assert.deepEqual(prefixStats(["abc","abc","abd","ab"]),{steps:4,total:11,shared:7,nonshared:4,changes:2})
  assert.equal(prefixStats(["same","same"]).nonshared,4)
})
