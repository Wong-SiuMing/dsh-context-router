// Conservative native request gate. It never stores message text; text is
// inspected synchronously and discarded after deciding whether to arm a mask.
import {isDeepStrictEqual} from "node:util"
import * as nodeModule from "node:module"
import {activeSdk,sdkBase,sdkIndex} from "./router.js"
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
import {requestRoute,shortFilename,distinctGuides,skillsFor,filterCatalogDecision,hasCue,indexMatches,primaryDomain} from "./catalog-filter.js"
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
const singleTool=/^(?:(?:请)?(?:用|调用|使用)\s*|(?:use|call)\s+|(?=mcp__[\w.-]+?__[\w.-]))([\w.-]+?)(?:\s*工具|\s+tool)?[。.!！]?\s*$/i
// Only treat a whole instruction as names. A list must contain structured
// identifiers throughout. Leave prose, file handling and mixed tasks alone.
function commandNames(text) {
  if(!text) return
  const one=singleTool.exec(text)?.[1]
  if(one) return [one]
  const list=/^(?:(?:请)?(?:用|调用|使用)\s*|(?:use|call)\s+)(.+?)(?:\s*工具|\s+tools?)?[。.!！]?\s*$/i.exec(text)?.[1]
  const names=list?.split(/\s*(?:和|与|、|，|,|\band\b)\s*/i)
  if(names?.length>1 && names.every(n=>/^[\w.-]+_[\w.-]+$/.test(n) && !systemName.test(n)))
    return [...new Set(names)]
}
// Restore case only after requestRoute has validated the normalized probe.
function commandText(message,text) {
  if(!commandNames(text)) return text
  const raw=message.content[0].text.trim()
  return raw.toLowerCase()===text ? raw : text
}
// Undefined means no match. Null means an ambiguous spelling: never turn
// that into a fuzzy service search, or pick a twin by registration order.
function namedEntry(rows,name) {
  const key=name.toLowerCase()
  let found
  for(const row of rows) {
    if(row.name===name) return row
    if(row.name.toLowerCase()===key) found=found===undefined ? row : null
  }
  // A missing built-in must not be silently replaced by a custom case twin.
  return (fixed.has(key) || resources.has(key)) && found?.name!==key ? null : found
}
// A server can expose several bindings. Resolve its spelling once, without
// merging two independently installed services whose names differ in case.
function namedService(rows,name) {
  if(!/^[\w.-]+$/.test(name) || /^mcp__/i.test(name)) return
  const key=name.toLowerCase()
  const groups=new Map()
  for(const t of rows) {
    const {server,optional}=facts(t)
    if(!optional || server?.toLowerCase()!==key) continue
    if(!groups.has(server)) groups.set(server,[])
    groups.get(server).push(t.name)
  }
  return groups.get(name) ?? (groups.size>1 ? null : groups.values().next().value)
}
// Exact spelling wins over a domain cue. A cold session has no evidence
// that a differently cased installation was the original target.
function namedSelection(rows,names,restored=false) {
  if(!names) return
  const selected=[]
  for(const name of names) {
    const exact=namedEntry(rows,name)
    if(exact!==undefined) {
      if(exact && (!restored || exact.name===name) && (facts(exact).optional || resources.has(exact.name)))
        selected.push(exact.name)
      continue
    }
    const service=namedService(rows,name)
    if(service===undefined && !bindingId(name)) return
    if(service && (!restored || serverOf(service[0])===name)) selected.push(...service)
  }
  return selected
}
// A missing ledger-query is not a request for ledger-delete.
function bindingId(name) {
  return /^mcp__[\w.-]+?__[\w.-]+$/i.test(name) || /^[\w.-]+[._-][\w.-]+$/.test(name) && !systemName.test(name)
}
const lifecycle=/(?:^|[-_.])(?:init|initialize|setup|start|stop|open|close|connect|disconnect|login|logout|session|teardown|shutdown|authenticate)(?:$|[-_.])/i
// Only unambiguous connection/session operations follow a single
// binding. Words like “open” and “close” also occur in business actions.
const connectionName=/^(?:(?:session|connection|server|client|service|transport|mcp)[-_.])?(?:init|initialize|setup|start|stop|open|close|connect|disconnect|login|logout|session|teardown|shutdown|authenticate)(?:[-_.](?:session|connection|server|client|service|transport|status))?$/i
const systemName=/(?:^|[-_:])(?:security|safety|guard|policy|approval|permissions?|sandbox|rules?|instructions|identity|auth|privacy|system|optimizer)(?:$|[-_:])/i

// Only immutable facts about a name are reused. An entry can be renamed
// in place. Never cache selected sets, session visibility or query text.
const toolFacts=new WeakMap()
function facts(entry) {
  const name=entry.name
  let fact=toolFacts.get(entry)
  if(fact?.name===name) return fact
  const server=serverOf(name)
  const operation=server && name.slice(server.length+7)
  fact={name,server,optional:!fixed.has(name) && !resources.has(name) && !systemName.test(name),
    helper:!!operation && connectionName.test(operation)}
  toolFacts.set(entry,fact)
  return fact
}

export function toolPlan(entries,domain,text="",prior=[],extraNames=new Set(),previous) {
  const domains=new Set(domain?.split("+"))
  const extra=entries.filter(e=>facts(e).optional)
  if(domain==="chat" && !prior.length && !extraNames.size) {
    const deny=new Set(extra.map(e=>e.name))
    for(const t of entries) if(resources.has(t.name)) deny.add(t.name)
    return {active:true,deny,servers:new Set(),allowResources:false,selected:[]}
  }
  const selection=namedSelection(entries,commandNames(text))
  const targeted=selection!==undefined
  const normalized=text.toLowerCase()
  const matched=targeted ? new Set(selection) : indexMatches(extra,domain,normalized).matched
  const carried=new Set(prior)
  if(carried.size) for(const t of entries) if(carried.has(t.name) &&
    (resources.has(t.name) || facts(t).optional && !facts(t).server)) matched.add(t.name)
  const explicitServers=new Set([...text.matchAll(/mcp__([\w.-]+?)__[\w.-]+/gi)].map(x=>x[1].toLowerCase()))
  const servers=new Set(), groups=new Set(), owners=new Map()
  for(const t of extra) {
    const {server}=facts(t)
    if (!server) continue
    if (explicitServers.size && !explicitServers.has(server.toLowerCase()) && !carried.has(t.name)) {matched.delete(t.name);continue}
    if(!owners.has(server)) {
      const key=server.toLowerCase()
      const named=!targeted && domain!=="chat" && normalized.includes(key) && hasCue(normalized,key)
      owners.set(server,{named})
    }
    const info=owners.get(server), named=info.named
    if (!targeted && !named && domain && matched.has(t.name) && !domains.has("dsh-plugin") && !carried.has(t.name)) {
      if(!("owner" in info)) info.owner=primaryDomain(server)
      if(info.owner && !domains.has(info.owner)) matched.delete(t.name)
    }
    if (named || matched.has(t.name)) {
      servers.add(server)
      if(!targeted) groups.add(server)
    }
    if(carried.has(t.name)) {matched.add(t.name);servers.add(server)}
  }
  // Close both initial and recovered bindings over the same visible helpers.
  // A precise recovery never adds a whole sibling group.
  if(extraNames.size) for(const t of extra) if(extraNames.has(t.name)) {
    matched.add(t.name)
    const {server}=facts(t)
    if(server) servers.add(server)
  }
  if(servers.size) for(const t of extra) {
    const {server,helper}=facts(t)
    if(server && (groups.has(server) || (helper && servers.has(server)))) matched.add(t.name)
  }
  // Later steps have no query text. Remember the request's scope, never a
  // permission: losing the only named binding must not admit its siblings.
  const precise=!!(previous?.precise || targeted)
  const resourceRequest=previous?.resourceRequest || !targeted && /mcp|资源服务器|resource server/.test(normalized)
  const active=!!domain || matched.size>0 || precise
  const allowResources=domain!=="chat" && (servers.size>0 || !targeted && domains.has("dsh-plugin") || resourceRequest)
  const deny=active ? new Set(extra.filter(x=>!matched.has(x.name)).map(x=>x.name)) : new Set()
  const recovered=entries.some(t=>resources.has(t.name) && (extraNames.has(t.name) || matched.has(t.name)))
  if(active && !allowResources) for(const t of entries)
    if(resources.has(t.name) && !extraNames.has(t.name) && !matched.has(t.name)) deny.add(t.name)
  return {active,deny,servers,allowResources:allowResources || recovered,selected:[...matched],precise,resourceRequest}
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
// Each side of a meter comparison must be a nonnegative count. The
// difference may legitimately be negative when we add a typed hint.
function costDelta(r,before,after) {
  const a=estimate(r,before), b=estimate(r,after)
  return a==null || b==null ? null : a-b
}
// Specialize only explicit, single-purpose reads. Keep selection open when
// a compound request, a direct invocation or ambiguous bindings need it.
function readIntent(domain,q,ptc,raw) {
  // A completed quote update between punctuation marks is a status report.
  // Preserve the update guard for commands and mixed tasks.
  if(domain==="finance") q=q?.replace(/(^|[，,。；;])\s*(?:行情|报价|价格)已(?:经)?更新\s*(?=[，,。；;！!]|$)/g,"$1")
  // Treat a completed change followed by a fresh search as a read.
  // An imperative to update or a second action still vetoes narrowing.
  if(domain==="notes" && !/(?:请|先|把|帮|需要|去).{0,8}更新/.test(q) && /(?:重新|再)(?:检索|搜索|查找|搜一下)/.test(q))
    q=q.replace(/(?:已(?:经)?更新(?:过)?了|更新过了)(?=[，,。；;])/gu,"")
  if(!q || /分红|股息|日历|除权|降雨|空气质量|拆分|合并|预览|链接|并列出|列出所有|指定|拒绝|未授权|不许|不要|不用|无需|禁止|仅用|只用|调用|插件|技能|mcp__|[$@]|发给|发送|写入|删除|发布|创建|更新|保存|导出|同步|下单|转发|编辑|修改|添加|下载|上传|生成|然后|顺便|另外|并且|同时|以及|标记|归档|转移|移动|并发|新建|回复邮件|汇款|转账|购买|付款|执行|\b(?:don't|without|only use|send|delete|edit|save|post|create|then|also|calendar|forecast|dividends|rain|preview|merge|split|link|list)\b/i.test(q)) return
  // A draft or reply after a lookup is a separate operation. Quoted
  // search subjects have already been removed by requestRoute.
  if(domain==="mail" && /起草|草拟|代拟|(?:写|拟|建|存|打开|代我).{0,6}(?:草稿|回信|回复)|(?:并|再|后)(?:查看|看|打开|浏览|列出)收件箱|\b(?:draft|compose|reply|forward|archive)\b/i.test(q)) return
  if(domain==="pdf" && /提取(?:文字|文本)|extract (?:the )?text/i.test(q)) return "extract"
  // The router replaces a quoted search operand with one space. Accept
  // only complete, single-purpose requests on the program-only surface.
  if(ptc && (domain==="notes" || domain==="mail") && /(?:搜|找出)(?:关键词|(?:主题|标题)(?:为|是|叫))?[：:\s]*[“「"']\s*[^“”「」"'\s]/u.test(raw) &&
     /^(?:请|帮我|请帮我)?在(?:我的)?(?:思源(?:笔记)?|笔记|知识库|邮箱|邮件|收件箱)(?:里|中|内)?(?:搜搜?|找出)(?:关键词|(?:主题|标题)(?:为|是|叫))?[：:]?\s+(?:[，,](?:告诉我|返回)(?:笔记)?(?:编号|确认码|人数|主讲人))?[。.!！]?$/u.test(q)) return "search"
  if(ptc && domain==="weather" && /^(?:请|帮我|请帮我)?(?:查一下|查询?|获取)\s*[\p{Script=Han}]{2,6}(?:实时天气|目前气温|目前的天气|实时气温)[。.!！]?$/u.test(q) &&
     !/未来|预报|预警|降水|雨量|历史|过去|周|星期|礼拜|月|年|昨|明天|明晚|天后|天前|前天|后天|日|趋势|比较|对比|并|和|与|及|还要|不|别/.test(q)) return "weather"
  if(ptc && domain==="finance" && /^(?:请|帮我|请帮我)?(?:查询?|查一下|获取)\s*(?:股票\s*[a-z\d]{1,8}(?:\.[a-z]{1,3})?|[a-z\d]{1,8}(?:\.[a-z]{1,3})?\s*股票)\s*(?:的)?(?:最新价格?|实时报价)[。.!！]?$/i.test(q)) return "price"
  if(!/查|搜|检索|获取|\b(?:lookup|look up|search|fetch|find|check|get)\b/i.test(q)) return
  if((domain==="notes" || domain==="mail") && /搜索|搜一下|检索|查找|search|find/i.test(q)) return "search"
  if(domain==="weather" && /现在|当前|此刻|current|now/i.test(q) && !/预报|明天|未来|forecast/i.test(q)) return "weather"
  if(domain==="finance" && /股价|现价|历史行情|收盘价|股票行情|stock price|historical price/i.test(q))
    return /历史|收盘|交易日|historical/i.test(q) ? "history" : "price"
}
const readOps={
  search:/(?:^|[._-])(?:search|find)(?:$|[._-])/i,
  weather:/(?:^|[._-])(?:current|now)(?:$|[._-])/i,
  price:/(?:^|[._-])(?:price|quote)(?:$|[._-])/i,
  history:/(?:^|[._-])(?:history|historical|kline)(?:$|[._-])/i,
  extract:/(?:^|[._-])extract(?:$|[._-])/i
}
const changesData=/(?:^|[._-])(?:send|draft|create|link|update|remove|delete|publish|edit|write|place|upload|append|submit|buy|sell|post|insert|order|cancel|set)(?:$|[._-])/i
// These terms can also describe the object of a read (get_archive).
// Keep the binding available, but don't infer a safe lookup from its name.
const ambiguousWrite=/(?:^|[._-])(?:archive|move|mark|forward|reply|modify|purge|trash|replace|rename)(?:$|[._-])/i
const operation=name=>name.replace(/^mcp__.+?__/,"")
const writes=t=>t.annotations?.readOnlyHint===false || t.annotations?.destructiveHint===true
function focusRead(plan,r,registry) {
  r.exportBinding=null
  plan.unsafe=new Set(registry.filter(t=>writes(t) || ambiguousWrite.test(operation(t.name))).map(t=>t.name))
  const op=readOps[r.read]
  if(r.sheetExport) {
    const exports=plan.selected.filter(n=>/(?:^|[._-])export(?:$|[._-])/i.test(n) && (primaryDomain(n)==="spreadsheet" || /(?:^|[._-])sheet(?:$|[._-])/.test(n)))
    if(exports.length===1) plan.sheetTool=exports[0]
    if(exports.length===1 && r.linkedTools?.size && !r.gap && !r.extra.size && /^[a-zA-Z_][a-zA-Z0-9_.-]{0,95}$/.test(exports[0]))
      r.exportBinding=exports[0]
    if(exports.length===1 && (r.linkedTools?.size || r.supplied || r.quoteTable && !r.gap && !r.extra.size)) plan.selected=plan.selected.filter(n=>{
      if(r.linkedTools?.has(n) || r.extra.has(n) || n===exports[0] || lifecycle.test(n)) return true
      if(r.supplied && !/^(?:xlsx|sheet|spreadsheet)_(?:chart|convert)$/.test(n)) return true
      if(!/(?:^|[._-])(?:calendar|dividends|chart|convert)(?:$|[._-])/i.test(n)) return true
      plan.deny.add(n);return false
    })
  }
  if(!op) return
  const key=operation
  const targets=plan.selected.filter(n=>op.test(key(n)) && !changesData.test(key(n)) && !plan.unsafe.has(n))
  if(targets.length!==1) return
  // A verb within a compound name does not establish a read-only action.
  // Keep ambiguous helpers visible, but never suggest invoking one.
  const verb=key(targets[0])
  if(r.estimateMode==="ptc" && !lookupName.test(verb) && !localLookup.test(verb))return
  plan.target=targets[0]
  const owner=serverOf(plan.target)
  const family=owner??plan.target.split(/[._-]/)[0]
  plan.selected=plan.selected.filter(n=>{
    if(n===plan.target || r.extra.has(n) || r.linkedTools?.has(n) || (lifecycle.test(key(n)) && !changesData.test(key(n)))) return true
    if(owner ? serverOf(n)!==owner : serverOf(n) || n.split(/[._-]/)[0]!==family) return true
    // Unknown helpers (including read/get after search) are never dropped.
    if(!changesData.test(key(n)) && !/(?:^|[._-])(?:join|split|preview|calendar|dividends|air|rain|forecast|list|inbox)(?:$|[._-])/i.test(key(n))) return true
    plan.deny.add(n)
    return false
  })
}

// Resolve a field only from this step's actual declaration. In particular,
// an identifier, path or template is not a table payload.
function textField(definition,ptc,lookup=false) {
  try {
    const schema=definition?.parameters
    if(schema?.type!=="object" || !Array.isArray(schema.required) || schema.required.length!==1 ||
      schema.oneOf || schema.anyOf || schema.allOf || schema.$ref || schema.if || schema.dependentRequired) return
    if(ptc && Object.keys(schema).some(k=>!["type","properties","required","additionalProperties","title","description","$schema"].includes(k))) return
    const [key]=schema.required
    const allowed=lookup ? /^(input|query|text)$/i : /^(input|content|data|rows|csv|text)$/i
    if(typeof key!=="string" || !allowed.test(key)) return
    const fields=schema.properties
    if(!fields || !Object.hasOwn(fields,key)) return
    const attr=fields[key]
    if(attr?.type!=="string" || Object.keys(attr).some(k=>!["type","title","description"].includes(k))) return
    if(Object.keys(fields).some(k=>k!==key && !["format","responseFormat","response_format"].includes(k))) return
    return key
  } catch { return }
}

// This is optional guidance, never authorization. Don't turn a format
// preference, a quoted example or a request *not* to write into an action.
const nonAction=/不必|不许|不允|不能|不要|不用|不再|不重|不实|不需|不查|不搜|不导|不生|不执行|勿|别|无需|禁止|假如|如果|若|假设|当我|等我|确认后|示例|例句|举(?:一个|个)?例|例子|例如|演示|模拟|解释|如何|怎么(?:查|搜|做|导出|生成)|能否|是否|\b(?:no|not|never|without|don['’]t|if|when|unless|suppose|example|explain|how|simulate|pretend)\b/i
function ptcExport(r,text) {
  if(!r.exporting || !text || r.existingFile) return
  if(r.strictMenu || r.extra.size || r.passive || /不|怎么|[?？“”「」"]/.test(text)) r.filenameOnly=false
  else if(r.sheetExport && !delivery.test(text) && shortFilename.test(text)) r.filenameOnly=true
}
const delivery=/交付|发送|发给|发我|传给|传我|上传|提供文件|附上|附带|附件|下载|链接|分享|展示|提交|呈现|交给|交还|\b(?:present|send|attach|share|deliver|download|link|upload)\b/i
const sheetOperation=/^(?:export[._-](?:sheet|xlsx|spreadsheet)|(?:sheet|xlsx|spreadsheet)[._-]export)$/i

// Keep a few short lookup declarations stable across topic changes.
// This only relaxes our own filter. Rebuild from the *current* scoped
// registry on every capture. Never carry a schema or a write receipt.
// Use whole operation names, not suffixes like mark_as_read or reset_now.
const lookupName=/^(?:search|find|lookup|price|quote|history|historical|kline|current|now|read|extract)$/i
const localLookup=/^(?:(?:notes?|mail|inbox|siyuan|docs?|files?|contacts?|calendar)[._-](?:search|find|lookup)|(?:stock|equity|market|fund|etf|index|fx|crypto)[._-](?:price|quote|history|historical|kline)|weather[._-](?:current|now)|(?:pdf|docx|xlsx|sheet|csv)[._-](?:read|extract))$/i
function stableLookups(plan,r,before) {
  if(!r.domain || r.strictMenu || r.expanded || r.gap || r.skip || before.length<24) return
  const optional=before.filter(t=>facts(t).optional)
  if(optional.length<24) return
  const helpers=new Set(optional.filter(t=>facts(t).helper).map(t=>facts(t).server))
  const pool=[]
  for(const t of optional) {
    const {name,server}=facts(t)
    if(writes(t)) continue
    if(server ? helpers.has(server) || !lookupName.test(name.slice(server.length+7)) : !localLookup.test(name)) continue
    let size
    try {
      size=name.length+t.description.length+JSON.stringify(t.parameters).length
    } catch {continue}
    if(size<=600) pool.push({name,size})
  }
  // Bound both size and share independently of the query. Registry order
  // stays intact. Extra declarations never become task or skill targets.
  pool.sort((a,b)=>a.size-b.size || (a.name<b.name?-1:1))
  let budget=3600
  for(const {name,size} of pool.slice(0,Math.min(10,Math.floor(optional.length/3)))) {
    if(size>budget) break
    budget-=size
    if(plan.deny.delete(name)) plan.stable=true
  }
}

// Normalize only the routing probe, never the original DSH message. Reuse
// the history classifier's action exclusions in both registry modes.
function historyRecall(message) {
  if(message?.content?.length!==1 || message.content[0]?.type!=="text") return
  const raw=message.content[0].text
  if(typeof raw!=="string" || raw.length>240) return
  const match=/^(?:请)?(?:仅|只)(?:凭|基于|根据|依据|按|用)(?:本次|当前|这段|以上)?(?:聊天记录|聊天内容|对话历史|对话上下文|前面的对话|上面的对话|已有对话|前文信息|上文信息)(?:来)?(?:回答|回顾|作答)?[，,：: ]+([^。！？!?；;，,]{2,100}[。？?]?)$/u.exec(raw.trim())
  if(!match || !/(?:多少|几|什么|哪|差额|相差|合计|分别是)/.test(match[1]) ||
     /预[订定]|预约|提醒|预设|预留|转给|订票|补充|联系|帮忙|安排|核验|记录到|记住|推送|转发|分享|发到|发出|校验|下单|通知|执行|重算|再做|存到|申请|寄出|打印|上传|下载|复制|粘贴|渲染|写一|检索|刷新|外部|实时|获取|同步|使用|接入|[a-z]{6,}/i.test(match[1])) return
  const probe=requestRoute([{...message,content:[{...message.content[0],text:"只根据前文回答，"+match[1]}]}])
  if(probe.domain==="chat" && probe.independent && probe.contextual) return probe
}

// A registry entry may be replaced or edited between the inbox claim and
// SDK assembly. Do not suggest a call against a stale declaration.
function checkGuidance(r) {
  const {agent,plan}=r
  if(r.estimateMode!=="ptc" || !plan)return
  const sheet=!!(r.filenameOnly && plan.sheetTool)
  const name=sheet ? plan.sheetTool : r.mayCheck && plan.target
  if(!name)return
  try {
    const source=agent.ctx.tools.registrations
    const def=source.get(name,agent), all=source.getAll(agent)
    if(r.declared.has(def) && plan.visible.has(name) && def.name===name &&
       (sheet ? def.annotations?.destructiveHint!==true : !writes(def)) &&
       (r.gap || textField(def,true,!sheet)===(sheet?plan.exportField:plan.readField)) &&
       all.length===plan.visible.size && all.every(t=>plan.visible.has(t.name) && r.declared.has(t)))return
  } catch { /* leave the host's tool set alone */ }
  if(sheet) {r.filenameOnly=false;r.sheet=null}
  else {r.mayCheck=false;r.noRepair=true}
}
const programOnly=root=>root?.length===1 && root[0]?.name==="run_code"
function capture(r,text="",restored,root) {
  release(r)
  let previous=r.plan ?? (r.precise ? {precise:true} : null)
  r.declared=null
  r.skillGuide=false
  r.removed=0;r.mcp=0;r.omittedSections=0;r.plan=null;r.allTypes=false
  r.toolEstimate=0;r.sdkDelta=0;r.sectionEstimate=0;r.skillEstimate=0;r.estimateMode=null
  if(r.skip || r.expanded) return
  try {
    const {agent}=r, tools=agent.ctx.tools
    root??=tools.getAll(agent)
    const ptc=programOnly(root)
    if (!ptc && root.some(t=>t.name==="run_code")) return
    r.estimateMode=ptc?"ptc":"native"
    if(ptc) ptcExport(r,text)
    const source=ptc ? tools.registrations : tools
    const before=ptc ? source.getAll(agent) : root
    if (before.some(x=>!x?.name || typeof x.description!=="string") || new Set(before.map(x=>x.name)).size!==before.length) return
    if(restored) {
      const current=namedSelection(before,restored.names,true)
      if(!current && restored.domain) {
        // A plain topic such as "use weather" may have no named service.
        r.domain=[...new Set([r.domain,restored.domain].filter(Boolean).flatMap(d=>d.split("+")))].join("+")
        r.precise=false
        previous=null
      }
      for(const name of current??[]) {
        r.tools.push(name)
        r.linkedTools?.add(name)
      }
    }
    const handoff=r.handoff && !r.extra.size && before.some(t=>t.name==="present") &&
      priorExport(agent.session,r.handoff,r.handoff.tool,r.turn,ptc)
    // A verified present-only request no longer needs the data source's
    // entire domain. Keep any linked helpers for the check below.
    if(handoff) r.domain="spreadsheet"
    const plan=(r.domain || text || r.tools.length || r.extra.size || previous?.precise) &&
      toolPlan(before,r.domain,text,r.tools.filter(n=>!r.extra.has(n)),r.extra,previous)
    if (!plan?.active) {
      // Even an unfiltered step pins exact definitions. A late installation
      // or replacement is visible to the registry before it is callable.
      r.declared=new WeakSet(before)
      // A valid plain-text request without a routing match can still share
      // declarations. Explicit full requests and unsafe inputs have no text.
      r.allTypes=!!(ptc && r.plain)
      return
    }
    if(plan.precise && r.domain && commandNames(text)) r.domain=null
    // A confirmed, explicitly requested present-only handoff can keep the
    // fixed tool set. Never hide an unknown helper or a requested expansion.
    if(handoff &&
       plan.selected.every(n=>n===r.handoff.tool || /^(?:xlsx|sheet|spreadsheet)_(?:chart|convert|read)$/.test(n) ||
        r.linkedTools?.has(n) && /^(?:stock|equity|market)_(?:price|quote|history|historical|kline)$/.test(n))) {
      for(const name of plan.selected) plan.deny.add(name)
      plan.selected=[]
      // present is fixed, so it never appears in selected. It is still
      // the matched tool for this request, including catalog selection.
      plan.presentOnly=true
    }
    focusRead(plan,r,before)
    if(ptc && r.sheetExport && r.filenameOnly) {
      const name=plan.sheetTool, def=before.find(t=>t.name===name)
      // A write may legitimately have readOnlyHint=false. Never recommend
      // compound or destructive operations, or guess at a payload field.
      if(!def || def.annotations?.destructiveHint===true ||
        !/^[a-zA-Z_][a-zA-Z0-9_.-]{0,95}$/.test(name) || !sheetOperation.test(operation(name))) {
        r.filenameOnly=false
      } else if(!r.gap) {
        plan.exportField=textField(def,true)
        if(plan.exportField) r.exportBinding=name
      }
    } else if(r.exportBinding && r.filenameOnly && !r.supplied)
      plan.exportField=textField(before.find(t=>t.name===r.exportBinding),ptc)
    if(ptc && plan.target && r.mayCheck && !r.gap && !r.strictMenu && !r.extra.size)
      plan.readField=textField(before.find(t=>t.name===plan.target),true,true)
    if(!ptc) stableLookups(plan,r,before)
    r.pinnedSkill=(ptc || plan.stable) && before.some(t=>t.name==="skill")
    r.plan=plan;r.tools=plan.selected
    const deny=[...plan.deny]
    if (!deny.length) {
      r.declared=new WeakSet(before)
      plan.visible=new Set(before.map(t=>t.name))
      return
    }
    if (deny.length===before.length) {r.plan=null;return}
    r.undo=tools.restrict({deny})
    const after=source.getAll(agent), survivors=new WeakSet(after), registered=new Set(before)
    // Agent-owned registrations can be exempt. Verify actual survivors, not just intent.
    if (after.some(x=>source.get(x.name,agent)!==x) ||
        before.some(x=>!survivors.has(x) && !plan.deny.has(x.name)) ||
        after.some(x=>!registered.has(x)) || !after.length) {
      r.plan=null;return release(r)
    }
    // Expansion runs after the host has pinned this step and released our
    // mask. A new registration can be in the registry but absent on the wire.
    r.declared=survivors
    plan.visible=new Set(after.map(t=>t.name))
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
const expandRules="Only request a missing binding. Inspect required skills fully on load. After required skill loads, follow their instructions and use listed bindings directly without expanding them. full only after a miss."
const expandType="{query?:string; full?:boolean}"
const typedExpand="  /** "+expandRules+" */\n  context_router_expand: "+expandType+";"
// 0.4 emits a fenced signature per binding instead of two interfaces.
const signatureHeading="\n\nAvailable `run_code` tool `context_router_expand`:\n\n"
const signature=(description,type)=>signatureHeading+description+"\n```ts\ntools.context_router_expand: (args: "+type+") => Promise<string>\n```"
const opaqueSignature=signature(expandHelp,"unknown")

// Keep the common SDK prefix stable when an optional binding is added.
// Only move complete entries, with their docs. Do not touch unfamiliar layouts.
function sdkRows(body) {
  const result=[]
  const member=/(?:  \/\*\* [^\n]* \*\/\n)?  ("[\w$.-]+"|[A-Za-z_$][\w$]*): [^\n]+(?:\n  (?:  |[}\]])[^\n]*)*/y
  for(let i=0;i<body.length;) {
    member.lastIndex=i
    const match=member.exec(body)
    if(!match || !match[0].endsWith(";") || member.lastIndex<body.length && body[member.lastIndex]!=="\n") return null
    const name=match[1].replace(/^"|"$/g,"")
    result.push({name,key:match[1],line:match[0]})
    i=member.lastIndex+1
  }
  return result
}

function orderedRows(rows,allowed,order) {
  if(!rows || !allowed.size) return rows
  const common=[],optional=[]
  for(const row of rows) {
    if(allowed.has(row.name)) optional.push(row)
    else common.push(row)
  }
  if(optional.length!==allowed.size || new Set(optional.map(x=>x.name)).size!==allowed.size) return rows
  // Keep linked bindings first. For independent requests preserve order only
  // for identical sets. Both maps always use the current DSH declarations.
  const prior=order.names??order.prior??(order.previous?.length===allowed.size ? order.previous : null)
  if(prior?.length && prior.every(name=>allowed.has(name)) && prior.some((name,i)=>name!==optional[i].name)) {
    const rank=new Map(prior.map((name,i)=>[name,i]))
    optional.sort((a,b)=>(rank.get(a.name)??prior.length)-(rank.get(b.name)??prior.length))
  }
  order.names??=optional.map(x=>x.name)
  return common.concat(optional)
}

// Share only byte-identical rendered types, including field documentation.
// Keep the binding, its own description and its actual validation unchanged.
function exportHint(line) {
  return line.replace(/^    (?:format|response_format|responseFormat)\?: "(?:json|text)"(?: \| "(?:json|text)")?;$/gm,
    "$& // Only listed values. Omit if unsure.")
}
const sdkFooter="\n\ntype ToolName = keyof ToolOutputMap\n\ndeclare class ToolCallError extends Error {\n  readonly name: \"ToolCallError\";\n  readonly toolName: ToolName;\n}\n\ndeclare const tools: {\n  [K in ToolName]: (args: ToolArgsMap[K]) => Promise<ToolOutputMap[K]>;\n}"
function compactSdk(text, selected, exporting, order) {
  if(text.includes(opaqueSignature)) {
    if(!sdkIndex(text)?.some(t=>t.name==="context_router_expand")) return text
    return text.replace(opaqueSignature,signature(expandRules,expandType))
  }
  if (!text.includes("interface ToolArgsMap {\n") ||
      !text.includes("\ninterface ToolOutputMap {\n") || !text.endsWith("\n"+'```')) return text
  // rc.5: put the invariant TypeScript declarations before the varying
  // registry. Forward type references are legal. Leave unknown trailers alone.
  const maps=text.indexOf("\n\ninterface ToolArgsMap {\n")
  if(maps>0 && text.endsWith(sdkFooter+"\n"+'```') && text.indexOf(sdkFooter)===text.lastIndexOf(sdkFooter))
    text=text.slice(0,maps)+sdkFooter+text.slice(maps,-sdkFooter.length-4)+text.slice(-4)
  const allowed=new Set(selected)
  for(const type of ["ToolArgsMap","ToolOutputMap"]) {
    if(!allowed.size && type==="ToolOutputMap") break
    const marker="\ninterface "+type+" {\n"
    const start=text.indexOf(marker)
    if(start<0 || start!==text.lastIndexOf(marker)) continue
    const from=start+marker.length, end=text.indexOf("\n}",from)
    if(end<0) continue
    const body=text.slice(from,end)
    const rows=allowed.size ? orderedRows(sdkRows(body),allowed,order) : null
    const ordered=rows ? rows.map(x=>x.line).join("\n") : body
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
          line=exportHint(line)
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

const evidenceName="context-router:evidence"
const evidenceOrder=5010
const guideName="context-router:ptc-guide"

// Accept only the exact host prelude and footer. Other layouts keep the
// original map or signature presentation.
const sdkOpening="Program-only SDK bindings:\n\n```ts\n"
const sdkPrelude="type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }\n\ndeclare class Image { private constructor(); readonly attachmentId: string; readonly path: string; readonly width: number; readonly height: number; }\n\ndeclare function inspect(...values: unknown[]): void;"
// The host retains unchanged system sections on the visible branch. Keep
// type declarations separate from availability. Only the latest ToolName
// union grants a name in the SDK, and ToolStep remains authoritative.
const typePrefix="context-router:ptc-type:"
const endFence="\n\x60\x60\x60"
const typeLine="\n\ntype ToolName = keyof ToolOutputMap\n\n"
const skillRule="Inspect required skills in full before acting. Do not batch a first skill load with the task. Reuse fully visible, unchanged skill instructions unless a fresh load is requested or required. Keep code and descriptions brief. Match declared keys and types. Prefer inspect(await tools.name(args))."

// Fold only generated whitespace. Keep quoted strings, comments and line
// comment terminators verbatim, including descriptions on nested fields.
function tightType(s) {
  return s.replace(/"(?:[^"\\\n]|\\.)*"|\/\*\*[^\n]*?\*\/|\/\/[^\n]*\n[ ]*|[ \n]+/g,(x,i)=>{
    if(x[0]==='"' || x.startsWith("/*")) return x
    if(x.startsWith("//")) return x.trimEnd()+"\n"
    return /[\w$]/.test(s[i-1]??"") && /[\w$]/.test(s[i+x.length]??"") ? " " : ""
  })
}

const formatRule=" // Optional output format: only listed values. Omit if unsure."
// Intern identical object types within the fixed or the current extra
// declarations. The full field docs are part of the key. Each assembly
// rebuilds the table; DSH alone decides which sections need transmission.
function typeTable(pairs,stem) {
  // Many MCP bindings share one schema. Fold its whitespace once per table.
  const entries=new Map(), rawTypes=new Map(), aliases=[]
  const members=pairs.map(pair=>pair.map(row=>{
    const start=row.line.lastIndexOf("\n  "+row.key+": ")+1
    const field=start+row.key.length+4
    const prefix=tightType(row.line.slice(0,field))
    const raw=row.line.slice(field,-1)
    let entry=rawTypes.get(raw)
    if(!entry) {
      const value=tightType(raw)
      entry=entries.get(value)
      if(!entry) entries.set(value,entry={value,count:0})
      rawTypes.set(raw,entry)
    }
    entry.count++
    return {prefix,entry}
  }))
  for(const entry of entries.values()) {
    if(!entry.value.startsWith("{") || entry.value.length<48 ||
       entry.count<2 && !(stem==="P" && entries.size<=2 && entry.value.length>=128))continue
    entry.ref=stem+(aliases.length+1)
    aliases.push("type "+entry.ref+"="+entry.value+";")
  }
  const render=rows=>[stem==="F"?"PtcBase":"PtcIn","PtcOut"].map((type,i)=>{
    const lines=rows.map(pair=>{
      const {prefix,entry}=pair[i]
      return prefix+(entry.ref??entry.value)+";"
    })
    return "interface "+type+"{\n"+lines.join("\n")+"\n}"
  }).join("\n")
  return {aliases,members,render}
}

function splitTypes(guide,header,pairs,sections,hint) {
  const core=[],more=[]
  for(const pair of pairs) (fixed.has(pair[0].name)?core:more).push(pair)
  if(!core.length || !header.includes(typeLine) || sections.some(s=>s.name?.startsWith(typePrefix)))return
  if(core.some(([x])=>x.name==="skill"))guide+="\n\n"+skillRule
  const explanation="Only current ToolName bindings are active (PtcBase plus latest extras). New types replace old ones."
  const start=guide+"\n\n"+explanation+"\n\x60\x60\x60ts\n"
  const built=typeTable(core,"F"),extra=typeTable(more,"P")
  const visible="interface PtcIn extends PtcBase{}\ntype ToolArgsMap=Pick<PtcIn,ToolName>;\ntype ToolOutputMap=Pick<PtcOut,ToolName>;"
  const common=header.replace(typeLine,"\n\n").trim().split("\n\n").map(tightType).join("\n")
  const shared=start+[common,visible,...built.aliases,built.render(built.members)].join("\n")+endFence
  const entries=[]
  if(extra.aliases.length)entries.push({
    name:typePrefix+"@types",order:4999,interpolate:false,
    replacement:"Updated types:",text:"\x60\x60\x60ts\n"+extra.aliases.join("\n")+endFence
  })
  for(const [i,pair] of more.entries())entries.push({
    name:typePrefix+pair[0].name,order:4999,interpolate:false,
    replacement:"Updated signature:",
    text:"\x60\x60\x60ts\n"+extra.render([extra.members[i]])+endFence
  })
  const extraNames=more.map(([x])=>"|"+JSON.stringify(x.name)).join("")
  const active=activeSdk+extraNames+";"+(hint?formatRule:"")
  return {guide:shared,entries,active}
}

// On the exact host layout, build the final sections straight from the two
// maps. The flat fallback has different aliases and is never sent as well.
function packedSdk(sdk,sections,r,order={},exporting=false) {
  const text=sdk.text, split=text.indexOf("\n\n"+sdkOpening)
  const prefix="\n\n"+sdkOpening+sdkPrelude+"\n\ninterface ToolArgsMap {\n"
  const middle="\n}\n\ninterface ToolOutputMap {\n", end="\n}"+sdkFooter+endFence
  if(split<=0 || !text.startsWith(prefix,split) || !text.endsWith(end) ||
     text.indexOf(sdkOpening)!==text.lastIndexOf(sdkOpening)) return
  const from=split+prefix.length, sep=text.indexOf(middle,from)
  if(sep<0) return
  const selected=new Set(r?.tools)
  const args=orderedRows(sdkRows(text.slice(from,sep).replace(opaqueExpand,typedExpand)),selected,order)
  if(!args?.length || args.length>256)return
  const out=orderedRows(sdkRows(text.slice(sep+middle.length,-end.length)),selected,order)
  if(args.length!==out?.length)return
  const names=new Set(args.map(x=>x.name))
  if(names.size!==args.length)return
  const pairs=[]
  let hint=false
  for(let i=0;i<args.length;i++) {
    const a=args[i],b=out[i]
    if(a.key!==b.key || a.name.length>256 || a.name==="__proto__" ||
       r && !fixed.has(a.name) && !selected.has(a.name) &&
         !(r.plan.visible?.has(a.name) && (resources.has(a.name) || systemName.test(a.name))) ||
       /[\x60]{3}|\r/.test(a.line+b.line))return
    if(exporting && selected.has(a.name) && exportHint(a.line)!==a.line)hint=true
    pairs.push([a,b])
  }
  const result=splitTypes(text.slice(0,split),sdkPrelude+sdkFooter+"\n\n",pairs,sections,hint)
  if(!result)return
  const current=sdkIndex(result.active,sdkBase(result.guide))
  if(current?.length===pairs.length && current.every(x=>names.has(x.name)))return result
}

function stableSdk(guide,text) {
  const original=[guide,text]
  if(/\bRouterFixed(?:Args|Results)\b/.test(text)) return original
  const startMaps=text.indexOf("interface ToolArgsMap {\n")
  const header=text.slice(sdkOpening.length,startMaps)
  // Only the rc.5 host prelude, never an optional type or a tool description.
  if(!text.startsWith(sdkOpening) || startMaps<0 || !header.startsWith("type JsonValue = ") ||
     !header.endsWith("  [K in ToolName]: (args: ToolArgsMap[K]) => Promise<ToolOutputMap[K]>;\n}\n\n") ||
     /\b(?:interface|Args\d+|Result\d+)\b|\/\*|```/.test(header)) return original
  const definitions=[]
  let keys
  for(const [type,alias] of [["ToolArgsMap","RouterFixedArgs"],["ToolOutputMap","RouterFixedResults"]]) {
    const marker="\ninterface "+type+" {\n"
    const start=text.indexOf(marker), from=start+marker.length, end=text.indexOf("\n}",from)
    if(start<0 || start!==text.lastIndexOf(marker) || end<0) return original
    const body=text.slice(from,end), taken=[], names=[], members=[]
    const rows=sdkRows(body)
    if(!rows) return original
    for(const {name,key,line} of rows) {
      if(!fixed.has(name)) members.push(line)
      else {
        if(/\b(?:Args\d+|Result\d+|ToolArgsMap|ToolOutputMap)\b/.test(line)) return original
        names.push(name);taken.push(line)
        if(key!==name || members.length) return original
      }
    }
    if(!taken.length || new Set(names).size!==names.length || keys && !isDeepStrictEqual(keys,names)) return original
    keys=names
    definitions.push("interface "+alias+" {\n"+taken.join("\n")+"\n}")
    text=text.slice(0,start)+"\ninterface "+type+" extends "+alias+" {\n"+members.join("\n")+text.slice(end)
  }
  if(original[1].length-text.length<512) return original
  text=sdkOpening+"// Fixed bindings: "+keys.join(" ")+"\n"+text.slice(startMaps)
  if(keys.includes("skill")) guide+="\n\n"+skillRule
  return [guide+"\n\nFixed types for the bindings listed in the current SDK. Each new pair of maps replaces the preceding pair. Use only current bindings:\n```ts\n"+header+definitions.join("\n\n")+"\n```",text]
}

function canSplit(sdk) {
  return sdk?.order===5000 && sdk.interpolate===false && !sdk.required && !sdk.retire &&
    !sdk.replacement && sdk.text?.startsWith("## Writing code for run_code\n") && sdk.text.endsWith(endFence)
}

// Each admission includes every currently active signature. On a normal
// append DSH sends the changes. On a rebuild all current sections return.
function incrementalPresentation(a,ptc,pack,r) {
  if(!Array.isArray(a?.sections) || a.sections.some(s=>s.complete)) return a
  const sections=[...a.sections]
  if(!sections.some(s=>s.name===guideName)) {
    const i=sections.findIndex(s=>s.name==="tools:sdk")
    const sdk=sections[i]
    const split=sdk?.text?.indexOf("\n\n"+sdkOpening)??-1
    const all=!!(r?.allTypes && !r.skip && !r.expanded && r.estimateMode==="ptc")
    if((ptc || all) && split>0 && canSplit(sdk) &&
      ((sdk.text.includes("\ninterface ToolArgsMap {\n") && sdk.text.includes("\ninterface ToolOutputMap {\n")) ||
       (sdk.text.includes(signatureHeading) && sdkIndex(sdk.text.slice(split+2))?.length))) {
      const before=sdk.text.slice(0,split)
      const packed=all ? packedSdk(sdk,sections) : pack.result
      const [guide,text]=packed?[packed.guide,packed.active]:stableSdk(before,sdk.text.slice(split+2))
      const parts=[{name:guideName,order:4999,interpolate:false,text:guide},...(packed?.entries??[]),
        {...sdk,text,...(packed?{replacement:"Current:"}:{})}]
      const joined=parts.map(p=>p.text).join("\n\n")
      // Do not turn an unfiltered request into a more expensive one.
      const delta=packed && r.sdkDelta!=null ? costDelta(r,m=>m.system(sdk.text),m=>m.system(joined)) : null
      if(!all || packed && joined.length<sdk.text.length && (delta==null || delta>0)) {
        sections.splice(i,1,...parts)
        if(r && guide.includes(skillRule)) r.skillGuide=true
        if(packed)r.sdkDelta=delta==null || all ? delta : r.sdkDelta+delta
      }
    }
    if(!sections.some(s=>s.name===guideName))
      sections.push({name:guideName,order:4999,retire:true,text:"The previous run_code guide no longer applies."})
  }
  // DSH ignores retirement unless that section was actually admitted.
  if(!sections.some(s=>s.name===evidenceName)) sections.push({
    name:evidenceName,order:evidenceOrder,retire:true,text:"The previous lookup reminder no longer applies."
  })
  return {...a,sections}
}

// Scan each list at most once per assembly, stopping at the first match.
// A local name like foo_bar_read belongs to both foo and foo_bar. MCP
// server names are case-sensitive, unlike ordinary tool prefixes.
function pluginMatcher(names,mcpPrefix) {
  const seen=new Set(), rest=names[Symbol.iterator]()
  return slug=>{
    if(seen.has(slug)) return true
    for(let item=rest.next();!item.done;item=rest.next()) {
      const name=item.value, server=serverOf(name)
      if(server) seen.add(server)
      if(!server || mcpPrefix) {
        const key=name.toLowerCase()
        for(let i=key.indexOf("_");i>=0;i=key.indexOf("_",i+1)) seen.add(key.slice(0,i))
      }
      if(seen.has(slug)) return true
    }
    return false
  }
}

// Only remove optional, attributable add-on guidance. Host policy and unknown
// system sections stay intact. DSH re-introduces required runtime contexts.
export function routePresentation(a,r,bundles=[],pack) {
  if (!r?.plan?.active || !Array.isArray(a?.contexts) || !Array.isArray(a?.sections)) return a
  const plugins=new Set(["dsh-image-gen","genui"])
  const domains=new Set(r.domain?.split("+"))
  let visible,hidden,mcpPrefix=false
  for (const id of bundles) {
    if(typeof id!=="string" || id.startsWith("@deepseek-ai/")) continue
    const slug=id.split("/").pop().toLowerCase()
    mcpPrefix ||= slug.includes("mcp")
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
    visible??=pluginMatcher(r.tools,mcpPrefix)
    if(visible(slug)) return false
    hidden??=pluginMatcher(r.plan.deny,mcpPrefix)
    if(hidden(slug)) return true
    const tag=primaryDomain(group)
    return !!tag && !!r.domain && !domains.has("dsh-plugin") && !domains.has(tag)
  }
  const contexts=a.contexts.filter(x=>!optional(x))
  let sdkDelta=0
  const sections=a.sections.map(x=>{
    if(x.name==="tools:sdk" && r.estimateMode==="ptc" && !x.required && !x.complete && !x.retire) {
      const exporting=r.exporting && ["spreadsheet","document","slides","pdf"].some(id=>domains.has(id))
      const order={prior:r.sdkOrder,previous:r.previousOrder}
      if(pack && canSplit(x) && !a.sections.some(s=>s.complete || s.name===guideName)) {
        const direct={...order}
        pack.result=packedSdk(x,a.sections,r,direct,exporting)
        if(pack.result) {
          if(direct.names) r.sdkOrder=direct.names
          return x
        }
      }
      const text=compactSdk(x.text,r.tools,exporting,order)
      if(order.names) r.sdkOrder=order.names
      if(text===x.text) return x
      // An extra argument hint has a cost, even if nothing was deduplicated.
      sdkDelta=costDelta(r,m=>m.system(x.text),m=>m.system(text))
      return {...x,text}
    }
    if (optional(x)) return {...x,text:""}
    if (x.name!=="mcp-resource-servers" || !r.plan.servers.size || domains.has("dsh-plugin")) return x
    // rc.4 exposes resource servers as a JSON array at the end of this section.
    const match=/(\[[^\n]*\])\.$/.exec(x.text)
    if(!match) return x
    let names
    try {names=JSON.parse(match[1])} catch {return x}
    if (!Array.isArray(names) || names.some(n=>typeof n!=="string")) return x
    const kept=names.filter(n=>r.plan.servers.has(n))
    if (kept.length===names.length || x.required || x.complete || x.retire) return x
    if (!kept.length) return {...x,text:""}
    return {...x,text:x.text.slice(0,match.index)+JSON.stringify(kept)+"."}
  })
  r.omittedSections=a.contexts.length-contexts.length+sections.filter((x,i)=>x!==a.sections[i] && x.name!=="tools:sdk").length
  r.sectionEstimate=estimate(r,m=>sections.reduce((sum,x,i)=>x===a.sections[i] || x.name==="tools:sdk" ? sum :
    sum+m.system(a.sections[i].text)-m.system(x.text),0))
  // Keep the hint after the SDK. It never grants access or triggers a call.
  // An unchanged hint is not re-admitted by the host. If a previously
  // missed read is now an input to an export, identify that dependency.
  const source=r.exporting && r.missedRead && r.tools.includes(r.missedRead) ? r.missedRead : null
  const hint=r.gap && source
    ? "A required lookup lacks a confirmed result. Before exporting, check for a successful "+source+" result for the original request. A different lookup cannot verify it. If still missing and permitted, use that read first. If unavailable, report the gap and stop. Never repeat an export."
    : r.gap ? "The preceding lookup lacks a confirmed result. Do not calculate or export using the prior assistant’s unsupported answer. If permitted, check the original source with a read-only tool first. If verification is unavailable, explicitly report the missing fact. Do not repeat writes." : ""
  if(hint && !sections.some(x=>x.name===evidenceName || x.complete)) {
    sections.push({name:evidenceName,order:evidenceOrder,text:hint})
    if(r.sectionEstimate!=null) {
      const cost=estimate(r,m=>m.system(hint))
      r.sectionEstimate=cost==null ? null : r.sectionEstimate-cost
    }
  }
  r.sdkDelta=sdkDelta
  return {...a,contexts,sections}
}

function previousCatalog(session) {
  if (!session?.surface?.nodes) return
  const visible=session.surface.nodes
  for (let i=visible.length-1;i>=0;i--) {
    const e=session.eventAt(visible[i])
    if (e?.type==="user/message" && e.data.source?.kind==="skill-catalog") return intactMessage(session,e)?e.data:null
  }
}
// rc.5 switches between two stock wrappers even when the visible list
// is identical. Ignore only the exact stock transition, never custom guidance.
const catalogIntro="A skill is a reusable set of task-specific instructions. The following skills are available in this session:"
const catalogUpdate="The available skill catalog changed. This complete catalog replaces every earlier available-skills list in this session:"
const initialRule="If the user names a skill, or the task clearly matches a skill's description, call the `skill` tool with the exact skill name before taking task actions. Load all applicable skills, then follow their full instructions. This catalog contains summaries only; do not infer or follow a skill's instructions until it has been loaded."
const updateRule="Use only names in this replacement catalog. If the user names a listed skill, or the task clearly matches its description, call the `skill` tool with the exact name before acting."
function sameCatalogContent(before,after) {
  if(isDeepStrictEqual(before,after)) return true
  if(before?.length!==1 || typeof before[0]?.text!=="string" || before[0].type!=="text") return false
  const text=before[0].text
  const intro=text.includes("\n<available_skills>\n</available_skills>\n")
    ? "No skills selected. Answer directly if the task needs no tools." : catalogIntro
  if(!text.startsWith("<system-reminder>\n"+intro+"\n\n<available_skills>\n") ||
      !text.includes("\n</available_skills>\n\n"+initialRule+"\n")) return false
  const updated=text.replace(intro,catalogUpdate).replace("\n"+initialRule+"\n","\n"+updateRule+"\n")
  return isDeepStrictEqual([{...before[0],text:updated}],after)
}
// The marker follows the actual visible catalog, not the session or a name.
// A restored branch with new objects simply rebuilds its shortlist.
const activeMenus=new WeakMap()
const shortSummary=e=>!/[-_.]guide$/i.test(e.name) && e.description.length<=120
export function routeCatalog(decision,r,messages,step) {
  r.menuCommit=null
  r.skillEstimate=0
  if (decision?.kind!=="enter" || r.expanded) return decision
  const session=r.agent.session
  const source=decision.messages?.find(m=>m.source?.kind==="skill-catalog" && m.source.form==="catalog")?.source
  if(source) {
    const rows=source.incomplete?[]:source.entries??[]
    if(!r.catalog || r.catalog.length!==rows.length || rows.some((e,i)=>e.name!==r.catalog[i].name || e.description!==r.catalog[i].description))
      r.catalog=rows.map(({name,description})=>({name,description}))
  }
  const prior=source ? previousCatalog(session) : null
  // Revalidate both the visible metadata and the host's surrounding rules.
  function matchesPrior(names) {
    const check=filterCatalogDecision(decision,messages,"chat",names,null,false,r.catalog)
    const rebuilt=check!==decision && check.messages.find(m=>m.source?.kind==="skill-catalog")
    if(!rebuilt || !isDeepStrictEqual(prior.source.entries,rebuilt.source.entries) ||
       !sameCatalogContent(prior.content,rebuilt.content)) return false
    return true
  }
  function retainPrior(names) {
    if(!matchesPrior(names)) return
    r.visibleSkills=new Set(names)
    return {...decision,messages:decision.messages.filter(m=>m.source!==source)}
  }
  // A text-only interlude doesn't need to revoke a still-valid shortlist
  // already in history. Rebuild from today's registry and compare all flags.
  if((r.domain==="chat" || r.domain==="targeted") && !r.skills.length &&
      prior?.source?.routerTotal!=null && !prior.source.incomplete && prior.source.form==="catalog") {
    const kept=retainPrior(prior.source.entries.map(e=>e.name))
    if(kept) {
      if(r.domain==="chat" && r.menuReceipt!=null && prior.source.entries.length===1)
        activeMenus.set(prior.source,r.menuReceipt)
      return kept
    }
  }
  let next=filterCatalogDecision(decision,messages,r.domain,r.skills,null,!!(r.plan?.selected.length || r.plan?.presentOnly),r.catalog)
  if (next===decision) {
    if(source) r.visibleSkills=new Set(r.catalog.map(e=>e.name))
    return decision
  }
  let cat=next.messages.find(m=>m.source?.kind==="skill-catalog" && m.source.form==="catalog")
  // An explicit continuing conversation can otherwise start with an empty
  // list and then resend replacement instructions at every topic switch.
  // Preserve DSH's small initial directory only if two such switches would
  // already cost as much. Neither tool visibility nor large catalogs change.
  if(r.continuing && !prior && !cat.source.entries.length && source.entries.length) {
    const original=decision.messages.find(m=>m.source===source)
    const full=estimate(r,m=>m.message(original)), empty=estimate(r,m=>m.message(cat))
    // A complete directory suppresses future DSH catalog events. If it
    // contains a matching companion guide, keep task-specific admission
    // available instead. Explicit requests still see both entries.
    if(full!=null && empty!=null && full<=3*empty &&
       distinctGuides(source.entries,"",[]).length===source.entries.length) {
      r.visibleSkills=new Set(source.entries.map(e=>e.name))
      return decision
    }
  }
  r.visibleSkills=new Set(cat.source.entries.map(e=>e.name))
  r.skills=cat.source.entries.map(e=>e.name).filter(n=>n!=="dsh-doc" && n!=="find-skills")
  // A calculation or text interlude after a confirmed read can span topics.
  // Reuse only summaries actually admitted on this branch. The active list
  // is presentation-only. Keep r.skills and all tool permissions task-local.
  let anchor=r.reuse ? r.menuReceipt : prior && activeMenus.get(prior.source)
  // Consecutive PTC lookups can switch topics without an intervening chat
  // turn. Seed the same shortlist only from a verified lookup and a single
  // unchanged skill still in view. The merge below rechecks both catalogs.
  if(anchor==null && step===1 && r.estimateMode==="ptc" && r.pinnedSkill && r.mayCheck &&
     r.plan?.target && r.tools.length===1 && r.tools[0]===r.plan.target &&
     !r.gap && !r.extra.size && !r.strictMenu && !r.exporting && r.menuReceipt!=null &&
     r.skills.length===1 && primaryDomain(r.skills[0])===r.domain && r.menuSkill && r.menuSkill!==r.skills[0] &&
     prior?.source?.entries?.length===1 && prior.source.entries[0].name===r.menuSkill &&
     visibleLoad(session,r.menuSkill)) anchor=r.menuReceipt
  const warm=prior && anchor!=null && session?.surface?.nodes?.includes(anchor) &&
    intactMessage(session,session.eventAt(anchor))
  // Unchanged single-skill reads need no second parse of the full catalog.
  if(prior?.source?.routerTotal!=null && !prior.source.incomplete && prior.source.form===cat.source.form &&
     isDeepStrictEqual(prior.source.entries,cat.source.entries) && sameCatalogContent(prior.content,cat.content)) {
    if(warm && r.reuse && prior.source.routerTotal===source.entries.length && !r.extra?.size)
      activeMenus.set(prior.source,anchor)
    return {...next,messages:next.messages.filter(m=>m!==cat)}
  }
  // A still-visible catalog may include the source and the sheet skill.
  // Keep those summaries on a return read only if every entry is unchanged.
  if(!warm && r.returnRead && r.plan?.target && !r.gap && !r.extra.size &&
     prior?.source?.routerTotal===source.entries.length && !prior.source.incomplete &&
     prior.source.form==="catalog" && r.skills.length===1 &&
     prior.source.entries.length>cat.source.entries.length && prior.source.entries.length<=5 &&
     prior.source.entries.every(shortSummary)) {
    const names=prior.source.entries.map(e=>e.name)
    if(cat.source.entries.every(e=>names.includes(e.name)) && visibleLoad(session,r.skills[0])) {
      const kept=retainPrior(names)
      if(kept) return kept
    }
  }
  if(warm && prior.source.routerTotal===source.entries.length && !prior.source.incomplete &&
     prior.source.form==="catalog" && r.skills.length &&
     (r.reuse || r.plan?.target || r.sheetExport || r.existingFile ||
      (r.estimateMode==="ptc" || r.plan?.stable) && !r.gap && !r.extra.size &&
      cat.source.entries.every(e=>prior.source.entries.some(old=>old.name===e.name)))) {
    const old=prior.source.entries
    const names=old.map(e=>e.name)
    const merged=new Set([...names,...r.visibleSkills])
    // A newly requested tool doesn't invalidate an unchanged skill subset.
    // Never merge a new skill into an expanded step or skip revalidation.
    if((!r.extra?.size || merged.size===names.length) &&
       names.length && merged.size<=5 && merged.size<source.entries.length &&
       old.every(shortSummary) && cat.source.entries.every(shortSummary) &&
       matchesPrior(names)) {
      if(merged.size===names.length) {
        activeMenus.set(prior.source,anchor)
        r.visibleSkills=merged
        return {...decision,messages:decision.messages.filter(m=>m.source!==source)}
      }
      const combined=filterCatalogDecision(decision,messages,"chat",[...merged],null,false,r.catalog)
      const view=combined!==decision && combined.messages.find(m=>m.source?.kind==="skill-catalog")
      if(view && view.source.entries.length===merged.size && view.source.entries.every(e=>merged.has(e.name)) &&
         view.content[0].text.length<=2*cat.content[0].text.length) {
        activeMenus.set(view.source,anchor)
        // SessionStore clones a proposed message on commit. Transfer only
        // this step's receipt marker, never a catalog or instruction body.
        if(view.id && Number.isSafeInteger(step)) r.menuCommit={id:view.id,step,anchor}
        r.visibleSkills=merged
        next=combined
        cat=view
      }
    }
  }
  // A follow-up read or handoff of an existing file can still use its
  // two-skill directory. Revalidate both entries. No tool is carried here.
  if(((r.narrowFollow && r.plan?.target) || r.existingFile) && !r.extra.size && r.skills.length===1 &&
     prior?.source?.routerTotal!=null && prior.source.form==="catalog" && !prior.source.incomplete &&
     prior.source.routerStep?.domain?.split("+").includes(r.domain) &&
     prior.source.entries.length===cat.source.entries.length+1) {
    const names=prior.source.entries.map(e=>e.name)
    if(cat.source.entries.every(e=>names.includes(e.name))) {
      const kept=retainPrior(names)
      if(kept) return kept
    }
  }
  // An unchanged catalog returned above was never re-emitted. Count only new text.
  const original=decision.messages.find(m=>m.source===source)
  r.skillEstimate=costDelta(r,m=>m.message(original),m=>m.message(cat))
  cat.source.routerStep=counts(r)
  return next
}

function counts(r) {
  const tools=r.toolEstimate==null || r.sdkDelta===null ? null : r.toolEstimate+(r.sdkDelta??0)
  const parts=[tools,r.sectionEstimate,r.skillEstimate]
  const stats={removed:r.removed,domain:r.domain,mcp:r.mcp,sections:r.omittedSections}
  if(r.catalog?.length) stats.catalogSize=r.catalog.length
  if(r.meter && !r.skip && parts.every(Number.isSafeInteger)) {
    const net=parts.reduce((a,b)=>a+b,0)
    if(!Number.isSafeInteger(net)) return stats
    if(net<0) stats.estimatedAdded=-net
    else stats.estimatedSaved=net
    if(r.estimateMode && tools>=0 && r.skillEstimate>=0 && (tools || r.skillEstimate)) stats.basis={mode:r.estimateMode,tools,skills:r.skillEstimate}
  }
  return stats
}


// Only use names from this agent's visible registry and the catalog emitted by
// DSH. Do not replay calls, inspect tool output or persist request arguments.
function extend(r,query,kind="any",hit) {
  if(!r || r.skip || r.expanded || r.restate || typeof query!=="string") return null
  const raw=query.trim(), q=raw.toLowerCase()
  if(!q || q.length>160 || /[\r\n]/.test(q)) return null
  const {agent}=r, tools=agent.ctx.tools, root=tools.getAll(agent)
  const rows=root.length===1 && root[0].name==="run_code" ? tools.registrations.getAll(agent) : root
  const pool=kind==="skill" ? [] : rows
  const skills=kind==="tool" ? [] : r.catalog??[]
  const direct=kind==="skill" ? undefined : namedEntry(pool,raw)
  if(direct===null || direct && direct.name!==raw && r.plan?.precise && !r.plan.visible.has(direct.name)) return null
  let names=direct ? [direct.name] : []
  let ids=skills.filter(e=>e.name.toLowerCase()===q).map(e=>e.name)
  // The host does not resend an unchanged directory on every turn.
  // Consult only its last visible, complete catalog for an exact name.
  if(hit && !names.length && !ids.length && !r.catalog && !q.startsWith("mcp__")) {
    const source=previousCatalog(agent.session)?.source
    if(source?.form==="catalog" && source.incomplete!==true && Array.isArray(source.entries)) {
      const entry=source.entries.find(e=>e.name?.toLowerCase()===q)
      if(entry) {hit.skill=entry.name;return 0}
    }
  }
  let domain=null
  if (!names.length && !ids.length && kind==="any") {
    const msg=[{role:"user",source:{kind:"user"},content:[{type:"text",text:raw}]}]
    const {text,domain:requested}=requestRoute(msg)
    if(!text || requested==="chat") return null
    const service=text===q ? namedService(pool,raw) : undefined
    if(service===null || !service && bindingId(raw) ||
       service && r.plan?.precise && serverOf(service[0])!==raw) return null
    domain=service ? null : requested
    const probe=commandText(msg[0],text)
    const commands=commandNames(probe)
    if(r.plan?.precise && commands?.some(name=>!pool.some(t=>t.name===name || facts(t).server===name))) return null
    const plan=service ? {selected:service} : toolPlan(pool,domain,probe)
    if(plan.precise && !plan.selected.length) return null
    // Resolve a repeated, unambiguous read just as we did on admission.
    // Never widen a search into a send/write merely because it was requested twice.
    if(hit && r.plan?.target && r.read && domain===r.domain && readIntent(domain,text,r.estimateMode==="ptc",raw)===r.read) {
      const focused={selected:plan.selected.slice(),deny:new Set()}
      focusRead(focused,r,pool)
      if(focused.target===r.plan.target) {
        plan.selected=focused.selected
        hit.tool=focused.target
      }
    }
    names=plan.selected
    // Reapply the same companion-guide rule for an already visible lookup.
    // An exact skill request above still bypasses this shortcut.
    const selected=hit?.tool && skills.length ? skillsFor(domain,skills,text,r.skills,true) : null
    ids=selected ? selected.map(e=>e.name) : [...indexMatches(skills,domain,text).matched]
  }
  if(!ids.length && !names.length) return null
  if(hit && r.declared && names.length) {
    const wanted=new Set(names)
    if(pool.some(t=>wanted.has(t.name) && (!r.plan || r.plan.visible.has(t.name)) && !r.declared.has(t)))
      hit.later=true
  }
  if(hit && !domain) {
    if(names.length===1 && (!r.plan || r.plan.visible.has(names[0]))) hit.tool=names[0]
    else if(!names.length && ids.length===1 && r.visibleSkills?.has(ids[0])) hit.skill=ids[0]
  }
  let count=0
  for(const name of names) if(r.plan && !r.plan.visible.has(name)) {
    if(!r.extra.has(name)) {r.extra.add(name);count++}
    else if(hit) hit.pending=true
  }
  for(const name of ids) if(!r.visibleSkills?.has(name)) {
    if(!r.skills.includes(name)) {r.skills.push(name);count++}
    else if(hit) hit.pending=true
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
    if(r.plan && !r.plan.visible.has(d.name)) extend(r,d.name,"tool")
    return
  }
  const args=typeof d.arguments==="string" ? JSON.parse(d.arguments) : d.arguments
  if(d.name==="skill") {extend(r,args?.name,"skill");return}
  if(typeof args?.code!=="string") return
  // Only directly invoked bindings. The program is never evaluated here.
  for(const m of args.code.slice(0,32000).matchAll(/(?:^|[;\n])\s*(?:(?:(?:let|const|var)\s+)?[\w$]+\s*=\s*|inspect\(\s*|return\s+)?await\s+tools(?:\.([\w$]+)|\[['"]([\w.-]+)['"]\])\s*\(/g)) {
    const name=m[1]??m[2]
    if(r.plan && !r.plan.visible.has(name)) extend(r,name,"tool")
  }
}

// A PTC program can inspect skill.content instead of the rendered object.
// Require the complete instruction block in model-visible output in that case.
// Inspect only matching tool events, never retain instructions between calls.
function skillBody(text,name) {
  const open="<skill_instructions>\n", close="\n</skill_instructions>\n</skill_content>"
  if(typeof text!=="string" || !text.startsWith('<skill_content name="'+name+'">') ||
     !text.includes(open) || !text.trimEnd().endsWith(close)) return
  return text.slice(text.indexOf(open)+open.length,text.lastIndexOf(close)).trim()
}
function shownSkill(name,result,dispatch) {
  const blocks=result?.message?.content
  if(!Array.isArray(blocks)) return false
  if(!dispatch) return blocks.some(b=>b.type==="text" && skillBody(b.text,name))
  const logged=dispatch?.content?.find(b=>b.type==="text" && skillBody(b.text,name))?.text
  if(!logged) return false
  const body=skillBody(logged,name)
  // Several inspect() calls can share a single result. Require a whole,
  // exact rendered block, not a substring of the skill body.
  return blocks.some(b=>b.type==="text" && typeof b.text==="string" &&
    (b.text.trim()===body || ("\n"+b.text+"\n").includes("\n"+logged.trimEnd()+"\n")))
}
// A DSH surface contains messages, not the tool/call or ptc-dispatch log.
// A projected or replaced receipt cannot certify the original operation.
function intactMessage(session,event) {
  if(!event) return false
  if(!session.deriveEventMessage) return true
  try {
    const message=event.type==="user/message" ? event.data : event.data.message
    const visible=session.deriveEventMessage(event)
    return !!visible && (visible===message || isDeepStrictEqual(visible,message))
  } catch {return false}
}

function hasOutput(blocks,ptc,ignore,receipt) {
  if(!Array.isArray(blocks)) return false
  let shown=false
  for(const b of blocks) {
    if(b?.type==="image") {if(!receipt) shown=true;continue}
    if(b?.type!=="text" || typeof b.text!=="string") return false
    let text=b.text.trim()
    if(text.includes("[... tool result middle pruned ...]")) return false
    if(ptc) {
      // rc.5 may emit sandbox status *instead* of its no-output placeholder.
      if(text==="(run_code completed with no output)" || text.startsWith("Program completed. Output was truncated;") ||
         /(?:^|\n)The \S+ file sandbox denied an operation\./.test(text)) return false
      if(text==="File sandbox enforcement is partial on this host.") continue
      if(ignore) for(const skill of ignore) text=text.replaceAll(skill,"").trim()
    }
    if(text && (!receipt || ("\n"+text+"\n").includes("\n"+receipt+"\n"))) shown=true
  }
  return shown
}

function receiptCall(session,nodes,index) {
  const result=session.eventAt(nodes[index]), d=result?.data, ref=result?.sourceEventSeqs
  if(result?.type!=="tool/result" || result.surfaceOp!=="append" || !Array.isArray(ref) || ref.length!==1 ||
     !Number.isSafeInteger(ref[0]) || ref[0]<0 || ref[0]>=result.seq ||
     !Number.isSafeInteger(d?.turn) || !Number.isSafeInteger(d.step) || d.error || d.isError ||
     d.message?.isError || d.message?.source?.kind!=="tool" || !intactMessage(session,result)) return
  const call=session.eventAt(ref[0]), c=call?.data, id=d.message.toolCallId
  if(call?.type!=="tool/call" || !id || d.message.source.callId!==id || c?.callId!==id ||
     c.turn!==d.turn || c.step!==d.step || c.error || c.isError ||
     !hasOutput(d.message.content,c.name==="run_code")) return
  // Parallel calls share one assistant message. Only their result messages
  // may intervene. Never search another step for the same short call ID.
  for(let j=index-1;j>=0 && j>=index-480;j--) {
    const e=session.eventAt(nodes[j]), a=e?.data
    if(a?.turn!==d.turn || a.step!==d.step || e.surfaceOp!=="append") return
    if(e.type==="tool/result") continue
    if(e.type!=="assistant/message" || e.seq>=call.seq || a.interrupted ||
       a.message?.source?.kind!=="model" || !intactMessage(session,e)) return
    const blocks=a.message.content?.filter(b=>b.type==="tool-call" && b.id===id)
    if(blocks?.length===1 && blocks[0].name===c.name && blocks[0].arguments===c.arguments)
      return {call,result,assistant:j}
    return
  }
}

// Dispatches can settle out of order. Restrict the scan to this result's
// cited program, and reject an unfinished subcall or a crossed step boundary.
function programCalls(session,{call,result}) {
  if(call.data.name!=="run_code" || result.seq-call.seq>480) return
  const pending=new Map(), done=[]
  for(let seq=call.seq+1;seq<result.seq;seq++) {
    const e=session.eventAt(seq), d=e?.data
    if(!e || e.type==="step/start" || e.type==="turn/start" || e.type==="session/end-seed") return
    if((e.type!=="tool/ptc-dispatch" && e.type!=="tool/ptc-dispatch-start") || d?.rootCallId!==call.data.callId) continue
    if(d.parentCallId!=null && d.parentCallId!==d.rootCallId) continue
    if(e.type==="tool/ptc-dispatch-start") {
      if(!d.subCallId || pending.has(d.subCallId)) return
      pending.set(d.subCallId,d)
    } else {
      const start=pending.get(d.subCallId)
      if(start && (start.name!==d.name || !isDeepStrictEqual(start.arguments,d.arguments))) return
      pending.delete(d.subCallId)
      done.push(e)
    }
  }
  if(!pending.size)return done
}

function visibleProof(session,nodes,index,anchor,proof,exportName) {
  const binding=exportName??proof.binding
  if(index<=anchor || anchor<0 || !intactMessage(session,session.eventAt(nodes[anchor]))) return false
  const trace=receiptCall(session,nodes,index)
  if(!trace || trace.assistant<=anchor || trace.call.seq!==proof.call) return false
  if(proof.dispatch==null) return !binding || trace.call.data.name===binding
  const calls=programCalls(session,trace)
  const hit=calls?.find(e=>e.seq===proof.dispatch)?.data
  if(!hit || hit.isError || hit.error || binding && hit.name!==binding ||
     calls.some(e=>e.seq!==proof.dispatch && e.data.name===hit.name)) return false
  // A program can load a skill and run a lookup but inspect only the skill.
  // Its instructions alone cannot stand in for the missing business result.
  let instructions
  for(const {data:d} of calls) if(d.name==="skill" && Array.isArray(d.content)) {
    for(const b of d.content) {
      const body=b.type==="text" && skillBody(b.text,d.arguments?.name)
      if(body) (instructions??=new Set()).add(b.text.trim()).add(body)
    }
  }
  // A dispatch may succeed without exposing its receipt. Other inspect() calls
  // in the same program cannot stand in for it. A transformed or abbreviated
  // result leaves the original tools available for independent verification.
  if(!hasOutput(hit.content,true) || hit.content.some(b=>b.type!=="text")) return false
  const receipt=hit.content.map(b=>b.text).join("\n").trim()
  if(!receipt || calls.some(e=>e.seq!==proof.dispatch && hit.subCallId!=null && e.data.subCallId===hit.subCallId)) return false
  const shown=trace.result.data.message.content
  if(hasOutput(shown,true,instructions,receipt))return true
  // A single extracted value can be useful without confirming the whole
  // lookup. Neither prompt for a repeat nor promote it to a reusable receipt.
  if(!exportName && calls.length===1 && shown.length===1 && shown[0].type==="text") {
    const value=shown[0].text.trim()
    if(value && receipt.split(/[\s，,。；;：:=]+/u).includes(value))return null
  }
  return false
}

// true = complete matching load, false = insufficient evidence, undefined = unrelated.
function skillReceipt(session,nodes,index,name) {
  const trace=receiptCall(session,nodes,index)
  if(!trace) return false
  const ptc=trace.call.data.name==="run_code"
  const calls=ptc?programCalls(session,trace):[trace.call]
  if(!calls) return false
  let loaded
  for(const {data:d} of calls) {
    if(d.name!=="skill") continue
    let args
    try {args=typeof d.arguments==="string"?JSON.parse(d.arguments):d.arguments} catch {return false}
    if(args?.name!==name) continue
    if(loaded || d.isError || d.error || !shownSkill(name,trace.result.data,ptc?d:null)) return false
    loaded=true
  }
  return loaded
}

function visibleLoad(session,name) {
  const nodes=session.surface?.nodes
  if(!nodes || !/^[a-zA-Z0-9_.-]{1,96}$/.test(name)) return false
  let loaded,entry
  for(let i=nodes.length-1;i>=0 && i>=nodes.length-480;i--) {
    const e=session.eventAt(nodes[i]), d=e?.data
    if(!d) continue
    if(e.type==="user/message" && d.source?.kind==="skill-catalog") {
      const row=d.source.entries?.find(x=>x.name===name)
      if(!intactMessage(session,e) || !row || d.source.incomplete || row.invocation?.modelInvocable===false ||
        (entry && !isDeepStrictEqual(row,entry))) return false
      if(loaded) return true
      entry=row
    }
    if(loaded) continue
    if(e.type==="user/message" && d.source?.kind==="context-router-skill" && d.source.name===name) {
      if(!intactMessage(session,e) || d.content?.length!==1 || !hasOutput(d.content,false)) return false
      const text=d.content[0].text, start=text?.indexOf('<skill_content name="'+name+'">')
      if(!(start>=0) || !skillBody(text.slice(start),name)) return false
      loaded=true
      continue
    }
    if(e.type==="tool/result") {
      loaded=skillReceipt(session,nodes,i,name)
      if(loaded===false) return false
    }
  }
  return false
}

// A requested response format is not a second operation. Accept a short
// quoted acknowledgement, never a second instruction outside the quotes.
function handoffOnly(text) {
  const request=text.replace(/[，,；;。！!]\s*(?:成功后|完成后|交付后)?(?:请)?(?:只|仅)(?:需)?(?:回复|返回|输出)\s*(?:“[^”\r\n]{1,32}”|"[^"\r\n]{1,32}"|「[^」\r\n]{1,32}」)[。！.!]?$/u,"")
  const action=request.replace(/[，。！,;；\s]*(?:请)?(?:不要|不用|无需|别)重新(?:做|建|生成)[。！.!]?$/u,"")
  if(action===request) return false
  if(/^(?:现在|请|麻烦|只|直接|帮我|用|使用|调用|\s)*present\s*(?:工具)?\s*(?:交付|提供下载)(?:给我)?(?:刚才|刚刚|之前|上面)(?:生成)?的\s*(?:excel|xlsx)(?:文件|表格|工作簿)?(?:[，, ]*仅?一次)?$/u.test(action))return true
  return /^(?:现在|请|麻烦|只|直接|帮我|用|使用|调用|\s)*present\s*(?:工具)?\s*(?:把|将)?(?:刚才|刚刚|之前|已|刚|上面)(?:已|刚)?生成的?\s*(?:excel|xlsx)?\s*(?:文件|表格|工作簿)\s*(?:交付|提供下载)(?:给我)?(?:一次)?$/u.test(action)
}

// Check the current branch before reusing an export receipt. Do not infer file
// existence, data, schema or permissions from an earlier dispatch.
function priorExport(session,last,binding,turn,ptc) {
  // The last export request is authoritative, even if no tool was called.
  // A branch switch, pruning or a mode switch cancels this optional hint.
  if(!last || last.turn>=turn || turn-last.turn>8 || last.receipt==null ||
     last.call==null || ptc!==(last.dispatch!=null)) return false
  const nodes=session.surface?.nodes
  if(!nodes) return false
  const result=nodes.lastIndexOf(last.receipt)
  if(result<0 || result<nodes.length-240) return false
  return visibleProof(session,nodes,result,nodes.lastIndexOf(last.anchor,result),last,binding)
}

// Keep only the positions of the current export attempt after the turn.
// A later failure must not inherit the success of an earlier invocation.
function observeSheet(r,{type,data:d,seq}) {
  const sheet=r.sheet
  if(!sheet || !d || (d.turn!=null && d.turn!==r.turn)) return
  if(type==="tool/call" && d.name==="run_code" && d.callId && !d.error && !d.isError)
    sheet.programs.set(d.callId,seq)
  if(type==="tool/ptc-dispatch-start" && d.name===sheet.name) {
    sheet.pending=sheet.receipt=undefined
  }
  if((type==="tool/call" || type==="tool/ptc-dispatch") && d.name===sheet.name) {
    const ptc=type==="tool/ptc-dispatch"
    const id=ptc ? d.rootCallId : d.callId
    sheet.call=ptc ? sheet.programs.get(id) : seq
    sheet.dispatch=ptc ? seq : undefined
    sheet.receipt=undefined
    sheet.pending=id && sheet.call!=null && !d.error && !d.isError ? id : undefined
  }
  if(type==="tool/result") {
    const id=d.message?.source?.callId??d.message?.toolCallId
    sheet.programs.delete(id)
    if(!id || sheet.pending!==id) return
    sheet.pending=undefined
    if(d.message && !d.message.isError && !d.isError && !d.error) sheet.receipt=seq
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
  let restored
  let links=0
  for(let i=nodes.length-1;i>=0 && links<16;i--) {
    const e=session.eventAt(nodes[i])
    if(e?.type!=="user/message") continue
    const msg=e.data
    if(msg?.source?.kind!=="user") continue
    if(!intactMessage(session,e)) return null
    if(skip) {skip--;continue}
    if(followUp(msg)) continue
    const {domain,text,independent}=requestRoute([msg])
    const names=commandNames(commandText(msg,text))
    if(names && domain!=="chat") {
      if(names.some(n=>systemName.test(n))) return null
      restored={names,domain}
      break
    }
    if(!domain || domain==="chat") return null
    for(const id of domain.split("+")) domains.add(id)
    if(independent || !dependency(text,domain)) break
    if(earlierTurn(text)) skip=1
    links++
  }
  return !skip && (domains.size || restored) ?
    {domain:[...domains].join("+")||null,restored,precise:!!restored,tools:[],skills:[],extra:new Set()} : null
}

// rc.5 wraps both runtime exceptions and parser failures in the same error.
// Verify the cited source fails static parsing in both host modes. Never
// execute it, keep its contents or infer a safe retry from error text alone.
function parseFailure(session,seq,d) {
  if(d.error?.name!=="CodeRunFailedError" || d.error.code!=="CODE_RUN_FAILED" ||
     d.message?.isError!==true || d.message.content?.length!==1 ||
     typeof nodeModule.stripTypeScriptTypes!=="function")return false
  const [block]=d.message.content
  const match=block?.type==="text" && typeof block.text==="string" &&
    /^Error: code run failed \(exception\): ([^\r\n]+)\nFile sandbox: (?:read-only|workspace-write|danger-full-access)\.$/.exec(block.text)
  if(!match)return false
  try {
    const refs=session.eventAt(seq)?.sourceEventSeqs
    if(refs?.length!==1 || !Number.isSafeInteger(refs[0]) || refs[0]<0 || refs[0]>=seq)return false
    const call=session.eventAt(refs[0]), c=call?.data
    if(call?.type!=="tool/call" || c?.name!=="run_code" || c.turn!==d.turn || c.step!==d.step ||
       c.callId!==d.message.toolCallId || c.callId!==d.message.source?.callId ||
       typeof c.arguments!=="string" || c.arguments.length>4096)return false
    const args=JSON.parse(c.arguments)
    if(typeof args?.code!=="string" || args.code.length>2048 ||
       Object.keys(args).some(k=>k!=="code" && k!=="description"))return false
    let matched=false
    for(const source of [args.code,"async function __dsh_program__() {\n"+args.code+"\n}"]) {
      try {nodeModule.stripTypeScriptTypes(source);return false}
      catch(e) {
        if(!(e instanceof SyntaxError) || e.code!=="ERR_INVALID_TYPESCRIPT_SYNTAX")return false
        if(e.message===match[1])matched=true
      }
    }
    return matched
  } catch {return false}
}

// Track receipts only for an explicit read. A proposed tool call, a skill
// load or a successful unrelated run_code does not confirm a business result.
function observeLookup(r,{type,data:d,seq}) {
  if(!r.lookup || r.skip || r.expanded || !d) return
  if(d.turn!=null && d.turn!==r.turn) return
  if(type==="assistant/message" && d.turn===r.turn && d.message?.source?.kind==="model")
    r.answered=!d.interrupted && d.message.content?.some(b=>b.type==="text" && b.text?.trim()) && !d.message.content.some(b=>b.type==="tool-call")
  // Only assist a failed parse before any dispatch. Never enqueue another
  // step or assume that a failed program could not have performed a write.
  if(r.estimateMode==="ptc" && r.mayCheck && r.plan?.target && !r.repairUsed) {
    if(type==="approval/asked" || type==="approval/decided" || type==="tool/ptc-dispatch" || type==="tool/ptc-dispatch-start" ||
       type==="tool/call" && (d.name!=="run_code" || r.parseRoot || r.attempted || r.skillCall?.id!==d.callId)) r.noRepair=true
    if(type==="tool/call" && d.name==="run_code") r.parseRoot=d.callId
    if(type==="tool/result" && r.parseRoot && r.parseRoot===(d.message?.source?.callId??d.message?.toolCallId)) {
      r.parseRoot=null
      r.parseFailed=!r.noRepair && parseFailure(r.agent.session,seq,d)
    }
  }
  // Loading one skill only reads instructions. Require the whole call chain
  // before allowing the missing lookup check. Other attempts stay terminal.
  if(type==="approval/asked" || type==="approval/decided" ||
     type==="tool/ptc-dispatch-start" && d.name!=="skill") r.attempted=true
  if(type==="assistant/message") {
    const calls=d.message?.content?.filter(b=>b.type==="tool-call")
    if(calls?.length) {
      const call=calls[0]
      if(!r.mayCheck || r.skillCall || calls.length!==1 || !call.id || d.interrupted ||
         call.name!==(r.estimateMode==="ptc" ? "run_code" : "skill")) r.attempted=true
      else r.skillCall={id:call.id,name:call.name}
    }
  }
  if(type==="assistant/message" && r.answered) {
    r.blocked=d.message.content.some(b=>b.type==="text" &&
      /授权|权限|批准|确认后|请确认|隐私|拒绝|禁止|安全限制|无法协助|[?？]|permission|approval|not allowed|cannot comply|unauthorized/i.test(b.text))
  }
  const skill=r.skillCall
  if(type==="tool/call") {
    if(!skill || skill.started || d.callId!==skill.id || d.name!==skill.name) r.attempted=true
    else skill.started=true
  }
  if(type==="tool/ptc-dispatch") {
    if(!skill?.started || skill.done || skill.inner || skill.name!=="run_code" ||
       d.rootCallId!==skill.id || d.name!=="skill" || d.isError || d.error) r.attempted=true
    else skill.inner=true
  }
  const matches=()=>r.plan?.target ? d.name===r.plan.target :
    r.tools.includes(d.name) && r.plan && !r.plan.unsafe.has(d.name) &&
      !changesData.test(operation(d.name)) && !lifecycle.test(operation(d.name))
  if(type==="tool/call" && d.name==="run_code" && d.callId && !d.isError && !d.error)
    r.outer.set(d.callId,seq)
  // A retry can be interrupted before a dispatch outcome exists. Revoke
  // the prior receipt on start, even when the outer result is synthetic.
  if(type==="tool/ptc-dispatch-start" && matches()) {
    r.confirmed=false
    if(!d.subCallId || !r.outer.has(d.rootCallId)) r.incompleteRead=true
    else (r.openReads??=new Map()).set(d.subCallId,d.rootCallId)
  }
  if((type==="tool/call" || type==="tool/ptc-dispatch") && matches()) {
    // A second read can fail after the first succeeded. Track outstanding
    // roots separately, and never guess a parent for an unbound dispatch.
    const ptc=type==="tool/ptc-dispatch"
    const id=ptc ? d.rootCallId??d.parentCallId : d.callId
    if(ptc && r.openReads?.get(d.subCallId)===id) r.openReads?.delete(d.subCallId)
    r.confirmed=false
    r.reads++
    if(typeof id!=="string" || !id || d.isError || d.error ||
       ptc!==(r.estimateMode==="ptc") || (ptc && !r.outer.has(id))) r.incompleteRead=true
    else r.lookup.set(id,{binding:d.name,call:ptc?r.outer.get(id):seq,dispatch:ptc?seq:undefined})
  }
  if(type==="tool/result") {
    const id=d.message?.source?.callId??d.message?.toolCallId
    const ok=d.message && !d.message.isError && !d.error && !d.isError
    if(!skill?.started || skill.done || id!==skill.id || !ok ||
       (skill.name==="run_code" && !skill.inner)) r.attempted=true
    else skill.done=true
    r.outer.delete(id)
    const proof=r.lookup.get(id)
    if(proof) {
      r.lookup.delete(id)
      if(!ok) r.incompleteRead=true
      r.confirmed=!r.incompleteRead && !r.lookup.size && !r.openReads?.size
      if(r.confirmed && r.reads===1) {
        r.receipt=seq
        r.proof=proof
      }
    }
  }
}

function remember(r) {
  // Confirming a different fact on a linked read cannot validate an earlier
  // one. Keep a caution for one more dependent step, never for a new topic.
  const unverified=r.lookup && r.answered && !r.confirmed ? 1 : r.carryGap && r.answered ? 2 : 0
  const missedRead=unverified===1 && r.checkId && !r.attempted && !r.blocked ? r.checkedName :
    unverified===2 ? r.missedRead : null
  const single=r.confirmed && r.reads===1 && r.proof
  return {anchor:r.anchor,unverified,missedRead,receipt:single?r.receipt:null,proof:single||null,
    read:single && r.plan?.target && r.tools.length===1 ? r.read : null,
    domain:r.domain,sdkOrder:r.sdkOrder,precise:!!r.plan?.precise,
    tools:[...r.tools],skills:[...r.skills],extra:new Set(r.extra),exporting:r.exporting}
}

// An in-place rewind can keep the session object but change its visible tip.
// Only reuse the cache when its user message is still the latest visible one.
function currentTask(session,last) {
  if(!last || last.anchor==null) return
  const nodes=session.surface?.nodes
  if(!nodes) return
  for(let i=nodes.length-1;i>=0;i--) {
    const e=session.eventAt(nodes[i])
    if(e?.type!=="user/message" || e.data?.source?.kind!=="user") continue
    if(nodes[i]!==last.anchor || !intactMessage(session,e)) return
    if(last.proof) {
      const result=nodes.lastIndexOf(last.receipt)
      const shown=visibleProof(session,nodes,result,i,last.proof)
      if(!shown)return {...last,unverified:shown===null?last.unverified:1,receipt:null,read:null}
    }
    return last
  }
}

// Use only a new entry in the live, scoped DSH catalog. The host owns
// discovery, invocation flags and rendering. Never call a tool on the user's
// behalf, synthesize a user invocation, or cache a returned instruction.
async function admitSkill(r,decision,signal) {
  const {agent,plan,meter}=r
  // A single export may carry source skills from an earlier read.
  // Only the newly selected spreadsheet skill is eligible here.
  const sheet=r.filenameOnly && r.sheetExport && plan?.sheetTool && !r.missingFile
  const candidates=sheet ? r.skills.filter(n=>primaryDomain(n)==="spreadsheet") : r.skills
  if(!meter?.skillMessage || !signal || signal.aborted || r.extra.size || r.gap ||
     !r.pinnedSkill || (!sheet && (!r.mayCheck || !plan?.target)) || candidates.length!==1 ||
     !decision.messages.every(m=>["user","runtime-context","skill-catalog"].includes(m.source?.kind))) return
  const menu=decision.messages.find(m=>m.source.kind==="skill-catalog")?.source
  const name=candidates[0]
  if(!menu?.routerTotal || menu.incomplete || menu.form!=="catalog" || /[-_.]guide$/i.test(name) ||
     (!sheet && primaryDomain(name)!==r.domain) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) return
  const row=menu.entries.find(e=>e.name===name)
  if(!row || row.invocation?.modelInvocable===false || row.invocation?.userInvocable===false ||
     previousCatalog(agent.session)?.source.entries?.some(e=>e.name===name) ||
     visibleLoad(agent.session,name)) return
  // A catalog replacement can hide an older load. Never pre-admit again
  // across such a boundary; a normal model lookup remains available.
  const nodes=agent.session.surface?.nodes
  if(!nodes) return
  for(let i=nodes.length-1;i>=0 && i>=nodes.length-480;i--) {
    const e=agent.session.eventAt(nodes[i])
    if(e?.type==="user/message" && e.data?.source?.kind==="context-router-skill" && e.data.source.name===name) return
  }
  const registry=agent.ctx.get("skills"), wd=agent.ctx.get("workingDirectory")
  if(!registry?.get || !wd || wd.host(agent.session)!==undefined) return
  // Some providers do not honor cancellation. Bound both awaits by one
  // deadline and do not start a lookup after the working directory times out.
  const limit=AbortSignal.any([signal,AbortSignal.timeout(350)])
  let cancel
  const stopped=new Promise(resolve=>{cancel=()=>resolve(undefined)})
  limit.addEventListener("abort",cancel,{once:true})
  try {
    const cwd=await Promise.race([wd.ensure(agent,limit),stopped])
    if(limit.aborted) return
    const item=await Promise.race([registry.get(name,{cwd,scope:agent,signal:limit}),stopped])
    if(limit.aborted || item?.name!==name || item.description!==row.description ||
       item.invocation?.modelInvocable!==true || item.invocation.userInvocable!==true ||
       typeof item.content!=="string" || !item.content.trim() || item.content.length>6000 ||
       typeof item.provider!=="string" || !item.provider.trim()) return
    const base=item.resourceBase
    if(base!==undefined && (base?.kind!=="directory" || base.host!=null ||
       typeof base.path!=="string" || !base.path || /^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(base.path))) return
    return meter.skillMessage(item,!sheet && plan.visible.has(plan.target) ? plan.readField : undefined)
  } finally {limit.removeEventListener("abort",cancel)}
}

export function mountRouting(ctx,meter,auto) {
  const sessions=new Map(), previous=new WeakMap(), gaps=new WeakMap(), sheets=new WeakMap()
  const end=r=>{
    if(!r) return
    release(r)
    const session=r.session
    if(sessions.get(session)!==r) return
    if(r.sheet && !r.expanded && !r.skip && r.anchor!=null)
      sheets.set(session,{tool:r.sheet.name,anchor:r.anchor,call:r.sheet.call,dispatch:r.sheet.dispatch,receipt:r.sheet.receipt,turn:r.turn})
    else if(r.skip || r.expanded || r.exporting && !r.existingFile && !r.passive) sheets.delete(session)
    if(!r.expanded && !r.skip) {
      previous.set(session,remember(r))
      // Only receipt status, operation class and surface position survive.
      // A later independent success cannot clear a different missing read.
      if(r.lookup && r.read && r.answered && r.anchor!=null) {
        const list=(gaps.get(session)??[]).filter(x=>r.turn-x.turn<=8 &&
          !(r.confirmed && r.gap && x.domain===r.domain && x.read===r.read))
        if(!r.confirmed) list.push({domain:r.domain,read:r.read,turn:r.turn,anchor:r.anchor})
        gaps.set(session,list.slice(-8))
      }
    } else { previous.delete(session);gaps.delete(session) }
    sessions.delete(session)
  }
  const current=agent=>{
    const r=agent && sessions.get(agent.session)
    return r?.agent===agent ? r : undefined
  }
  ctx.tools.register({
    name:"context_router_expand",
    description:expandHelp,
    parameters:{type:"object",properties:{query:{type:"string",maxLength:160},full:{type:"boolean"}},additionalProperties:false},
    output:{schema:{type:"string"},render:(_,text)=>[{type:"text",text}]},
    async execute(args,exec){
      const r=current(exec.agent)
      if (!r || r.expanded || r.skip) return "No further routing filters to remove."
      if(r.restate) return "Use the provided details to answer directly. No external action was requested."
      if(args?.full===true && r.failed) {
        release(r);r.domain=null;r.expanded=true;r.tools=[];r.skills=[];r.extra.clear();previous.delete(exec.agent.session)
        return "Continue on the next step with all normally available capabilities."
      }
      if(typeof args?.query!=="string" || !args.query.trim() || args.query.length>160 || /[\r\n]/.test(args.query))
        return "Specify query with the missing tool, skill or capability on one line, up to 160 characters."
      const hit={}
      const count=extend(r,args.query,"any",hit)
      r.failed=count===null
      if(r.failed) return "No match. Answer directly if possible. Otherwise refine query or request full=true."
      if(count) return "Added "+count+" for next step."
      if(hit.later) return "Registration changed. Check the next step's declarations before use."
      if(hit.pending) return "Already requested for the next step. Check its declarations before use."
      if(hit.tool && /^[a-zA-Z_][a-zA-Z0-9_.-]{0,95}$/.test(hit.tool)) {
        const target=r.estimateMode==="ptc" ? "tools["+JSON.stringify(hit.tool)+"] via run_code" : JSON.stringify(hit.tool)
        return "Already available. Use "+target+" directly if needed. No further expansion is necessary."
      }
      if(hit.skill) return "Already listed in the visible skill catalog. Follow its loading rules. No further expansion is necessary."
      return "Already available. Check current declarations."
    }
  })
  ctx.on("agent/inbox/claimed",({agent,message,turn})=>{
    if (!agent?.session) return
    let r=sessions.get(agent.session)
    if(r && turn<r.turn) return
    // A new user request can arrive between steps of one host turn. Keep
    // injected corrections on the original request, isolate ordinary claims.
    if(r && (r.agent!==agent || r.turn!==turn || !r.claims && message.source?.kind==="user")) {end(r);r=null}
    if(!r) {
      r={agent,session:agent.session,meter,turn,claims:0,domain:null,removed:0,mcp:0,omittedSections:0,tools:[],skills:[],extra:new Set()}
      sessions.set(agent.session,r)
    }
    release(r)
    try {
      if(r.checkId && message.id===r.checkId && message.source?.kind==="context-router-check") {
        r.claims=1;capture(r);return
      }
      const selection=agent.model?.current()
      const follow=followUp(message)
      const allowed=++r.claims===1 && selection?.provider && selection?.model && !r.expanded
      const root=allowed && !follow ? agent.ctx.tools.getAll(agent) : undefined
      const ptc=programOnly(root)
      const {text,domain,independent,contextual,supplied,boundedRecap}=allowed && !follow ? historyRecall(message)??requestRoute([message],ptc) : {text:"",domain:null}
      const linked=allowed && !independent && (follow || dependency(text,domain))
      const recent=currentTask(agent.session,previous.get(agent.session))
      const last=!linked ? null : earlierTurn(text) ? resume(agent.session,1) : recent??resume(agent.session)
      const inherited=last && last.domain!=="chat" ? last : null
      r.exporting=follow ? !!inherited?.exporting :
        /导出|另存|保存为|生成|做成|整理成|汇总成|转成|输出为|制成|\b(?:export|create|save as|turn .{0,24} into|convert .{0,24} to)\b/i.test(text)
      r.domain=follow ? last?.domain??null : [...new Set([inherited?.domain,domain].filter(Boolean).flatMap(id=>id.split("+")))].join("+")||null
      // A filename-only reply still requires a successful export. Do not
      // restrict the host's delivery tool or carry the preference forward.
      r.boundedRecap=r.domain==="chat" && boundedRecap
      r.supplied=!!supplied
      r.filenameOnly=!!(r.exporting && text && !follow &&
        /(?:^|[，。；,;.!！]\s*)(?:(?:只|仅)(?:需|要)?(?:告诉我|返回|回复|输出|提供)(?:生成的|导出的|实际的)?文件名|(?:only (?:return|give me|reply with)|reply only with) (?:the )?(?:file ?name)|(?:return |reply with )?(?:the )?file ?name only)[。！.!]?\s*$/i.test(text) &&
        !delivery.test(text))
      r.existingFile=!!(text && !follow && !/技能|指南|[$@]|\b(?:skill|guide)s?\b/i.test(text) &&
        /(?:刚才|之前|上面|已有|现有|已生成|刚生成|\b(?:existing|previous|already created)\b)/i.test(text) &&
        /交付|提供下载|\bpresent\b/i.test(text) &&
        /(?:不要|不用|无需|别)重(?:新)?(?:做|建|导出|生成)|\b(?:without|do not|don't) (?:re-?)?(?:creat|generat|export)/i.test(text))
      r.sdkOrder=inherited?.sdkOrder
      r.precise=!!inherited?.precise
      r.tools=inherited?.tools.slice()??[]
      r.skills=inherited?.skills.slice()??[]
      r.extra=new Set(inherited?.extra)
      r.skip=!allowed
      r.plain=!!text
      r.passive=ptc && nonAction.test(text)
      const explicitRead=allowed && !follow && !inherited && !r.passive ? readIntent(domain,text,ptc,message.content?.[0]?.text) : null
      r.read=explicitRead
      r.linkedTools=inherited ? new Set(inherited.tools) : null
      r.sheetExport=domain?.split("+").includes("spreadsheet") && r.exporting && /导出|整理成|保存为|生成(?:一份|一个|一张)?(?:新的?)?\s*(?:excel|xlsx|电子表格|表格)|\bexport\b/i.test(text) &&
        !/图|转换|日历|分红|另|同时|顺便|并且|对比|比较|调用|技能|插件|chart|convert|calendar|dividend|mcp__|[$@]/i.test(text)
      // A plain price table still needs both current and historical reads.
      // Keep other finance operations for mixed or ambiguous exports.
      r.quoteTable=!!(r.sheetExport && /^(?:finance\+spreadsheet|spreadsheet\+finance)$/.test(domain) &&
        /股价|最新价|现价|昨收|收盘价/.test(text) &&
        !/股息|行情日|除权|除息|派息|派发|红利|权益|分配|交易日|日期|假期|节假|休市|财报|事件|换算|转为|转成|绘制|图表|另外|并|然后|顺便|刷新|重新|查询|搜索|[$@]|[;；]/.test(text))
      if(domain==="mail" && /(?:按|根据|比).{0,15}邮件.{0,10}(?:人数|里|中)|人数比.{0,12}邮件/.test(text) &&
        /算|合计|总共/.test(text) && !/查|发|回信|改邮件|写|新建|草稿|标记|删除|转|归档|调用|使用|插件|技能|同时|另外|mcp__|[$@]/.test(text)) r.read="search"
      r.attempted=false;r.skillCall=null;r.blocked=false;r.mayCheck=!!explicitRead
      r.lookup=null;r.answered=false;r.confirmed=false;r.outer=null
      r.reads=0;r.incompleteRead=false;r.proof=null;r.receipt=null
      r.continuing=!!(contextual && /(?:以后|今后|接下来|之后|后续)(?:我|我们)?(?:再)?(?:提到|提及|说到|都会用到|都指)|在(?:本次|这次|这个)对话中/.test(text))
      r.previousOrder=recent?.sdkOrder
      // Only annotate refreshes or an explicit switch back to a known source.
      r.returnRead=!!(explicitRead && /重新|已(?:经)?更新|已刷新|有变动|切换到|切回|回到|refresh|recheck|switch back to/i.test(text) && recent?.domain && !recent.domain.split("+").includes(domain) &&
        !/重载|重新加载|重读|切换账号|新会话|忽略|不用之前|reload|reset/i.test(text))
      const refersBack=/(?:这只|该股|同一只|该封|这封|当地|该地|这篇|该篇|同一篇)/.test(text)
      const sameSubject=domain && domain===recent?.domain && refersBack
      r.narrowFollow=!!(explicitRead && refersBack && recent?.exporting &&
        recent.domain?.split("+").includes(domain) &&
        !/换(?:一?个)?(?:话题|任务)|新话题|忽略|独立|不相关|全新|仅|只用/.test(text))
      const justRead=ptc && /(?:刚刚?|方才|本轮)(?:查到|查询的|搜到|搜索的)/.test(text)
      r.gap=!!(allowed && !earlierTurn(text) && recent?.unverified &&
        (linked || sameSubject || justRead || contextual && /刚才|上一轮|上述|上面|之前的|前面的|根据前文/.test(text)) &&
        !/换(?:一?个)?(?:话题|任务)|新话题|忽略|不相关|独立/.test(text))
      r.missedRead=r.gap ? recent?.missedRead : null
      // Returning to a cited source after a topic switch is not a new lookup.
      // Use the visible chain, not hidden branches or compacted-away turns.
      const cited=domain && !explicitRead &&
        (justRead || /刚才|此前|之前|上一|上面|再改|重新算|根据|按.{0,12}(?:邮件|笔记|股价|行情)|比.{0,12}邮件|earlier|previous/i.test(text)) &&
        !/换个|忽略|新话题|独立|全新|从头|不相关/.test(text)
      if(cited && gaps.get(agent.session)?.some(x=>turn>x.turn && turn-x.turn<=8 &&
        domain.split("+").includes(x.domain) && agent.session.surface?.nodes?.includes(x.anchor))) r.gap=true
      // One verified, narrow read may remain available for its immediate
      // calculation. Avoid switching away and back; never carry a write.
      const related=contextual && recent?.read && !recent.unverified &&
        (!ptc || recent.read==="search" || !/人数|每人|每位|报名|人均/.test(text)) &&
        /上面|上述|刚才|[这那](?:两|几|些|三|四|\d+)(?:项|笔|组|场)/.test(text) &&
        /合计|一共|总共|还剩/.test(text) &&
        !/换个|新话题|不用|不要|无需|不必|只用|仅用|根据前文/.test(text)
      // A receipt is evidence only on its visible branch. No cached answer,
      // query argument or result content is used to satisfy a new request.
      r.menuReceipt=recent?.read && !recent.unverified && recent.receipt!=null &&
        agent.session.surface?.nodes?.includes(recent.receipt) ? recent.receipt : null
      r.menuSkill=r.menuReceipt!=null && recent.proof?.dispatch!=null && recent.skills.length===1 &&
        primaryDomain(recent.skills[0])===recent.domain && recent.domain!==domain ? recent.skills[0] : null
      // A calculation linked to a confirmed search can keep that lookup
      // without reopening the server's write tools. No fresh result is assumed.
      if(!domain && !follow && inherited?.read==="search" && r.menuReceipt!=null &&
         !r.gap && !r.extra.size && /每(?:人|位|个|组|份)/.test(text) &&
         /(?:合计|一共|总共).{0,8}(?:多少|几)/.test(text) &&
         !/发|改|更新|删|写|办|转|提交|分享|保存|查|搜|检索|调用|安排|下单|创建|同步|添加|购买|支付|通知|提醒|执行|另外|顺便|同时|然后|并且|工具|插件|技能|[a-z_$@]/i.test(text))
        r.read=inherited.read
      r.reuse=!!(related && !r.gap && r.menuReceipt!=null &&
        !/重新|再查|更新|复核|核实|最新|实时|换算汇率|refresh|recheck|latest/i.test(text))
      if(related) {
        r.read=recent.read;r.domain=recent.domain;r.tools=recent.tools.slice();r.skills=recent.skills.slice()
      }
      if(r.gap && domain==="chat" && !/不用|无需|不必|仅用|只用|根据前文|根据上文/.test(text)) {
        r.domain=recent.domain;r.tools=recent.tools.slice();r.skills=recent.skills.slice()
      }
      if(r.existingFile && !follow && !r.gap && (!domain || domain==="spreadsheet") &&
         handoffOnly(text)) r.handoff=sheets.get(agent.session)
      r.strictMenu=!allowed || follow || /mcp__|禁止|禁用|不得|不许|不要调用|不要使用|不调用|不用工具|无需工具|不使用工具|仅可|只能用|仅使用|仅限|\b(?:only use|use only|do not use|never use)\b/i.test(text)
      r.noRepair=r.strictMenu || /重试|再试|(?:只|仅|限|最多|至多)(?:允许)?(?:查(?:询)?|试|运行|尝试)?\s*(?:一|1)\s*次|尝试一次|失败(?:就|即|则|后|时)?停|(?:勿|别|禁止)重复|(?:一|1)次后停|\b(?:retr(?:y|ies)|once|(?:one|single|second) attempt|try again)\b/i.test(text)
      capture(r,commandText(message,text),inherited?.restored,root)
      // Only close a self-contained restatement already vetted by localAnswer.
      // Do not change the visible tool schema or carry this into the next turn.
      r.restate=!!(allowed && !follow && contextual && !r.gap && !r.extra.size &&
        r.estimateMode==="native" && r.plan?.active && r.domain==="chat" && !r.tools.length &&
        /^[^？?！!;；\n]{8,200}。(?:请|先|只|仅)?用一句话(?:确认|复述|概括)(?:一下)?(?:代号|项目名|名称|标题|地点|时间|场地|地址|日期|主题|人数)(?:[、和与及](?:代号|项目名|名称|标题|地点|时间|场地|地址|日期|主题|人数)){0,4}[。！!]?$/u.test(text) &&
        !/是否|可否|能否|空闲|空余|可用|预约|预订|待定|尚未|还没|帮我|替我|预留|订好|通知|确认一下有没有|核实|核对|核验|验证|发给|发送|转达|联系|登记|记入|订下|订个|预定一下|请预定|代订|需要|提醒/.test(text))
      if(r.filenameOnly && r.plan?.sheetTool)
        r.sheet={name:r.plan.sheetTool,programs:new Map()}
      if(r.existingFile && !/\.xlsx?\b|\.xlsm\b|[\\/]|上上|更早|第[一二三\d]|\bfirst\b/i.test(text)) {
        const last=sheets.get(agent.session), nodes=agent.session.surface?.nodes
        r.missingFile=last && turn>last.turn && turn-last.turn<=8 && nodes?.includes(last.anchor) &&
          !priorExport(agent.session,last,last.tool,turn,r.estimateMode==="ptc")
      }
      if(!r.passive && !related && r.plan && r.tools.length && (explicitRead || /^(?:mail|notes|finance|weather)$/.test(domain) &&
        /查|搜索|检索|获取|搜一下|\b(?:lookup|look up|search|fetch|find)\b/i.test(text) &&
        !/发送|修改|删除|发布|保存|导出|下单|\b(?:send|delete|save|update)\b/i.test(text))) {
        r.lookup=new Map();r.outer=new Map()
      }
      r.carryGap=!!(r.gap && r.lookup && recent?.unverified===1)
    } catch { r.domain=null;r.removed=0;r.skip=true;release(r) }
  })
  ctx.on("system-prompt/assemble",async (_,context,next)=>{
    const a=await next()
    const r=current(context?.agent)
    try {
      const bundles=ctx.get?.("profileContext")?.startedBundles ?? []
      const pack=context?.session?{}:null
      const routed=routePresentation(a,r,bundles,pack)
      return pack ? incrementalPresentation(routed,r?.plan?.active && r.estimateMode==="ptc",pack,r) : routed
    } catch {return a}
  },{prepend:true})
  ctx.on("agent/pre-step",async ({agent,turn,step,messages,signal},next)=>{
    const r=current(agent)
    if(r && r.turn===turn) {
      checkGuidance(r)
      release(r) // Both ToolStep and PTC bindings have now been pinned.
    }
    const decision=await next()
    if (!r || r.skip || r.turn!==turn || signal?.aborted || current(agent)!==r) return decision
    try {
      // Charge the turn-local hint before routeCatalog takes its snapshot.
      // An explicit present-only handoff can have an unfiltered registry.
      // Still warn about an unconfirmed export, without narrowing its tools.
      const initial=step===1 && !r.expanded && (r.plan?.active || r.missingFile && r.handoff && r.declared) &&
        decision?.kind==="enter" && messages?.length===1 && messages[0].source?.kind==="user"
      const ptc=r.estimateMode==="ptc"
      let hint=null
      if(initial && r.missingFile) hint=meter?.missingFile?.()
      else if(step>1 && ptc && r.parseFailed && !r.repairUsed && !r.noRepair && !r.confirmed &&
        !r.expanded && !r.skip && !r.gap && !r.extra.size && !messages?.length &&
        decision?.kind==="enter" && /^[a-zA-Z_][a-zA-Z0-9_.-]{0,95}$/.test(r.plan?.target??"")) {
        r.repairUsed=true
        hint=meter?.readError?.(r.plan.target)
      } else if(initial && r.filenameOnly && (!ptc || !r.exportBinding || r.plan.visible.has(r.exportBinding))) {
        const again=(ptc || r.plan.exportField) && !r.supplied && r.exportBinding &&
          priorExport(agent.session,sheets.get(agent.session),r.exportBinding,turn,ptc)
        hint=meter?.filename?.(r.supplied,ptc,r.exportBinding,again,r.plan.exportField,r.skillGuide,ptc && r.gap)
      } else if(initial && r.boundedRecap && !r.gap && !r.extra.size) hint=meter?.recap?.(r.boundedRecap==="latest")
      else if(initial && r.reuse) hint=meter?.reuse?.()
      const charge=hint=>{
        const cost=estimate(r,m=>m.message(hint))
        r.sectionEstimate=cost==null || r.sectionEstimate==null ? null : r.sectionEstimate-cost
      }
      if(hint) charge(hint)
      const routed=routeCatalog(decision,r,messages,step)
      if(initial && r.pinnedSkill && !r.existingFile && !r.reuse &&
         ((!hint && !r.exporting) || (r.filenameOnly && r.sheetExport && !r.missingFile))) {
        let skill
        try {skill=await admitSkill(r,routed,signal)} catch { /* keep normal skill loading */ }
        if(signal?.aborted || current(agent)!==r) return decision
        if(skill) {
          charge(skill)
          const menu=routed.messages.find(m=>m.source.kind==="skill-catalog")
          menu.source.routerStep=counts(r)
          return {...routed,messages:hint ? [...routed.messages,skill,hint] : [...routed.messages,skill]}
        }
      }
      // A fresh catalog is authoritative. Only annotate an unchanged shortlist.
      if(initial && !hint && meter?.resumeRead && r.returnRead && r.plan?.target && !r.gap && !r.extra.size &&
        r.skills.length===1 && r.visibleSkills?.has(r.skills[0]) &&
        decision.messages.some(m=>m.source?.kind==="skill-catalog" && !m.source.incomplete) &&
        !routed.messages.some(m=>m.source?.kind==="skill-catalog") &&
        !messages[0].content?.some(b=>b.type==="text" && b.text?.toLowerCase().includes(r.skills[0].toLowerCase())) &&
        visibleLoad(agent.session,r.skills[0])) {
        hint=meter.resumeRead(r.skills[0])
        if(hint) charge(hint)
      }
      return hint ? {...routed,messages:[...routed.messages,hint]} : routed
    } catch {return decision}
  },{prepend:true})
  ctx.on("session/event",(session,event)=>{
    const r=sessions.get(session)
    if (!r || (event.data?.turn!=null && event.data.turn!==r.turn &&
        !(event.type==="turn/start" && event.data.turn>r.turn))) return
    // Replayed boundaries must not drop a request or reinstall a tool mask
    // after the host has already pinned and released it for a later step.
    if(event.type==="turn/start" && event.data?.turn===r.turn) return
    const step=event.data?.step
    if(event.type==="step/start") {
      if(step!=null && r.step!=null && step<=r.step) return
      r.step=step
      r.closed=false
    } else if(event.type==="step/end" || event.type==="assistant/message" ||
              event.type==="tool/call" || event.type==="tool/ptc-dispatch-start" ||
              event.type==="tool/ptc-dispatch" || event.type==="tool/result") {
      if(r.closed || step!=null && r.step!=null && step!==r.step) return
    }
    if(event.type==="user/message" && event.data?.source?.kind==="user") r.anchor=event.seq
    if(r.menuCommit && event.type==="user/message" && event.data?.source?.kind==="skill-catalog") {
      const {id,step,anchor}=r.menuCommit, menu=event.data.source
      r.menuCommit=null
      if(!r.closed && step===r.step && event.surfaceOp==="append" && event.data.id===id &&
         menu.form==="catalog" && !menu.incomplete && menu.routerTotal===r.catalog?.length &&
         Array.isArray(menu.entries) && menu.entries.length===r.visibleSkills.size &&
         menu.entries.every(e=>r.visibleSkills.has(e?.name))) activeMenus.set(menu,anchor)
    }
    // A retry can be named directly and need not match the export grammar.
    // Invalidate the old success even if this new attempt has no usable receipt.
    if(event.type==="tool/call" || event.type==="tool/ptc-dispatch-start" || event.type==="tool/ptc-dispatch") {
      const last=sheets.get(session)
      if(last && last.tool===event.data?.name && !r.sheet)
        sheets.set(session,{tool:last.tool,anchor:r.anchor,turn:r.turn})
    }
    try {observeSheet(r,event);observeLookup(r,event);notice(r,event)} catch { /* malformed optional hint */ }
    if (event.type==="step/start") metricsByStep.set(event,counts(r))
    if (event.type==="step/end") {
      r.closed=true
      r.menuCommit=null
      if(r.sheet) {r.sheet.programs.clear();r.sheet.pending=undefined}
      if(r.lookup?.size) {r.lookup.clear();r.incompleteRead=true}
      if(r.openReads?.size) {r.openReads.clear();r.incompleteRead=true}
      r.outer?.clear()
      if(auto && !r.skip && !r.expanded && r.claims===1) {
        try {auto.observe(session,event,counts(r),r.plan?.deny,r.catalog)} catch { /* optional measurement */ }
      }
      r.claims=0; capture(r)
    }
    if (event.type==="turn/end" || event.type==="turn/start") end(r)
  },{prepend:true})
  // One host-native context correction, only for a wholly omitted read.
  // Never invoke a tool, retry an attempted operation or override approval.
  ctx.on("agent/turn-stopping",({agent,turn,signal})=>{
    const r=current(agent)
    if(!r || r.turn!==turn) return
    if(r.skip || r.expanded || !r.lookup || !r.answered ||
       !r.mayCheck || !r.plan?.target || r.confirmed || r.blocked || r.attempted || (r.skillCall && !r.skillCall.done) || r.checkId ||
       signal?.aborted || agent.inbox?.nextStep?.length || agent.inbox?.nextTurn?.length ||
       !agent.inject || !meter?.reminder) return end(r)
    try {
      if(!/^[a-zA-Z_][a-zA-Z0-9_.-]{0,95}$/.test(r.plan.target)) return end(r)
      const msg=meter.reminder(r.estimateMode==="ptc",r.plan.target,!!r.skillCall?.done)
      if(!msg.id) return end(r)
      r.checkedName=r.plan.target
      r.checkId=msg.id
      agent.inject(msg)
    } catch {end(r)}
  })
  for(const name of ["agent/disposed","agent/error"]) ctx.on(name,({agent})=>end(current(agent)))
  ctx.on("agent/status",({agent,status})=>{if(status==="idle")end(current(agent))})
  ctx.effect(()=>()=>{for(const r of sessions.values())end(r)},"context-router: release scopes")
}
