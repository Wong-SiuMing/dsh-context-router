// Observe completed live cold starts only. Never send a probe or change a route.
import {createHash} from "node:crypto"
import {mkdir,readFile,writeFile,rename,unlink} from "node:fs/promises"
import {join,isAbsolute} from "node:path"
import {sdkIndex} from "./router.js"

const hour=3600000
const count=x=>Number.isSafeInteger(x)&&x>=0
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex")
const key=(route,mode)=>digest([route.provider,route.model,mode])
const close=(a,b)=>Math.abs(a-b)<=Math.max(4,Math.max(a,b)*0.02)

// Never fit a ratio of total input to omitted declarations. The provider
// includes history, and some providers account for cache separately.
function measure(session,end,r,meter,hidden,catalogRows) {
  if(!meter || !count(end.seq) || end.seq>128 || end.data?.step!==1 || end.data.turn!==1 ||
     session.inheritedEventCount>0 || !count(r?.estimatedSaved)) return
  let header,context,response,users=0,skills=[],skillCost=0,other=0,sdk,started=false
  for(let i=0;i<end.seq;i++) {
    const e=session.eventAt(i)
    if(!e) return
    const d=e.data
    switch(e.type) {
      case "step/start":
        if(started || d.turn!==1 || d.step!==1) return
        started=true
        break
      case "request/header":
        if(header) return
        header=d.header
        break
      case "request/context":
        if(context) return
        context=d
        break
      case "assistant/attempt": case "tool/call": case "tool/ptc-dispatch":
      case "tool/result": case "developer/message": return
      case "session/end-seed":
        if(d.inherited) return
        break
      case "assistant/message":
        if(response || !started || d.turn!==1 || d.step!==1 || d.interrupted ||
           d.message?.source?.kind!=="model" || d.message.content.some(x=>x.type==="tool-call")) return
        response=d
        break
      case "system/message": case "user/message": {
        const msg=e.type==="system/message"?d.message:d
        if(!started || !msg.content.every(x=>x.type==="text")) return
        const source=msg.source
        if(source.kind==="skill-catalog") {
          if(skillCost || source.incomplete || !Array.isArray(source.entries)) return
          skills=source.entries
          skillCost=meter.message(msg)
          break
        }
        if(source.kind==="user") {
          if(++users>1 || msg.content.length!==1 || msg.content[0].text.length>256) return
        } else if(source.kind==="system-prompt") {
          const part=source.sections?.find(x=>x.name==="tools:sdk"&&x.state==="active")
          if(part) sdk=msg.content[part.contentIndex]?.text
        } else if(source.kind!=="runtime-context") return
        other+=meter.message(msg)
        break
      }
    }
  }
  const route=header?.config,source=response?.message.source,usage=response?.usage
  if(![route?.provider,route?.model].every(x=>typeof x==="string" && x.length) ||
     !header.tools?.length || users!==1 || !usage ||
     ![source,context].filter(Boolean).every(x=>x.provider===route.provider&&x.model===route.model)) return
  const amounts=[usage.inputTokens,usage.cacheReadTokens??0,usage.cacheWriteTokens??0]
  if(!amounts.every(count)) return
  const input=amounts.reduce((a,b)=>a+b,0)
  if(!input) return
  const ptc=header.tools.some(x=>x.name==="run_code"),mode=ptc?"ptc":"native"
  if(ptc && (header.tools.length!==1 || !sdk) || !ptc && sdk) return
  if(r.basis && r.basis.mode!==mode) return
  const visible=ptc?sdkIndex(sdk):header.tools
  if(!visible?.length) return
  const names=[...new Set([...visible.map(t=>t.name),...hidden])].sort()
  const entries=(catalogRows??skills).map(s=>s.name).sort()
  if(names.length!==visible.length+r.removed || entries.length!==(r.catalogSize??skills.length)) return
  const tools=r.basis?.tools??0, catalog=r.basis?.skills??0, omitted=tools+catalog
  const extra=r.estimatedSaved-omitted
  if(!count(extra) || extra>Math.max(16,omitted/10) || (r.estimatedSaved>0 && omitted<128)) return
  if(!omitted && (r.removed || r.sections)) return
  const cost=ptc?meter.system(sdk):meter.declared(header.tools)
  return {key:key(route,mode),input,other:other-(ptc?cost:0)+extra,extra,
    window:context?.contextWindow??0,registry:digest([names,entries]),toolCost:cost+tools,
    skillCost:skillCost+catalog,
    removed:r.removed,mcp:r.mcp,tools,catalog,omitted}
}

function comparable(a,b) {
  return a.key===b.key && (a.omitted===0)!==(b.omitted===0) && a.window===b.window &&
    a.registry===b.registry &&
    close(a.toolCost,b.toolCost) && close(a.skillCost,b.skillCost) &&
    Math.abs(a.other-b.other)<=Math.max(8,Math.min(256,(a.omitted+b.omitted)*0.04))
}

const valid=x=>x && typeof x.key==="string" && /^[0-9a-f]{64}$/.test(x.key) && count(x.time) &&
  Array.isArray(x.row) && x.row.length===5 && x.row.every(count) &&
  x.row[1]<=x.row[0] && x.row[2]+x.row[3]>=128 && x.row[4]<=6*(x.row[2]+x.row[3])

export async function localCalibration(dir,meter) {
  const file=dir && isAbsolute(dir)?join(dir,"data","dsh-context-router","calibration-v1.json"):null
  const seen=new WeakSet()
  let pending=[],pairs=[],writing=Promise.resolve()
  const current=x=>x.time<=Date.now() && Date.now()-x.time<30*24*hour
  if(file) try {
    const saved=JSON.parse(await readFile(file,"utf8"))
    if(Array.isArray(saved)) pairs=saved.filter(valid).filter(current).slice(-128)
      .map(({key,time,row})=>({key,time,row}))
  } catch { /* A missing or unreadable cache starts empty. */ }
  async function save(){
    const tmp=file+"."+process.pid+".tmp"
    try {
      await mkdir(join(dir,"data","dsh-context-router"),{recursive:true})
      await writeFile(tmp,JSON.stringify(pairs),{mode:0o600})
      await rename(tmp,file)
    } catch { await unlink(tmp).catch(()=>{}) } // Memory-only on read-only hosts.
  }
  return {
    observe(session,end,stats,hidden=[],catalogRows) {
      if(end.data?.step!==1 || end.data?.turn!==1 || seen.has(session)) return
      seen.add(session)
      const a=measure(session,end,stats,meter,hidden,catalogRows)
      if(!a) return
      const time=Date.now()
      pending=pending.filter(x=>time-x.time<hour)
      const i=pending.findLastIndex(x=>comparable(a,x))
      if(i<0) {pending.push({...a,time});pending=pending.slice(-64);return}
      const b=pending.splice(i,1)[0]
      const [full,cut]=a.omitted?[b,a]:[a,b]
      const saved=full.input-cut.input-cut.extra
      // Reject contradictory measurements rather than turning them into a gain.
      if(saved<0 || saved>6*cut.omitted) return
      const row=[cut.removed,cut.mcp,cut.tools,cut.catalog,saved]
      pairs.push({key:a.key,time,row})
      pairs=pairs.filter(current).slice(-128)
      if(file) writing=writing.then(save)
    },
    samples(route,mode) {
      const id=key(route,mode)
      return pairs.filter(x=>x.key===id && current(x)).slice(-24).map(x=>x.row)
    },
    flush:()=>writing
  }
}
