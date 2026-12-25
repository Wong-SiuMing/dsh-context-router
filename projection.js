import {metricsByStep} from "./live.js"
import { tags, indexItems, sdkIndex, intent, plan } from "./router.js"

const number = x => Number.isSafeInteger(x) && x >= 0 ? x : null
function identity(source) {
  const {provider,model} = source ?? {}
  const valid = x => typeof x === "string" && x.length > 0 && x.length <= 256 && !/[\x00-\x1f]/.test(x) &&
    !/^(?:[a-z]:[\\/]|\\+|\/|~[\\/])/i.test(x) && !/^[a-z][a-z0-9+.-]*:\x2f\x2f/i.test(x) && !/^(?:file|data|blob|javascript|mailto):/i.test(x)
  return [provider,model].every(valid) ? {provider,model} : null
}
const same = (a,b) => !!a && !!b && a.provider === b.provider && a.model === b.model
const reset = {start:null,firstMs:null,modelMs:null,input:null,output:null,cache:null,cacheWrite:null,
  actual:[],learned:[],pending:[],toolMs:null,retries:0,confirmed:false,conflict:false,interrupted:false,carried:false,repair:false}
export function init(header={}) {
  return {...reset,routing:null,skillTotal:null,repairUsed:false,project:tags(header.cwd ?? ""),intent:{groups:[],exact:[],focus:[],plain:false,file:false,deepResearch:false,linked:false,offline:false},recent:[],anchor:null,staged:null,
    lastMiss:null,totals:{hits:0,used:0,evaluated:0,skipped:0,changes:0},
    route:null,window:null,tools:[],sdk:null,skills:[],incomplete:false,step:null,turn:null,fault:false}
}

// First nonblank text/reasoning delta, never a network-level first byte.
function firstVisible(stream) {
  for (const r of stream ?? []) {
    if (r.type !== "text-chunks" && r.type !== "reasoning-chunks") continue
    let t = r.time0
    for (let i=0;i<r.texts.length;i++) {
      if (i) t += r.dt[i-1]
      if (r.texts[i].trim()) return number(t)
    }
  }
  return null
}
function observed(s,d,kind) {
  if (d.name === "run_code" && kind === "native") return s
  const catalog = kind === "sdk" ? s.sdk : s.tools
  const key = catalog?.some(x=>x.name===d.name) ? kind+":"+d.name : "unknown"
  const actual = [...s.actual,key]
  if (d.name === "skill") {
    let arg = d.arguments
    if (typeof arg === "string" && arg.length < 4096) { try {arg = JSON.parse(arg)} catch {arg = null} }
    actual.push(s.skills.some(x=>x.name===arg?.name) ? "skill:"+arg.name : "unknown")
  }
  return {...s, actual:[...new Set(actual)]}
}
function fold(s,event) {
  const {type,data:d,time}=event
  switch (type) {
    case "step/start": {
      // Rank only from previous steps. Current calls must never improve their own prediction.
      const routing=metricsByStep.get(event) ?? null
      return {...s,...reset,routing,skillTotal:number(routing?.catalogSize)??s.skillTotal,repair:s.repair && !s.repairUsed,repairUsed:s.repairUsed,anchor:s.staged,staged:null,carried:!!s.route,turn:d.turn,step:d.step,start:number(time),
        recent:[s.learned,...s.recent].slice(0,8)}
    }
    case "system/message": {
      const {source,content} = d.message
      if (source.kind !== "system-prompt") return s
      const section = source.sections?.find(x=>x.name === "tools:sdk")
      if (!section && source.sections && !source.reset) return s
      const sdk = section?.state === "active" ? sdkIndex(content[section.contentIndex]?.text) : null
      return {...s,sdk}
    }
    case "user/message": {
      const source = d.source
      if (source.kind === "skill-catalog") {
        const snap=source.routerStep
        const saved=snap && [snap.removed,snap.mcp,snap.sections].every(x=>number(x)!==null)
          ? {removed:snap.removed,mcp:snap.mcp,sections:snap.sections,domain:null,
            ...(number(snap.estimatedSaved)!=null?{estimatedSaved:snap.estimatedSaved}:{}),
            ...(validBasis(snap.basis)?{basis:{mode:snap.basis.mode,tools:snap.basis.tools,skills:snap.basis.skills}}:{})} : null
        return {...s,routing:s.routing??saved,skillTotal:number(source.routerTotal) ?? source.entries.length,skills:indexItems(source.entries,"skill"),incomplete:!!source.incomplete}
      }
      if (source.kind !== "user") return s
      const text = d.content.filter(x=>x.type === "text").map(x=>x.text).join(" ").slice(0,8192)
      const next=intent(text,s)
      // User events can precede or follow step/start. Reset both on a new task.
      const sameDomain=!next.groups.length || next.groups.some(g=>s.intent.groups.includes(g)); return next.linked && !next.offline
        ? {...s,intent:next,repair:!s.repairUsed && !!(s.anchor?.full || s.staged?.full) && sameDomain}
        : {...s,intent:next,anchor:null,staged:null,repair:false,repairUsed:false}
    }
    case "request/header": {
      const route = identity(d.header.config)
      const changed = s.route && route && !same(route,s.route)
      const wasPTC=s.tools.some(x=>x.name==="run_code")
      const keep=same(route,s.route) && wasPTC===(d.header.tools??[]).some(x=>x.name==="run_code")
      return {...s,route,anchor:keep?s.anchor:null,staged:keep?s.staged:null,repair:keep?s.repair:false,repairUsed:keep?s.repairUsed:false,fault:false,window:same(route,s.route) ? s.window : null,
        totals:changed ? {...s.totals,changes:s.totals.changes+1} : s.totals,
        tools:indexItems(d.header.tools ?? [],"native"),confirmed:false,conflict:false,carried:false}
    }
    case "request/context": {
      const route = identity(d)
      if (!same(route,s.route)) return {...s,window:null,conflict:true,anchor:null,staged:null,repair:false,repairUsed:false}
      const window=number(d.contextWindow) || null, sameWindow=window===s.window
      return {...s,window,conflict:false,anchor:sameWindow?s.anchor:null,staged:sameWindow?s.staged:null,
        repair:sameWindow?s.repair:false,repairUsed:sameWindow?s.repairUsed:false,fault:false}
    }
    case "assistant/attempt": return {...s,retries:s.retries+1}
    case "assistant/message": {
      if (d.step !== s.step || d.turn !== s.turn) return s
      const source = identity(d.message.source), confirmed = same(source,s.route)
      const first = firstVisible(d.stream)
      return {...s,confirmed:confirmed && !d.interrupted,interrupted:!!d.interrupted,conflict:s.conflict || !confirmed || !!d.interrupted,
        firstMs:first == null || s.start == null ? null : number(first-s.start),
        modelMs:s.start == null ? null : number(time-s.start),
        input:number(d.usage?.inputTokens),output:number(d.usage?.outputTokens),cache:number(d.usage?.cacheReadTokens),cacheWrite:number(d.usage?.cacheWriteTokens)}
    }
    case "tool/call": return {...observed(s,d,"native"),pending:[...s.pending,{id:d.callId,time}]}
    case "tool/ptc-dispatch": return observed(s,d,"sdk")
    case "tool/result": {
      const call = s.pending.find(x=>x.id === d.message.source.callId)
      if (!call) return s
      return {...s,toolMs:(s.toolMs ?? 0)+Math.max(0,time-call.time),pending:s.pending.filter(x=>x!==call)}
    }
    case "step/end": {
      const t=s.totals, {score,suggested,p,excluded}=evaluate(s)
      const totals = score && s.confirmed
        ? {...t,hits:t.hits+score.hits,used:t.used+score.used,evaluated:t.evaluated+1}
        : {...t,skipped:t.skipped+1}
      const lastMiss = score && s.confirmed && score.hits < score.used
        ? {turn:s.turn,step:s.step,keys:s.actual.filter(k=>!suggested.has(k))} : s.lastMiss
      const learned = score && s.confirmed ? s.actual.slice(0,24) : []
      // A confirmed miss can force full selection NEXT step, never revise this score.
      const full=p.uncertain || !!(score && score.hits < score.used) || s.actual.some(k=>!suggested.has(k)) || !p.selected.length || p.selected.length>256
      const preserveFull=s.anchor?.full && p.recovery && (!s.confirmed || excluded || !score)
      const stageable=s.confirmed && !excluded && s.window && p.items.length
      const staged=preserveFull ? {full:true,keys:[]} : stageable
        ? {full,keys:full ? [] : p.selected} : null
      return {...s,pending:[],totals,lastMiss,learned,staged,repair:p.recovery,repairUsed:s.repairUsed || p.recovery}
    }
    default: return s
  }
}
export function reduce(s,event) {
  try { return fold(s,event) } catch { return {...init(),fault:true,totals:s.totals} }
}

// Desktop telemetry reads the pinned request, never the legacy candidate score.
export function reduceRuntime(s,event) {
  if(event.type!=="step/end") return reduce(s,event)
  const t=s.totals
  if(!s.confirmed || s.conflict || s.interrupted || s.fault || s.input==null)
    return {...s,pending:[],totals:{...t,skipped:t.skipped+1}}
  return {...s,pending:[],totals:{...t,evaluated:t.evaluated+1,
    inputTokens:(t.inputTokens??0)+s.input+(s.cache??0)+(s.cacheWrite??0),
    readTokens:s.cache==null ? t.readTokens??null : (t.readTokens??0)+s.cache}}
}

const validBasis=b=>(b?.mode==="native" || b?.mode==="ptc") && number(b.tools)!=null && number(b.skills)!=null
// Only compare similarly sized declarations. Zero must match zero, so a
// repeated step never borrows the cost of publishing a new skill catalog.
const nearby=(a,b)=>Math.min(a,b)>=0.7*Math.max(a,b)
function estimateView(s,mode,observations,auto) {
  const r=s.routing
  if(!r) return {routing:null}
  if(!s.route || s.conflict || s.interrupted || s.fault || (r.basis && r.basis.mode!==mode))
    return {routing:{...r,estimatedSaved:null}}
  if(!r.estimatedSaved) return {routing:r}
  const fallback={routing:r,calibration:{samples:0,confidence:"low",...(auto?{source:"learning"}:{})}}
  const b=r.basis
  if(!validBasis(b) || b.tools+b.skills>r.estimatedSaved) return fallback
  const sample=observations.find(x=>x.provider===s.route.provider && x.model===s.route.model)
  const matching=rows=>rows.filter(([removed,mcp,tools,skills])=>
    nearby(r.removed,removed) && nearby(r.mcp,mcp) && nearby(b.tools,tools) && nearby(b.skills,skills)
  ).map(([,,tools,skills,saved])=>saved/(tools+skills)).sort((a,b)=>a-b)
  const manual=matching(sample?.[mode]??[])
  const rates=manual.length?manual:matching(auto?.samples(s.route,mode)??[])
  if(!rates.length) return fallback
  // Leave optional instruction text at the host estimate. Never scale history,
  // cache, usage counters or a previously calibrated view.
  const base=b.tools+b.skills, extra=r.estimatedSaved-base
  const project=rate=>Math.round(base*rate+extra)
  const n=rates.length, median=(rates[(n-1)>>1]+rates[n>>1])/2
  const spread=rates[n-1]>rates[0]*1.2
  const calibration={samples:n,confidence:n>=2 && !spread && extra<=base/10?"medium":"low"}
  if(!manual.length) calibration.source="auto"
  if(spread) {calibration.lower=project(rates[0]);calibration.upper=project(rates[n-1])}
  return {routing:{...r,estimatedSaved:project(median)},calibration}
}

export function runtimeView(s,observations=[],auto=null) {
  const ptc=s.tools.some(t=>t.name==="run_code")
  const mode=!s.route?"unknown":ptc?"ptc":s.tools.length?"native":"none"
  const tools=[...s.tools.filter(t=>t.name!=="run_code"),...(ptc?s.sdk??[]:[])]
  const skills=tools.some(t=>t.name==="skill")?s.skills:[]
  const used=new Set(s.actual)
  const items=[...tools,...skills].map(x=>({...x,used:used.has(x.kind+":"+x.name)}))
  return {...estimateView(s,mode,observations,auto),skillTotal:s.skillTotal,provider:s.route?.provider??null,model:s.route?.model??null,
    window:s.conflict||s.fault?null:s.window,mode,tools:ptc&&!s.sdk?null:tools.length,skills:skills.length,items,
    untracked:used.has("unknown"),lastMiss:null,totals:s.totals,confirmed:s.confirmed&&!s.conflict,
    routeState:s.interrupted?"interrupted":s.conflict?"conflict":s.confirmed?"confirmed":s.carried?"carried":"pending",
    input:s.input,output:s.output,cache:s.cache,cacheWrite:s.cacheWrite,
    inputTotal:s.input==null?null:s.input+(s.cache??0)+(s.cacheWrite??0),
    firstMs:s.firstMs,modelMs:s.modelMs,toolMs:s.toolMs,retries:s.retries}
}
function evaluate(s) {
  const p = plan(s), excluded = s.conflict || s.fault || p.opaque || s.incomplete || !s.route
  const unknown = s.actual.includes("unknown")
  const selected = excluded ? p.items.map(x=>x.kind+":"+x.name) : p.selected
  const suggested = new Set(selected), used = new Set(s.actual)
  const score = excluded || unknown || p.uncertain || !used.size ? null
    : {hits:s.actual.filter(x=>suggested.has(x)).length,used:used.size}
  return {p,excluded,suggested,used,score}
}
export function view(s) {
  const {p,excluded,suggested,used,score}=evaluate(s)
  return {routing:s.routing,skillTotal:s.skillTotal,provider:s.route?.provider ?? null, model:s.route?.model ?? null, window:excluded && (s.conflict || s.fault) ? null : s.window,
    required:excluded ? null : p.required,recentMatches:excluded || p.uncertain ? 0 : p.recentMatches,hard:excluded ? [] : p.hard,optional:excluded ? [] : p.optional,recovery:excluded ? false : p.recovery,
    scenario:p.scenario,targetMin:p.targetMin,targetMax:p.targetMax,
    strategy:excluded ? "full" : p.strategy,policy:excluded ? "fixed" : p.policy,mode:p.mode,budget:excluded ? null : p.budget,reason:excluded ? "incomplete" : p.reason,status:excluded ? "unverified" : p.uncertain ? "fallback" : "shadow",
    routeState:s.interrupted ? "interrupted" : s.conflict ? "conflict" : s.confirmed ? "confirmed" : s.carried ? "carried" : "pending",
    lastMiss:s.lastMiss,confirmed:s.confirmed && !s.conflict, input:s.input, output:s.output, cache:s.cache,cacheWrite:s.cacheWrite,
    inputTotal:s.input == null ? null : s.input+(s.cache ?? 0)+(s.cacheWrite ?? 0),
    firstMs:s.firstMs,modelMs:s.modelMs,toolMs:s.toolMs,retries:s.retries,
    tools:p.opaque ? null : p.toolCount, skills:p.skillCount, chars:p.opaque ? null : p.chars,
    suggested:p.opaque ? null : excluded ? p.chars : p.suggestedChars,
    totals:s.totals,coverage:score ? `${score.hits}/${score.used}` : null,
    items:p.items.map(x=>{const k=x.kind+":"+x.name;return {...x,selected:suggested.has(k),used:used.has(k)}})}
}
