// Conservative native request gate. It never stores message text; text is
// inspected synchronously and discarded after deciding whether to arm a mask.
import {selectToolEntries} from "./catalog-filter.js"
const invocation = /^(?:使用|调用|请使用|use|call)\s+([A-Za-z0-9_.-]+)(?:\s+(?:工具|tool))?[。.!！]?\s*$/i

export function requestedTool(message, names) {
  const name = requestedToolName(message)
  return name && names.has(name) ? name : null
}

function requestedToolName(message) {
  if (!message || message.role !== "user" || message.source?.kind !== "user") return null
  const blocks = Array.isArray(message.content) ? message.content : []
  if (blocks.length !== 1 || blocks[0]?.type !== "text" || typeof blocks[0].text !== "string") return null
  const match = invocation.exec(blocks[0].text)
  return match?.[1] ?? null
}

function clear(record) {
  if (!record) return
  if (record.dispose) {
    const dispose = record.dispose
    record.dispose = null
    try { dispose() } catch { /* fail-open cleanup */ }
  }
  record.armed = false
}

function full(record) {
  clear(record)
  record.latch = true
}

function toolsOf(agent) {
  const tools = agent?.ctx?.tools
  if (!tools || typeof tools.getAll !== "function") throw new Error("agent tool registry unavailable")
  return tools.getAll(agent)
}

function claim(record, message, turn) {
  if (!record || record.turn !== turn || !record.armed || record.latch) return
  record.claims++
  if (record.claims !== 1) return full(record)
  try {
    const before = toolsOf(record.agent)
    const names = before.map(tool => tool?.name)
    const ptc = names.length === 1 && names[0] === "run_code"
    // DSH rc.4 exposes no scoped PTC binding snapshot to a normally mounted
    // plugin. Never use an unscoped name list to claim an inner binding exists.
    if (ptc || names.includes("run_code") || before.length < 2) return full(record)
    const explicit = requestedTool(message, new Set(names))
    const selected = explicit ? before.filter(tool => tool.name === explicit) : selectToolEntries([message], before)
    if (!selected || selected.length === 0) return full(record)
    const keep = new Set(selected.map(tool => tool.name))
    const deny = before.filter(tool => !keep.has(tool.name)).map(tool => tool.name)
    if (deny.length === 0 || new Set(names).size !== names.length || deny.some(name => typeof name !== "string")) return full(record)
    const dispose = record.agent.ctx.tools.restrict({deny})
    record.dispose = dispose
    const after = record.agent.ctx.tools.getAll(record.agent)
    if (after.length !== selected.length || after.some((tool, index) => tool !== selected[index] || tool.name !== selected[index].name || tool !== record.agent.ctx.tools.get(tool.name, record.agent))) {
      return full(record)
    }
    // ToolStep.capture and prompt assembly are synchronous after this event.
    // Release the mask at the microtask boundary so only this captured step
    // sees it; retries use the captured definitions and remain unchanged.
    const generation = record.turn
    queueMicrotask(() => {
      if (record.turn === generation && record.dispose) clear(record)
    })
  } catch {
    full(record)
  }
}

export function installLiveGate(ctx) {
  const bySession = new Map()
  const byAgent = new Map()
  const stop = []
  const cleanup = agent => {
    const record = byAgent.get(agent)
    if (!record) return
    clear(record)
    byAgent.delete(agent)
    if (record.session) bySession.delete(record.session)
  }
  stop.push(ctx.on("agent/created", ({agent}) => {
    const record = {agent,session:agent.session,turn:null,claims:0,armed:false,latch:false,dispose:null}
    byAgent.set(agent, record)
    if (agent.session) bySession.set(agent.session, record)
  }))
  stop.push(ctx.on("agent/inbox/claimed", ({agent,message,turn}) => claim(byAgent.get(agent), message, turn)))
  // idle only means the driver is quiescent; followup() may reuse this Agent.
  // Clear any temporary mask, but retain the record until error/disposal.
  stop.push(ctx.on("agent/status", ({agent,status}) => { if (status === "idle") clear(byAgent.get(agent)) }))
  stop.push(ctx.on("agent/error", ({agent}) => cleanup(agent)))
  stop.push(ctx.on("agent/disposed", ({agent}) => cleanup(agent)))
  stop.push(ctx.on("session/event", (session,event) => {
    const record = bySession.get(session)
    if (!record) return
    const type = event?.type
    if (type === "turn/start") {
      clear(record)
      record.turn = event.data?.turn ?? null
      record.claims = 0
      record.armed = Number.isInteger(record.turn)
      record.latch = false
    } else if (type === "step/end" || type === "turn/end") {
      clear(record)
      if (type === "turn/end") { record.turn = null; record.latch = false }
    }
  }))
  return () => {
    for (const record of byAgent.values()) clear(record)
    byAgent.clear(); bySession.clear()
    for (const dispose of stop) dispose()
  }
}

// Keep tested host transports, built-in tools and context management available.
// All other names are candidates, including packages installed after startup.
import {domainFor,requestRoute,filterCatalogDecision,hasCue,indexMatches,requestText,primaryDomain} from "./catalog-filter.js"
export const metricsByStep = new WeakMap()
const fixed=new Set((
  "run_code context_router_expand skill ask_user_question apply_patch read read_image write edit glob grep bash pwsh terminal " +
  "create_goal get_goal update_goal create_skill cua cua_run_code cordis_inspect job_kill job_list job_output list_agents list_subagent_models " +
  "document_render document_convert document_recalculate list_host ralph str_replace_editor interrupt_agent " +
  "team_task_create team_task_list team_task_get team_task_update session_send_message session_search session_event_search session_trace session_event_trace session_event_read " +
  "terminal_open terminal_send terminal_read terminal_signal terminal_close terminal_list " +
  "load_workspace_dependencies plugin_manager plugin_market present schedule_create schedule_edit schedule_list schedule_view send_message " +
  "subagent subagent_fork todo_write wait_agent web_fetch web_search workflow compress decompress search_context acp_cache acp_read_original_image acp_status"
).split(" "))
const resources=new Set(["list_mcp_resources","list_mcp_resource_templates","read_mcp_resource"])
const serverOf=name=>/^mcp__(.+?)__/.exec(name)?.[1]
const singleBinding=/^(?:(?:请)?(?:用|调用|使用)\s*|(?:use|call)\s+)?(mcp__[\w.-]+?__[\w.-]+?)(?:\s*工具|\s+tool)?[。.!！]?\s*$/i
const lifecycle=/(?:^|[-_.])(?:init|initialize|setup|start|stop|open|close|connect|disconnect|login|logout|session|teardown|shutdown|authenticate)(?:$|[-_.])/i
const systemName=/(?:^|[-_:])(?:security|safety|guard|policy|approval|permissions?|sandbox|rules?|instructions|identity|auth|privacy|system|optimizer)(?:$|[-_:])/i

export function toolPlan(entries,domain,text="",prior=[],extraNames=new Set()) {
  const domains=new Set(domain?.split("+"))
  const extra=entries.filter(e=>!fixed.has(e.name) && !resources.has(e.name) && !systemName.test(e.name))
  const binding=!domain && singleBinding.exec(text)?.[1]?.toLowerCase()
  const requested=binding || (!domain && invocation.exec(text)?.[1]?.toLowerCase())
  const candidates=requested ? extra.filter(t=>t.name.toLowerCase()===requested) : []
  const exact=candidates.length===1 && candidates[0]
  const matched=exact ? new Set([exact.name]) : indexMatches(extra,domain,text).matched
  const carried=new Set(prior)
  if(carried.size) for(const t of extra) if(carried.has(t.name) && !serverOf(t.name)) matched.add(t.name)
  const explicitServers=new Set([...text.matchAll(/mcp__([\w.-]+?)__[\w.-]+/g)].map(x=>x[1]))
  const servers=new Set(), groups=new Set(), owners=new Map()
  for(const t of extra) {
    const server=serverOf(t.name)
    if (!server) continue
    if (explicitServers.size && !explicitServers.has(server.toLowerCase()) && !carried.has(t.name)) {matched.delete(t.name);continue}
    if(!owners.has(server)) owners.set(server,{
      owner:primaryDomain(server),
      named:!!text && !exact && domain!=="chat" && hasCue(text,server.toLowerCase())
    })
    const {owner,named}=owners.get(server)
    if (!named && domain && owner && !domains.has(owner) && !domains.has("dsh-plugin") && !carried.has(t.name)) matched.delete(t.name)
    if (named || matched.has(t.name)) {
      servers.add(server)
      if(!binding || !exact) groups.add(server)
    }
    if(carried.has(t.name)) {matched.add(t.name);servers.add(server)}
  }
  // A bare, unique binding needs no sibling operations. Keep lifecycle helpers
  // and carry the same subset on later steps. Broad tasks still use groups.
  for(const t of extra) {
    const server=serverOf(t.name)
    if(server && (groups.has(server) || (servers.has(server) &&
        lifecycle.test(t.name.slice(server.length+7))))) matched.add(t.name)
  }
  // An exact recovery can request just one binding on an MCP server.
  for(const t of extra) if(extraNames.has(t.name)) {
    matched.add(t.name)
    const server=serverOf(t.name)
    if(server) servers.add(server)
  }
  const active=!!domain || matched.size>0
  const allowResources=domain!=="chat" && (servers.size>0 || domains.has("dsh-plugin") || /mcp|资源服务器|resource server|read_mcp_resource/.test(text))
  const deny=active ? new Set(extra.filter(x=>!matched.has(x.name)).map(x=>x.name)) : new Set()
  if(active && !allowResources) for(const t of entries) if(resources.has(t.name)) deny.add(t.name)
  return {active,deny,servers,allowResources,selected:[...matched]}
}

function release(r) {
  const undo = r?.undo
  if (undo) { r.undo=null; undo() }
}
// Estimates are telemetry only. Never retain declaration text or affect the mask.
function estimate(r,measure) {
  if(!r.meter) return null
  try {
    const delta=measure(r.meter)
    if(Number.isSafeInteger(delta) && delta>=0) return delta
  } catch { /* report unavailable for this step */ }
  return null
}
function capture(r,text="") {
  release(r)
  r.removed=0;r.mcp=0;r.omittedSections=0;r.plan=null
  r.toolEstimate=0;r.sdkDelta=0;r.sectionEstimate=0;r.skillEstimate=0;r.estimateMode=null
  if (!r.domain && !text && !r.tools.length && !r.extra.size) return
  try {
    const {agent}=r, tools=agent.ctx.tools
    const root=tools.getAll(agent)
    const ptc=root.length===1 && root[0]?.name==="run_code"
    if (!ptc && root.some(t=>t.name==="run_code")) return
    r.estimateMode=ptc?"ptc":"native"
    const source=ptc ? tools.registrations : tools
    const before=source.getAll(agent)
    if (before.some(x=>!x?.name || typeof x.description!=="string") || new Set(before.map(x=>x.name)).size!==before.length) return
    const plan=toolPlan(before,r.domain,text,r.tools.filter(n=>!r.extra.has(n)),r.extra)
    if (!plan.active) return
    r.plan=plan;r.tools=plan.selected
    const deny=[...plan.deny]
    if (!deny.length) return
    if (deny.length===before.length) {r.plan=null;return}
    r.undo=tools.restrict({deny})
    const after=source.getAll(agent), survivors=new Set(after), registered=new Set(before)
    // Agent-owned registrations can be exempt. Verify actual survivors, not just intent.
    if (after.some(x=>source.get(x.name,agent)!==x) ||
        before.some(x=>!survivors.has(x) && !plan.deny.has(x.name)) ||
        after.some(x=>!registered.has(x)) || !after.length) {
      r.plan=null;return release(r)
    }
    const hidden=before.filter(x=>!survivors.has(x))
    r.removed=hidden.length
    r.mcp=hidden.filter(x=>serverOf(x.name) || resources.has(x.name)).length
    if(hidden.length) {
      r.toolEstimate=estimate(r,m=>m.tools(hidden,ptc))
    }
  } catch { r.plan=null;release(r) }
}

const expandHelp="Request missing tool/skill by query for next step. After no match use full=true."
// rc.5 renders maxLength-constrained objects as unknown. Only show a typed
// hint for our exact declaration. The host still validates the original schema.
const opaqueExpand="  /** "+expandHelp+" */\n  context_router_expand: unknown;"
const typedExpand="  /** Only for missing tools/skills. full after miss. */\n  context_router_expand: {query?:string; full?:boolean};"

// Keep the common SDK prefix stable when an optional binding is added.
// Only move complete entries, with their docs. Do not touch unfamiliar layouts.
function fixedPrefix(body,allowed) {
  if(!allowed.size) return body
  const common=[],optional=[]
  const member=/(?:  \/\*\* [^\n]* \*\/\n)?  ("[\w$.-]+"|[A-Za-z_$][\w$]*): [^\n]+(?:\n  (?:  |[}\]])[^\n]*)*/y
  for(let i=0;i<body.length;) {
    member.lastIndex=i
    const match=member.exec(body)
    if(!match || !match[0].endsWith(";") || member.lastIndex<body.length && body[member.lastIndex]!=="\n") return body
    const name=match[1].replace(/^"|"$/g,"")
    ;(allowed.has(name)?optional:common).push(match[0])
    i=member.lastIndex+1
  }
  return optional.length===allowed.size && common.length ? common.concat(optional).join("\n") : body
}

// Share only byte-identical rendered types, including field documentation.
// Keep the binding, its own description and its actual validation unchanged.
function compactSdk(text, selected, exporting) {
  if (!text.includes("interface ToolArgsMap {\n") ||
      !text.includes("\ninterface ToolOutputMap {\n") || !text.endsWith("\n"+'```')) return text
  const allowed=new Set(selected)
  for(const type of ["ToolArgsMap","ToolOutputMap"]) {
    if(!allowed.size && type==="ToolOutputMap") break
    const marker="\ninterface "+type+" {\n"
    const start=text.indexOf(marker)
    if(start<0 || start!==text.lastIndexOf(marker)) continue
    const from=start+marker.length, end=text.indexOf("\n}",from)
    if(end<0) continue
    const body=text.slice(from,end)
    const ordered=fixedPrefix(body,allowed)
    const typed=type==="ToolArgsMap" ? ordered.replace(opaqueExpand,typedExpand) : ordered
    const member=/^  ("[\w$.-]+"|[A-Za-z_$][\w$]*): (\{\n(?:    [^\n]*\n)+  \}(?: & Record<string, JsonValue>)?);$/gm
    const counts=new Map(), seen=new Map(), aliases=[]
    if(allowed.size>=3) for(const [,key,schema] of typed.matchAll(member)) {
      if(schema.length>=96 && allowed.has(key.replace(/^"|"$/g,"")))
        counts.set(schema,(counts.get(schema)??0)+1)
    }
    const prefix=type==="ToolArgsMap"?"Args":"Result"
    const collision=type==="ToolArgsMap"?/\bArgs\d+\b/:/\bResult\d+\b/
    const canAlias=counts.size>0 && !collision.test(text)
    const next=!allowed.size ? typed : typed.replace(member,
      (line,key,schema)=>{
        const name=key.startsWith('"') ? key.slice(1,-1) : key
        if(!allowed.has(name)) return line
        // A file extension is often not a valid response enum. Annotate only
        // top-level optional parameters with a closed set of literal choices.
        if(exporting && type==="ToolArgsMap") {
          line=line.replace(/^    (?:format|response_format|responseFormat)\?: "(?:json|text)"(?: \| "(?:json|text)")?;$/gm,
            "$& // Only listed values. Omit if unsure.")
        }
        if(schema.length<96) return line
        const first=seen.get(schema)
        if(first) {
          const ref='  '+key+': '+first+';'
          return ref.length+48<line.length ? ref : line
        }
        const ref=type+'["'+name+'"]'
        const n=counts.get(schema)
        // Keep the first schema inline for pairs. For larger groups a single
        // named declaration can replace several long indexed references.
        if(canAlias && n>=3) {
          const alias=prefix+(aliases.length+1)
          const head="type "+alias+" = "
          if((n-1)*ref.length-n*alias.length-head.length>12) {
            aliases.push(head+line.slice(line.indexOf("{")))
            seen.set(schema,alias)
            return "  "+key+": "+alias+";"
          }
        }
        seen.set(schema,ref)
        return line
      })
    if(next!==body) text=text.slice(0,from)+next+text.slice(end,end+2)+
      (aliases.length?"\n\n"+aliases.join("\n"):"")+text.slice(end+2)
  }
  return text
}

// Only remove optional, attributable add-on guidance. Host policy and unknown
// system sections stay intact. DSH re-introduces required runtime contexts.
export function routePresentation(a,r,bundles=[]) {
  if (!r?.plan?.active || !Array.isArray(a?.contexts) || !Array.isArray(a?.sections)) return a
  const plugins=new Set(["dsh-image-gen","genui"])
  const domains=new Set(r.domain?.split("+"))
  for (const id of bundles) {
    if(typeof id!=="string" || id.startsWith("@deepseek-ai/")) continue
    const slug=id.split("/").pop().toLowerCase()
    plugins.add(slug);plugins.add(slug.replace(/^dsh-/,""))
  }
  function optional(x) {
    if(!x?.name || x.required || x.complete || x.retire || systemName.test(x.name))return false
    if(x.name==="mcp-resource-servers") return !r.plan.allowResources
    const group=x.name.split(":")[0].toLowerCase()
    if(!plugins.has(group) || /^(?:billion-context|dsh-ops|ops|vision-router|dsh-vision-router|context-router)$/.test(group)) return false
    if (r.domain==="chat") return true
    if (group==="genui") return !r.tools.some(n=>n==="render_ui" || n==="validate_dsh_ui") && !["design","code","dsh-plugin"].some(id=>domains.has(id))
    if (group==="dsh-image-gen") return !r.tools.some(n=>/image|video|canvas/.test(n)) && !["image","design","video","dsh-plugin"].some(id=>domains.has(id))
    const slug=group.replace(/^dsh-/,"").replace(/-/g,"_")
    const belongs=name=>name.toLowerCase().startsWith(slug+"_") || serverOf(name)===slug
    if (r.tools.some(belongs)) return false
    if ([...r.plan.deny].some(belongs)) return true
    const tag=primaryDomain(group)
    return !!tag && !!r.domain && !domains.has("dsh-plugin") && !domains.has(tag)
  }
  const contexts=a.contexts.filter(x=>!optional(x))
  let sdkDelta=0
  const sections=a.sections.map(x=>{
    if(x.name==="tools:sdk" && r.estimateMode==="ptc" && !x.required && !x.complete && !x.retire) {
      const exporting=r.exporting && ["spreadsheet","document","slides","pdf"].some(id=>domains.has(id))
      const text=compactSdk(x.text,r.tools,exporting)
      if(text===x.text) return x
      // An extra argument hint has a cost, even if nothing was deduplicated.
      const removedCost=r.toolEstimate??0
      sdkDelta=estimate(r,m=>removedCost+m.system(x.text)-m.system(text))
      if(sdkDelta!==null) sdkDelta-=removedCost
      return {...x,text}
    }
    if (optional(x)) return {...x,text:""}
    if (x.name!=="mcp-resource-servers" || !r.plan.servers.size || domains.has("dsh-plugin")) return x
    // rc.4 exposes resource servers as a JSON array at the end of this section.
    const match=/(\[[^\n]*\])\.$/.exec(x.text)
    if(!match) return x
    const names=JSON.parse(match[1])
    if (!Array.isArray(names) || names.some(n=>typeof n!=="string")) return x
    const kept=names.filter(n=>r.plan.servers.has(n))
    if (kept.length===names.length || x.required || x.complete || x.retire) return x
    if (!kept.length) return {...x,text:""}
    return {...x,text:x.text.slice(0,match.index)+JSON.stringify(kept)+"."}
  })
  r.omittedSections=a.contexts.length-contexts.length+sections.filter((x,i)=>x!==a.sections[i] && x.name!=="tools:sdk").length
  r.sectionEstimate=estimate(r,m=>sections.reduce((sum,x,i)=>x===a.sections[i] || x.name==="tools:sdk" ? sum :
    sum+m.system(a.sections[i].text)-m.system(x.text),0))
  r.sdkDelta=sdkDelta
  return {...a,contexts,sections}
}

function previousCatalog(session) {
  if (!session?.surface?.nodes) return
  const visible=session.surface.nodes
  for (let i=visible.length-1;i>=0;i--) {
    const e=session.eventAt(visible[i])
    if (e?.type==="user/message" && e.data.source?.kind==="skill-catalog") return e.data.source
  }
}
export function routeCatalog(decision,r,messages) {
  r.skillEstimate=0
  if (decision?.kind!=="enter" || r.expanded) return decision
  const session=r.agent.session
  const source=decision.messages?.find(m=>m.source?.kind==="skill-catalog" && m.source.form==="catalog")?.source
  if(source) {
    const rows=source.incomplete?[]:source.entries??[]
    if(!r.catalog || r.catalog.length!==rows.length || rows.some((e,i)=>e.name!==r.catalog[i].name || e.description!==r.catalog[i].description))
      r.catalog=rows.map(({name,description})=>({name,description}))
  }
  const next=filterCatalogDecision(decision,messages,r.domain,r.skills,null,!!r.plan?.selected.length,r.catalog)
  if (next===decision) {
    if(source) r.visibleSkills=new Set(r.catalog.map(e=>e.name))
    return decision
  }
  const cat=next.messages.find(m=>m.source?.kind==="skill-catalog" && m.source.form==="catalog")
  r.visibleSkills=new Set(cat.source.entries.map(e=>e.name))
  r.skills=cat.source.entries.map(e=>e.name).filter(n=>n!=="dsh-doc" && n!=="find-skills")
  const prior=previousCatalog(session)
  if (prior?.routerTotal!=null && !prior.incomplete && prior.entries?.length===cat.source.entries.length) {
    // DSH may enumerate unchanged skills in a different order after refresh.
    const visible=new Map(prior.entries.map(e=>[e.name,e.description]))
    if(cat.source.entries.every(e=>visible.get(e.name)===e.description))
      return {...next,messages:next.messages.filter(m=>m!==cat)}
  }
  // An unchanged catalog returned above was never re-emitted. Count only new text.
  const original=decision.messages.find(m=>m.source===source)
  r.skillEstimate=estimate(r,m=>m.message(original)-m.message(cat))
  cat.source.routerStep=counts(r)
  return next
}

function counts(r) {
  const tools=r.toolEstimate==null || r.sdkDelta===null ? null : r.toolEstimate+(r.sdkDelta??0)
  const parts=[tools,r.sectionEstimate,r.skillEstimate]
  const stats={removed:r.removed,domain:r.domain,mcp:r.mcp,sections:r.omittedSections}
  if(r.catalog?.length) stats.catalogSize=r.catalog.length
  if(r.meter && !r.skip && parts.every(Number.isSafeInteger)) {
    stats.estimatedSaved=parts.reduce((a,b)=>a+b,0)
    if(r.estimateMode && (tools || r.skillEstimate)) stats.basis={mode:r.estimateMode,tools,skills:r.skillEstimate}
  }
  return stats
}


// Only use names from this agent's visible registry and the catalog emitted by
// DSH. Do not replay calls, inspect tool output or persist request arguments.
function extend(r,query,kind="any") {
  if(!r || r.skip || r.expanded || typeof query!=="string") return null
  const q=query.trim().toLowerCase()
  if(!q || q.length>160 || /[\r\n]/.test(q)) return null
  const {agent}=r, tools=agent.ctx.tools, root=tools.getAll(agent)
  const rows=root.length===1 && root[0].name==="run_code" ? tools.registrations.getAll(agent) : root
  const pool=kind==="skill" ? [] : rows
  const skills=kind==="tool" ? [] : r.catalog??[]
  let names=pool.filter(e=>e.name.toLowerCase()===q).map(e=>e.name)
  let ids=skills.filter(e=>e.name.toLowerCase()===q).map(e=>e.name)
  let domain=null
  if (!names.length && !ids.length && kind==="any") {
    if(/^mcp__[\w.-]+?__[\w.-]+$/.test(q)) return null
    const msg=[{role:"user",source:{kind:"user"},content:[{type:"text",text:q}]}]
    if(!requestText(msg)) return null
    domain=domainFor(msg)
    if(domain==="chat") return null
    names=toolPlan(pool,domain,q).selected
    ids=[...indexMatches(skills,domain,q).matched]
  }
  if(!ids.length && !names.length) return null
  let count=0
  for(const name of names) if(r.plan?.deny.has(name) && !r.extra.has(name)) {
    r.extra.add(name);count++
  }
  for(const name of ids) if(!r.skills.includes(name) && !r.visibleSkills?.has(name)) {
    r.skills.push(name);count++
  }
  if(count && r.domain==="chat") r.domain="targeted"
  if(count && !r.domain && r.plan) r.domain="targeted"
  return count
}

function notice(r,event) {
  if(!r || r.skip || r.expanded) return
  const d=event.data
  if(event.type==="assistant/message") {
    if(d.interrupted || d.turn!==r.turn || d.message?.source?.kind!=="model") return
    for(const block of d.message.content??[]) {
      // A missing binding can be rejected before the tool registry logs a call.
      if(block.type==="tool-call") {
        notice(r,{type:"tool/call",data:block})
        continue
      }
      if(block.type!=="text" || typeof block.text!=="string") continue
      // An explicit plan is a hint for a subsequent step. Quotes, reasoning
      // blocks and arbitrary mentions in generated text are not requests.
      const m=/^(?:下一步(?:我将|我会|需要|要)?|我(?:需要|将|会)|接下来(?:我会|需要)?)(?:调用|使用|加载|切换到)\s*([^\n，。；！]{1,80})[。！]?$|^(?:next,? )?i (?:need to|will) (?:use|load|call) ([\w .-]{1,80}?)\.?$/i.exec(block.text.trim())
      if(m) extend(r,(m[1]??m[2]).replace(/(?:工具|技能|插件)$/,""))
    }
    return
  }
  if(event.type!=="tool/call" && event.type!=="tool/ptc-dispatch") return
  if(d.name!=="run_code" && d.name!=="skill") {
    if(r.plan?.deny.has(d.name)) extend(r,d.name,"tool")
    return
  }
  const args=typeof d.arguments==="string" ? JSON.parse(d.arguments) : d.arguments
  if(d.name==="skill") {extend(r,args?.name,"skill");return}
  if(typeof args?.code!=="string") return
  // Only directly invoked bindings. The program is never evaluated here.
  for(const m of args.code.slice(0,32000).matchAll(/(?:^|[;\n])\s*(?:(?:(?:let|const|var)\s+)?[\w$]+\s*=\s*|inspect\(\s*|return\s+)?await\s+tools(?:\.([\w$]+)|\[['"]([\w.-]+)['"]\])\s*\(/g)) {
    const name=m[1]??m[2]
    if(r.plan?.deny.has(name)) extend(r,name,"tool")
  }
}

function earlierTurn(text) {
  return /上上(?:轮|一轮|次|条)|两轮前|前两轮的|two turns ago/i.test(text)
}
function dependency(text,domain) {
  if(!text || domain==="chat" || /换(?:一?个)?(?:话题|任务|问题|主题|项目|需求)|新话题|另一件|另外一个|全新|从头|不相关|独立|(?:别|不要|不用|忽略|不接着)(?:再|用|管|考虑|沿用|参考|继续)?(?:上|刚才|之前|前面)|new topic|start over|unrelated|ignore (?:the )?(?:last|previous)/i.test(text)) return false
  if(earlierTurn(text) || /(?:把|将|用|基于|沿用|根据|给|给我把|导出|保存)?(?:这|那)(?:个|张|份|组|批|段|条)(?:表|图|文件|报告|结果|报价|行情|内容|数据|记录|方案)|沿用|照刚才|接上|同样的(?:方式|方法|格式)|换(?:一?个|成)(?:格式|文件格式)|\b(?:this|that|same)\s+(?:report|file|table|chart|result|sheet|quote|data)\b|\b(?:save|send|convert|format|summarize) it\b/i.test(text)) return true
  if(/^(?:请|帮我|再|\s)*换(?:个|一)/.test(text)) return false
  return /上(?:面|述|一步|一轮|一个)|刚才|这些|这份|那些|前面|之前的|接着|基于此|继续|把它|该结果|其结果|上述数据|这些数据|(?:把|将)(?:结果|数据|内容|分析|结论)|\b(?:those|these|previous|above|the results?|that data|continue|export it|turn it into)\b/i.test(text) ||
    (!!domain && /^(?:请|帮我|再|然后|接下来|顺便|\s)*(?:整理成|转成|做成|制成|导出|汇总成|生成(?:一份|一个)?\s*(?:excel|xlsx|表格|pptx?|pdf|word)\s*(?:表格?|文档|文件|工作簿)?[。！.!]?$|export (?:to|as)|convert to)/i.test(text))
}

// Never infer a new task from a short request to continue the current one.
function followUp(message) {
  if(message?.source?.kind!=="user" || message.role!=="user" || message.content?.length!==1 || message.content[0].type!=="text") return false
  return /^(?:请|麻烦)?(?:继续(?:分析|刚才的任务|上一步|说|讲|做|往下)?|接着(?:分析|做|说|讲)|下一步|然后呢|还有呢|再?详细(?:一?点|些|说说)|展开(?:讲讲|说说)|再说一遍|说得更详细些|continue|go on|more details(?: please)?|elaborate|keep going)[。！.!?？\s]*$/i.test(message.content[0].text?.trim())
}

// A new agent may receive a restored session. Read only the visible chain,
// stopping at an independent task, a full request, or a compaction boundary.
function resume(session,skip=0) {
  const nodes=session?.surface?.nodes
  if(!nodes?.length || typeof session.eventAt!=="function") return null
  const domains=new Set()
  const tools=[]
  let links=0
  for(let i=nodes.length-1;i>=0 && links<16;i--) {
    const e=session.eventAt(nodes[i])
    if(e?.type!=="user/message") continue
    const msg=e.data
    if(msg?.source?.kind!=="user") continue
    if(skip) {skip--;continue}
    if(followUp(msg)) continue
    const {domain,text,independent}=requestRoute([msg])
    const named=!domain && singleBinding.exec(text)?.[1]
    if(named) {tools.push(named);break}
    if(!domain || domain==="chat") return null
    for(const id of domain.split("+")) domains.add(id)
    if(independent || !dependency(text,domain)) break
    if(earlierTurn(text)) skip=1
    links++
  }
  return !skip && (domains.size || tools.length) ? {domain:[...domains].join("+")||null,tools,skills:[],extra:new Set()} : null
}

function remember(r) {
  return {domain:r.domain,tools:[...r.tools],skills:[...r.skills],extra:new Set(r.extra),exporting:r.exporting}
}

export function mountRouting(ctx,meter,auto) {
  const sessions=new Map(), previous=new WeakMap()
  const end=r=>{
    if(!r) return
    release(r)
    const session=r.agent.session
    if(!r.expanded && !r.skip) previous.set(session,remember(r))
    else previous.delete(session)
    sessions.delete(session)
  }
  const current=agent=>agent && sessions.get(agent.session)
  ctx.tools.register({
    name:"context_router_expand",
    description:expandHelp,
    parameters:{type:"object",properties:{query:{type:"string",maxLength:160},full:{type:"boolean"}},additionalProperties:false},
    output:{schema:{type:"string"},render:(_,text)=>[{type:"text",text}]},
    async execute(args,exec){
      const r=current(exec.agent)
      if (!r || r.expanded || r.skip) return "No further routing filters to remove."
      if(args?.full===true && r.failed) {
        release(r);r.domain=null;r.expanded=true;r.tools=[];r.skills=[];r.extra.clear();previous.delete(exec.agent.session)
        return "Continue on the next step with all normally available capabilities."
      }
      if(typeof args?.query!=="string" || !args.query.trim()) return "Specify query with the missing tool, skill or capability."
      const count=extend(r,args.query)
      r.failed=count===null
      if(r.failed) return "No match. Answer directly if possible. Otherwise refine query or request full=true."
      return count ? "Added "+count+" for next step." : "Already available. Check current declarations."
    }
  })
  ctx.on("agent/inbox/claimed",({agent,message,turn})=>{
    if (!agent?.session) return
    let r=current(agent)
    if (r && r.turn!==turn) { end(r);r=null }
    if (!r) {r={agent,meter,turn,claims:0,domain:null,removed:0,mcp:0,omittedSections:0,tools:[],skills:[],extra:new Set()};sessions.set(agent.session,r)}
    release(r)
    try {
      const selection=agent.model?.current()
      const follow=followUp(message)
      const allowed=++r.claims===1 && selection?.provider && selection?.model && !r.expanded
      const {text,domain,independent}=allowed && !follow ? requestRoute([message]) : {text:"",domain:null}
      const linked=allowed && !independent && (follow || dependency(text,domain))
      const last=!linked ? null : earlierTurn(text) ? resume(agent.session,1) : previous.get(agent.session)??resume(agent.session)
      const inherited=last && last.domain!=="chat" ? last : null
      r.exporting=follow ? !!inherited?.exporting :
        /导出|另存|保存为|生成|做成|整理成|汇总成|转成|输出为|制成|\b(?:export|create|save as|turn .{0,24} into|convert .{0,24} to)\b/i.test(text)
      r.domain=follow ? last?.domain??null : [...new Set([inherited?.domain,domain].filter(Boolean).flatMap(id=>id.split("+")))].join("+")||null
      r.tools=inherited?.tools.slice()??[]
      r.skills=inherited?.skills.slice()??[]
      r.extra=new Set(inherited?.extra)
      r.skip=!allowed
      capture(r,text)
    } catch { r.domain=null;r.removed=0;r.skip=true;release(r) }
  })
  ctx.on("system-prompt/assemble",async (_,context,next)=>{
    const a=await next()
    const r=current(context?.agent)
    try {
      const bundles=ctx.get?.("profileContext")?.startedBundles ?? []
      return routePresentation(a,r,bundles)
    } catch {return a}
  },{prepend:true})
  ctx.on("agent/pre-step",async ({agent,turn,messages},next)=>{
    const r=current(agent)
    release(r) // Both ToolStep and PTC bindings have now been pinned.
    const decision=await next()
    if (!r || r.skip || r.turn!==turn) return decision
    try {return routeCatalog(decision,r,messages)} catch {return decision}
  },{prepend:true})
  ctx.on("session/event",(session,event)=>{
    const r=sessions.get(session)
    if (!r) return
    try {notice(r,event)} catch { /* malformed optional hint */ }
    if (event.type==="step/start") metricsByStep.set(event,counts(r))
    if (event.type==="step/end") {
      if(auto && !r.skip && !r.expanded && r.claims===1) {
        try {auto.observe(session,event,counts(r),r.plan?.deny,r.catalog)} catch { /* optional measurement */ }
      }
      r.claims=0; capture(r)
    }
    if (event.type==="turn/end" || event.type==="turn/start") end(r)
  },{prepend:true})
  for(const name of ["agent/disposed","agent/error","agent/turn-stopping"]) ctx.on(name,({agent})=>end(current(agent)))
  ctx.on("agent/status",({agent,status})=>{if(status==="idle")end(current(agent))})
  ctx.effect(()=>()=>{for(const r of sessions.values())end(r)},"context-router: release scopes")
}
