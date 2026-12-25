// Test-only counterfactual: never imported by the plugin and never edits a prompt.
import {sdkIndex} from "../router.js"
import {init,reduce,view} from "../projection.js"
import {start,reply,event,user,simulate,catalog,header,context,sdk} from "./fixture.js"
import {skills} from "./bench.js"
export function compare(schemas, full, v, render) {
  const keep = reason=>({reason,full:full.length,candidate:full.length,count:schemas.length})
  if(v.status!=="shadow" || v.mode!=="ptc" || !v.window) return keep("uncertain")
  try {
    const inner=v.items.filter(x=>x.kind==="sdk")
    // DSH sorts the SDK; never pair a schema with its original array position.
    const byName=new Map(schemas.map(x=>[x.name,x]))
    if(inner.length!==schemas.length || byName.size!==schemas.length || inner.some(x=>!byName.has(x.name)) || render(schemas)!==full) return keep("drift")
    const subset=inner.filter(x=>x.selected).map(x=>byName.get(x.name))
    if(!subset.length || subset.length===schemas.length) return keep("unchanged")
    const candidate=render(subset), check=sdkIndex(candidate)
    if(check?.length!==subset.length || check.some((x,i)=>x.name!==subset[i].name) || candidate.length>=full.length) return keep("invalid")
    return {reason:"subset",full:full.length,candidate:candidate.length,count:subset.length}
  } catch {return keep("invalid")}
}
export function runExperiment(schemas,render,suite,window){
  const full=render(schemas), times=[], reasons={}
  const rows=suite.map(({text,need})=>{
    const input=[sdk(full),user(text),catalog(...skills),header("lab","any",["run_code"]),context("lab","any",window)]
    const t=performance.now(), v=simulate(...input)
    times.push(performance.now()-t)
    const result=compare(schemas,full,v,render)
    reasons[result.reason]=(reasons[result.reason]??0)+1
    const picked=new Set(v.items.filter(x=>x.selected).map(x=>x.name))
    return {...result,required:need.length,missing:need.filter(name=>!picked.has(name)),extra:picked.size-need.filter(n=>picked.has(n)).length}
  })
  times.sort((a,b)=>a-b)
  const sum=k=>rows.reduce((a,b)=>a+b[k],0)
  return {window,n:rows.length,full:sum("full"),candidate:sum("candidate"),required:sum("required"),extra:sum("extra"),
    fallbackIds:rows.flatMap((r,i)=>r.reason==="uncertain" ? [i+1] : []),
    fallbackRequired:rows.filter(r=>r.reason==="uncertain").reduce((s,r)=>s+r.required,0),
    missed:rows.reduce((s,r)=>s+r.missing.length,0),reasons,
    failures:rows.flatMap((r,i)=>r.missing.length ? [{id:i+1,missing:r.missing}] : []),
    medianMs:+times[Math.floor((times.length-1)/2)].toFixed(3),p95Ms:+times[Math.ceil(.95*times.length)-1].toFixed(3)}
}

// Only the rendered SDK string participates. Cold first step; compare adjacent strings.
export function prefixStats(texts){
  let prev="",total=0,shared=0,changes=0
  for (const [i,text] of texts.entries()){
    let n=0
    while(n<prev.length && n<text.length && prev[n]===text[n])n++
    if(i && prev!==text)changes++
    total+=text.length;shared+=n;prev=text
  }
  return {steps:texts.length,total,shared,nonshared:total-shared,changes}
}
// The original trace, two recurring workflows, and an intentionally widening task.
const price=["stock_price"], web=["web_search","web_fetch"], notes=["skill","siyuan_search","siyuan_read_doc"]
const excel=["skill","xlsx","write"]
export const traces={
  original:[["查股价",price],["继续",price],["继续做成 Excel",[...price,...excel]],["继续",excel],
    ["查官网发布说明",web],["继续",web],["思源笔记",notes],["继续",notes],["查股价",price],["继续",price]],
  alternating:[["查股价",price],["再查官网",web],["再查股价",price],["再查官网",web],["再查股价",price],
    ["换个话题，查思源笔记",notes],["再搜一下官网",web],["再查思源笔记",notes],["再查官网",web],["再查思源笔记",notes]],
  widening:[["查股价",price],["再查官网",web],["再读思源笔记",notes],["然后做成 Excel",excel],
    ["再看截图",["read_image"]],["再查股价",price],["再查官网",web],["再查思源笔记",notes],
    ["换个话题，查股价",price],["继续",price]]
}
export function prefixExperiment(schemas,render,window,steps=traces.original){
  const full=render(schemas)
  const base=[sdk(full),catalog(...skills),header("lab","any",["run_code"]),context("lab","any",window)].reduce(reduce,init())
  function trial(stable){
    let s=base
    const decisions=[],failures=[]
    const texts=steps.map(([text,need],i)=>{
      s=reduce(s,start(i+1))
      if(!stable)s={...s,anchor:null} // identical inputs, disable only task retention
      s=reduce(s,user(text))
      const v=view(s), result=compare(schemas,full,v,render)
      if(!["subset","unchanged","uncertain"].includes(result.reason))throw Error(result.reason)
      const picked=v.items.filter(x=>x.selected)
      const missing=need.filter(name=>!picked.some(x=>x.name===name))
      if(missing.length)failures.push({step:i+1,missing})
      decisions.push(v.reason??v.strategy)
      s=reduce(reduce(s,reply("lab","any",i+1)),event("step/end",{}))
      if(result.reason!=="subset")return full
      const names=new Set(picked.filter(x=>x.kind==="sdk").map(x=>x.name))
      return render(schemas.filter(x=>names.has(x.name)))
    })
    return {...prefixStats(texts),decisions,failures}
  }
  return {window,static:prefixStats(steps.map(()=>full)),dynamic:trial(false),stable:trial(true)}
}
