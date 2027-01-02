import {metricsByStep} from "./live.js"
import { tags, indexItems, sdkBase, sdkIndex, usesBase, intent, plan } from "./router.js"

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
    route:null,window:null,tools:[],sdk:null,baseSize:0,skills:[],incomplete:false,step:null,turn:null,fault:false}
}

// First nonblank text/reasoning delta, never a network-level first byte.
function firstVisible(stream) {
  if(!Array.isArray(stream)) return null
  for (const r of stream) {
    if (r?.type !== "text-chunks" && r?.type !== "reasoning-chunks") continue
    if(!Array.isArray(r.texts) || number(r.time0)==null) return null
    let t = r.time0
    for (let i=0;i<r.texts.length;i++) {
      if (typeof r.texts[i]!=="string" || (i && number(r.dt?.[i-1])==null)) return null
      if (i) t += r.dt[i-1]
      if (r.texts[i].trim()) return number(t)
    }
  }
  return null
}
export function counters(usage) {
  const {inputTokens:input,outputTokens:output,cacheReadTokens:cache,cacheWriteTokens:cacheWrite,totalTokens:total}=usage??{}
  const invalid={input:null,output:null,cache:null,cacheWrite:null}
  if([input,output,cache,cacheWrite,total].some(n=>n!=null && number(n)==null)) return invalid
  const known=(input??0)+(cache??0)+(cacheWrite??0)
  // The optional provider total can disprove disjoint input accounting.
  // Never infer a missing counter or guess which fields overlap.
  const minimum=known+(output??0)
  if(number(minimum)==null || (total!=null && (total<minimum || (input!=null && output!=null && total!==minimum))))
    return invalid
  return {input:input??null,output:output??null,cache:cache??null,cacheWrite:cacheWrite??null}
}
function observed(s,d,kind) {
  if (d.name === "run_code" && kind === "native") return s
  const catalog = kind === "sdk" ? s.sdk : s.tools
  const key = catalog?.some(x=>x.name===d.name) ? kind+":"+d.name : "unknown"
  let actual = s.actual.includes(key) ? s.actual : [...s.actual,key]
  if (d.name === "skill") {
    let arg = d.arguments
    if (typeof arg === "string" && arg.length < 4096) { try {arg = JSON.parse(arg)} catch {arg = null} }
    const skill = s.skills.some(x=>x.name===arg?.name) ? "skill:"+arg.name : "unknown"
    if (!actual.includes(skill)) actual = [...actual,skill]
  }
  return actual===s.actual ? s : {...s,actual}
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
      const section=source.sections?.find(x=>x.name==="tools:sdk")
      const guide=source.sections?.find(x=>x.name==="context-router:ptc-guide")
      if(!section && !guide && source.sections && !source.reset)return s
      const prior=!source.reset && s.sdk && s.baseSize ? s.sdk.slice(0,s.baseSize).map(x=>x.name) : null
      const base=guide ? guide.state==="active" && sdkBase(content[guide.contentIndex]?.text) : prior
      if(section?.state==="active") {
        const text=content[section.contentIndex]?.text
        const sdk=sdkIndex(text,base)
        return {...s,sdk,baseSize:sdk && usesBase(text) ? base.length : 0}
      }
      // DSH may publish just the changed base while the extra list is unchanged.
      if(!section && prior && base) {
        const extra=s.sdk.slice(prior.length)
        const sdk=indexItems(base.map(name=>({name,chars:name.length+1})),"sdk").concat(extra)
        if(new Set(sdk.map(x=>x.name)).size===sdk.length)return {...s,sdk,baseSize:base.length}
      }
      if(!section && guide && !prior && !source.reset)return s
      return {...s,sdk:null,baseSize:0}
    }
    case "user/message": {
      const source = d.source
      if (source.kind === "skill-catalog") {
        const snap=source.routerStep
        const saved=snap && [snap.removed,snap.mcp,snap.sections].every(x=>number(x)!==null)
          ? {removed:snap.removed,mcp:snap.mcp,sections:snap.sections,domain:null,
            ...(number(snap.estimatedSaved)!=null?{estimatedSaved:snap.estimatedSaved}:
              number(snap.estimatedAdded)>0?{estimatedAdded:snap.estimatedAdded}:{}),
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
        ...counters(d.usage)}
    }
    case "tool/call": {
      const seen=observed(s,d,"native")
      if(typeof d.callId!=="string" || number(time)==null) return seen
      return {...seen,pending:[...s.pending,{id:d.callId,time}]}
    }
    case "tool/ptc-dispatch": return observed(s,d,"sdk")
    case "tool/result": {
      const call = s.pending.find(x=>x.id === (d.message?.source?.callId??d.message?.toolCallId))
      if (!call) return s
      const toolMs=number(time)==null || time<call.time ? s.toolMs : number((s.toolMs??0)+(time-call.time))
      return {...s,toolMs,pending:s.pending.filter(x=>x!==call)}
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
function invalidStep(s) {
  // Discard ambiguous request data but retain the last settled boundary.
  // Replay can then neither reopen a billed step nor erase the turn subtotal.
  const next={...init(),fault:true,totals:s.totals}
  return s.turnStats ? {...next,turn:s.turn,step:s.turnStats.lastStep,turnStats:s.turnStats} : next
}
export function reduce(s,event) {
  try { return fold(s,event) } catch { return invalidStep(s) }
}

// Desktop telemetry reads the pinned request, never the legacy candidate score.
export function reduceRuntime(s,event) {
  const d=event.data
  if(event.type==="step/start") {
    if(number(d?.turn)==null || number(d?.step)==null) return invalidStep(s)
    if(s.turn!=null && (d.turn<s.turn || (d.turn===s.turn && s.step!=null && d.step<=s.step))) return s
    const next=reduce(s,event)
    if(next.turn===s.turn && s.turnStats) return next
    return {...next,turnStats:{lastStep:null,steps:0,skipped:0,input:0,read:0,output:0,retries:0}}
  }
  // Live telemetry does not consume the offline candidate model. User
  // messages need no second pass over all tools or an extra wire update.
  if(event.type==="user/message" && d?.source?.kind==="user") return s
  const settled=s.step!=null && s.turnStats?.lastStep===s.step
  // Headers and catalogs may arrive ahead of step/start. Ignore only
  // declarations explicitly tagged for an older or already closed step.
  if(s.turn!=null && ((number(d?.turn)!=null && d.turn<s.turn) ||
      ((d?.turn==null || d.turn===s.turn) && number(d?.step)!=null &&
       (d.step<s.step || (settled && d.step===s.step))))) return s
  if((event.type==="assistant/attempt" || event.type==="tool/call" || event.type==="tool/ptc-dispatch" || event.type==="tool/result") &&
     (s.step==null || settled || (d?.turn!=null && d.turn!==s.turn) || (d?.step!=null && d.step!==s.step))) return s
  if(event.type==="assistant/message" && (d?.message?.source?.kind!=="model" || s.step==null || settled)) return s
  if(event.type!=="step/end") return reduce(s,event)
  const t=s.totals, prev=s.turnStats
  if(!prev || s.step==null || (prev.lastStep!=null && s.step<=prev.lastStep) ||
      (d?.turn!=null && d.turn!==s.turn) || (d?.step!=null && d.step!==s.step)) return s
  const turnStats={...prev,lastStep:s.step,retries:prev.retries+s.retries}
  const input=s.input+(s.cache??0)+(s.cacheWrite??0)
  if(!s.confirmed || s.conflict || s.interrupted || s.fault || s.input==null ||
     number((t.inputTokens??0)+input)==null || number((prev.output??0)+(s.output??0))==null)
    return {...s,pending:[],turnStats:{...turnStats,skipped:prev.skipped+1},totals:{...t,skipped:t.skipped+1}}
  // DSH reports cache reads and writes separately from ordinary input.
  // A missing counter is not evidence for a zero hit rate.
  turnStats.steps++
  turnStats.input+=input
  turnStats.read=s.cache==null || prev.read==null ? null : prev.read+s.cache
  turnStats.output=s.output==null || prev.output==null ? null : prev.output+s.output
  return {...s,pending:[],turnStats,totals:{...t,evaluated:t.evaluated+1,
    inputTokens:(t.inputTokens??0)+input,
    readTokens:s.cache==null || t.readTokens===null ? null : (t.readTokens??0)+s.cache}}
}

const validBasis=b=>(b?.mode==="native" || b?.mode==="ptc") && number(b.tools)!=null && number(b.skills)!=null
// Only compare similarly sized declarations. Zero must match zero, so a
// repeated step never borrows the cost of publishing a new skill catalog.
const nearby=(a,b)=>Math.min(a,b)>=0.7*Math.max(a,b)
// For a full five-pair window, a single distant tail can make a stable
// calibration oscillate. Require both a Tukey outlier and four agreeing
// ratios. Never trim a split population or an explicit user calibration.
function recentRates(pairs) {
  const x=pairs.slice(-5).sort((a,b)=>a-b)
  if(x.length!==5) return x
  const [lo,q1,,q3,hi]=x, fence=1.5*(q3-q1)
  if(hi>q1*1.2 && hi>q3+fence && q3<=lo*1.2) return x.slice(0,4)
  if(q3>lo*1.2 && lo<q1-fence && hi<=q1*1.2) return x.slice(1)
  return x
}
function estimateView(s,mode,observations,auto) {
  const r=s.routing
  if(!r) return {routing:null}
  if(!s.route || s.conflict || s.interrupted || s.fault || (r.basis && r.basis.mode!==mode))
    return {routing:{...r,estimatedSaved:null,estimatedAdded:null}}
  if(!r.estimatedSaved) return {routing:r}
  const fallback={routing:r,calibration:{samples:0,confidence:"low",...(auto?{source:"learning"}:{})}}
  const b=r.basis
  if(!validBasis(b) || b.tools+b.skills>r.estimatedSaved) return fallback
  const matching=rows=>rows.filter(([removed,mcp,tools,skills])=>
    nearby(r.removed,removed) && nearby(r.mcp,mcp) && nearby(b.tools,tools) && nearby(b.skills,skills)
  ).map(([,,tools,skills,saved])=>saved/(tools+skills))
  const manual=observations.flatMap(x=>same(x,s.route) ? matching(x[mode]??[]) : [])
  // Explicit matches take priority over samples learned on this installation.
  const recent=manual.length ? [] : recentRates(matching(auto?.samples(s.route,mode)??[]))
  const rates=manual.length ? manual.sort((a,b)=>a-b) : recent
  if(!rates.length) return fallback
  // Leave optional instruction text at the host estimate. Never scale history,
  // cache, usage counters or a previously calibrated view.
  const base=b.tools+b.skills, extra=r.estimatedSaved-base
  const project=rate=>Math.round(base*rate+extra)
  const n=rates.length, median=(rates[(n-1)>>1]+rates[n>>1])/2
  if(number(project(rates[n-1]))==null) return fallback
  const spread=rates[n-1]>rates[0]*1.2
  const calibration={samples:n,confidence:n>=2 && !spread && extra<=base/10?"medium":"low"}
  if(rates===recent) calibration.source="auto"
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
  const attributed=s.confirmed && !s.conflict && !s.interrupted && !s.fault
  return {...estimateView(s,mode,observations,auto),turnStats:s.turnStats,skillTotal:s.skillTotal,provider:s.route?.provider??null,model:s.route?.model??null,
    window:s.conflict||s.fault?null:s.window,mode,tools:ptc&&!s.sdk?null:tools.length,skills:skills.length,items,
    untracked:used.has("unknown"),lastMiss:null,totals:s.totals,confirmed:s.confirmed&&!s.conflict,
    routeState:s.interrupted?"interrupted":s.conflict?"conflict":s.confirmed?"confirmed":s.carried?"carried":"pending",
    input:attributed?s.input:null,output:attributed?s.output:null,
    cache:attributed?s.cache:null,cacheWrite:attributed?s.cacheWrite:null,
    inputTotal:!attributed || s.input==null?null:s.input+(s.cache??0)+(s.cacheWrite??0),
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
