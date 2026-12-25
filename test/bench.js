import {requestText,domainFor,skillsFor} from "../catalog-filter.js"
import {toolPlan} from "../live.js"
import {simulate,user,header,context,catalog,sdk,rawSdk} from './fixture.js'
import {readFileSync} from 'node:fs'
export const names='read write edit grep glob pwsh web_search web_fetch read_image generate_image edit_image rhino_fillet rhino_mesh rhino_export stock_price stock_kline siyuan_search siyuan_read_doc schedule_create task_board_list skill'.split(' ')
export const skills='sculta imagegen a-stock-data docx xlsx pptx pdf siyuan-notes frontend-design'.split(' ')
const load=path=>readFileSync(new URL(path,import.meta.url),'utf8').trim().split(/\r?\n/).map(line=>{
  const [text,ids]=line.split("|");const need=ids ? ids.split(","):[]
  for(const name of need)if(![...names,...skills].includes(name))throw Error(name)
  return {text,need}
})
export const cases=load('./cases.txt'), holdout=load('./holdout.txt'), audit=load('./audit.txt'), cross=load('./cross.txt'), final=load('./final.txt'), fresh=load('./fresh.txt'), unseen=load('./unseen.txt')
export function measure(mode="native",window=65536,rendered=rawSdk(names),suite=cases) {
  const rows=suite.map(({text,need},i)=>{
    const v=simulate(sdk(rendered),user(text),catalog(...skills),header("local","unlisted",mode==="ptc"?["run_code"]:names),context("local","unlisted",window))
    const pick=v.items.filter(x=>x.selected).map(x=>x.name).sort()
    const miss=need.filter(n=>!pick.includes(n)),extra=pick.filter(n=>!need.includes(n))
    return {id:i+1,need:need.length,miss,extra:extra.length,pick,fallback:v.status!=="shadow"}
  })
  const sum=f=>rows.reduce((a,b)=>a+f(b),0)
  return {required:sum(r=>r.need),missed:sum(r=>r.miss.length),extra:sum(r=>r.extra),fallback:sum(r=>+r.fallback),
    selected:sum(r=>r.pick.length),universe:rows.length*(names.length+skills.length),rows}
}
// The legacy measure() above is used by historical budget experiments only.
// The CLI checks the policy used by both live registries.
export function measureRuntime(suite) {
  const rows=names.map(name=>({name,description:name}))
  const catalog=["find-skills","dsh-doc",...skills].map(name=>({name,description:name}))
  let missed=0,required=0,full=0,omittedTools=0,omittedSkills=0
  for(const {text,need} of suite) {
    const messages=[user(text).data],domain=domainFor(messages),q=requestText(messages)
    const plan=toolPlan(rows,domain,q)
    const selected=skillsFor(domain,catalog,q,[],plan.selected.length>0)??catalog
    const keep=new Set([...names.filter(n=>!plan.deny.has(n)),...selected.map(e=>e.name)])
    required+=need.length
    missed+=need.filter(n=>!keep.has(n)).length
    if(!plan.deny.size && selected===catalog) full++
    omittedTools+=plan.deny.size
    omittedSkills+=catalog.length-selected.length
  }
  return {cases:suite.length,required,missed,full,omittedTools,omittedSkills}
}
if(import.meta.main){
  for(const [name,suite] of Object.entries({cases,holdout,audit,cross,final,fresh,unseen})) {
    const report=measureRuntime(suite)
    console.log(name,JSON.stringify(report))
    if(report.missed) process.exitCode=1
  }
}
