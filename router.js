// Only identifiers, coarse categories and costs survive admission.
const domains = {
  finance: /stock|trading|finance|market.data|行情|收盘价|交易日|涨停池|放量|大盘|选股|股票|板块|基金|期货|交易|k线|研报|沪深|成分股|股价|市盈率|个股/i,
  cad: /rhino|solidworks|blender|sculta|c4d|cad\b|3d|建模|fillet|mesh\b|\bstl\b|圆角|倒角|网格|几何|曲面|骑行灯|结构设计/i,
  media: /image|video|photo|banner|illustration|watercolou?r|视觉|图片|参考图|效果图|生图|海报|宣传图|视频|设计图|信息图|草图|插画|照片|背景|画像|\.(png|jpe?g|webp)\b/i,
  docs: /docx|xlsx|pptx?|pdf|word\b|excel|office|powerpoint|文档|表格|演示稿|幻灯片|工作簿/i,
  web: /browser|web_|web search|search\b|website|research|网页|调研|浏览器|联网|检索|官网|搜一下|在线查询/i,
  notes: /siyuan|weknora|思源|笔记|知识库/i,
  code: /python|git\b|debug|pwsh|bash|source code|编程|代码|测试|修复|脚本|运维|插件|frontend|布局|界面|react\b|repositorio|repository|pruebas|bug\b|修复|重构/i,
  schedule: /schedule|task_board|task board|reminder|定时|提醒|任务板|看板/i,
}
const targetBands = Object.freeze({
  chat: {minTokens:3000,maxTokens:8000},
  files: {minTokens:8000,maxTokens:15000},
  development: {minTokens:15000,maxTokens:30000},
  cad: {minTokens:20000,maxTokens:40000},
  trading: {minTokens:20000,maxTokens:50000},
  research: {minTokens:null,maxTokens:null},
})
export function targetBand(intent) {
  if (!intent) return null
  if (intent.deepResearch) return {scenario:"research",...targetBands.research}
  const groups = intent.groups ?? []
  const primary = ["finance","cad","code"].filter(g=>groups.includes(g))
  if (primary.length > 1) return null
  if (primary[0] === "finance") return {scenario:"trading",...targetBands.trading}
  if (primary[0] === "cad") return {scenario:"cad",...targetBands.cad}
  if (primary[0] === "code") return {scenario:"development",...targetBands.development}
  if (groups.includes("docs") || intent.file) return {scenario:"files",...targetBands.files}
  if (!groups.length && !(intent.exact ?? []).length && intent.plain) return {scenario:"chat",...targetBands.chat}
  return null
}
export const tags = text => Object.keys(domains).filter(k => domains[k].test(text))
const id = name => typeof name === "string" && name.length > 0 && name.length <= 256 && !/[\x00-\x1f]/.test(name)
export function indexItems(rows, kind) {
  const seen = new Set(), items = []
  for (const row of rows) {
    if (!id(row?.name) || seen.has(row.name)) throw Error("invalid catalog")
    seen.add(row.name)
    const label = row.name + " " + (row.description ?? "")
    const direct = /^(read|write|edit|glob|grep|apply_patch|bash|pwsh)$/.test(row.name) ? ["code"] : tags(row.name)
    const chars = kind === "sdk" ? row.chars : kind === "skill" ? label.length + 5 : JSON.stringify(row).length
    items.push({name:row.name, kind, chars, groups:direct.length ? direct : tags(label.slice(0,1000))})
  }
  return items
}

// DSH TypeScript SDK: match only top-level members and require identical key sets.
function members(text, type, parent) {
  const open = "interface " + type + (parent ? " extends "+parent : "") + " {"
  const start = text.indexOf(open)
  if (start < 0 || start !== text.lastIndexOf(open)) throw Error("unknown SDK")
  const body = text.slice(start + open.length)
  if (body.startsWith("}") || parent && body.startsWith("\n\n}")) return []
  const stop = body.indexOf("\n}")
  if (stop < 0) throw Error("incomplete SDK")
  const rows = []; let doc = "", cost = 0, current
  for (const line of body.slice(0,stop).split("\n").slice(1)) {
    if (line.startsWith("  /** ")) { doc = line; cost = line.length + 1; continue }
    const match = /^  ("(?:[^"\\]|\\.)*"|[A-Za-z_$][\w$]*): /.exec(line)
    if (match) {
      const name = match[1].startsWith('"') ? JSON.parse(match[1]) : match[1]
      current = {name, description:doc, chars:cost}; rows.push(current); doc = ""; cost = 0
    } else if (!current || !/^  (?:  |[}\]])/.test(line)) throw Error("unsupported member")
    current.chars += line.length + 1
  }
  if (doc) throw Error("dangling member")
  return rows
}
// DSH 0.4 publishes one fenced signature per binding. Index declarations
// only when every heading matches its signature and the block is complete.
function signatureIndex(text) {
  const marker="\n\nAvailable `run_code` tool `"
  const [preamble,...blocks]=text.split(marker)
  if(!preamble.includes("declare class ToolCallError ") || !preamble.endsWith("\n```")) return null
  const rows=[]
  for(const block of blocks) {
    const end=block.indexOf("`:\n")
    const start=block.indexOf("\n```ts\ntools.")
    const bracket=block.indexOf("\n```ts\ntools[")
    const pos=start>=0?start:bracket
    if(end<1 || pos<end+2 || !block.endsWith(">\n```")) return null
    const sig=block.slice(pos+7)
    const key=/^tools(?:\.([A-Za-z_$][\w$]*)|\[("(?:[^"\\]|\\.)*")\]): \(args: /.exec(sig)
    if(!key || !sig.includes(") => Promise<") || sig.slice(0,-4).includes("\n```")) return null
    const name=key[1]??JSON.parse(key[2])
    if(block.slice(0,end)!==name.replaceAll("`","\\`")) return null
    rows.push({name,description:block.slice(end+2,pos).trim(),chars:marker.length+block.length})
  }
  return indexItems(rows,"sdk")
}
// Only names from a complete, current guide may satisfy the base reference.
// This is telemetry only. ToolStep and the host enforce actual availability.
export const activeSdk="type ToolName=keyof PtcBase"
const oldOpening="Program-only SDK bindings:\n\n\x60\x60\x60ts\n"
export const usesBase=text=>typeof text==="string" && (text.startsWith(activeSdk) || text.startsWith(oldOpening+activeSdk))
export function sdkBase(guide) {
  if(typeof guide!=="string" || !guide.startsWith("## Writing code for run_code\n") ||
     !guide.endsWith("\n\x60\x60\x60"))return null
  const names=[]
  for(const type of ["PtcBase","PtcOut"]) {
    const start="\ninterface "+type+"{\n"
    const parts=guide.split(start)
    if(parts.length!==2)return null
    const end=parts[1].indexOf("\n}")
    if(end<1)return null
    const keys=[]
    for(const line of parts[1].slice(0,end).split("\n")) {
      const row=/^(?:\/\*\* .*? \*\/)?([a-zA-Z_$][\w$]*):.+;$/.exec(line)
      if(!row || !id(row[1]))return null
      keys.push(row[1])
    }
    if(type==="PtcBase")names.push(...keys)
    else if(keys.length!==names.length || keys.some((k,i)=>k!==names[i]))return null
  }
  return names.length && new Set(names).size===names.length ? names : null
}

export function sdkIndex(text,base) {
  if (!text) return null
  try {
    if(usesBase(text)) {
      // Sessions can still have the original fenced section in view.
      if(text.startsWith(oldOpening)) {
        if(!text.endsWith("\n\x60\x60\x60"))return null
        text=text.slice(oldOpening.length,-4)
      }
      const union=/^((?:\|"[\w$.-]+")*);(?: \/\/ Optional output format: only listed values\. Omit if unsure\.)?$/.exec(text.slice(activeSdk.length))
      if(!union || !Array.isArray(base) || !base.length)return null
      const names=base.concat(union[1].split("|").slice(1).map(key=>JSON.parse(key)))
      return indexItems(names.map(name=>({name,chars:name.length+1})),"sdk")
    }
    // Use the current manifest only. A missing or malformed map must not
    // silently reintroduce bindings from an earlier PTC step.
    const manifest=/^Program-only SDK bindings:\n\n```ts\n\/\/ Fixed bindings: ([\w$]+(?: [\w$]+)*)\n/.exec(text)
    if(!manifest && !text.includes("interface ToolArgsMap {") && text.includes("Program-only SDK bindings:")) return signatureIndex(text)
    if(manifest && (!text.endsWith("\n```") || text.includes("interface ToolArgsMap {") ||
        text.includes("interface ToolOutputMap {") || text.indexOf("// Fixed bindings:")!==text.lastIndexOf("// Fixed bindings:"))) return null
    const fixed=manifest ? manifest[1].split(" ").map(name=>({name,chars:name.length+1})) : []
    const args=members(text,"ToolArgsMap",manifest && "RouterFixedArgs")
    const out=members(text,"ToolOutputMap",manifest && "RouterFixedResults")
    if (args.length !== out.length || args.some((row,i)=>row.name !== out[i].name)) return null
    return indexItems(fixed.concat(args.map((r,i)=>({...r, chars:r.chars+out[i].chars}))),"sdk")
  } catch { return null }
}

export function intent(text, state) {
  const q = text.toLowerCase()
  // Ignore only narrow, explicitly negated actions; never interpret this as a permission check.
  const positive = q.replace(/(?:不用|不要|别)(?:查行情|写代码|联网|查网页)/g, "")
  const groups = tags(positive)
  const deepResearch = ["深度研究","深入研究","系统性调研","深度调研","deep research","in-depth research","literature review"].some(x=>q.includes(x))
  // Classify resources even before a header arrives. Do not persist paths or URLs.
  const offline = /(?:不要|不用|别|无需|禁止)(?:联网|上网|查网页)|offline only|do not browse|without (?:the )?internet/.test(q)
  const local = q.replace(/https?:\/\/\S+/g," ")
  const file = /[.](?:txt|md|jsonl?|ya?ml|toml|ini|csv|log|xml|js|ts|py|css|html)\b/.test(local)
  const fileCue = /文件|附件/i.test(local) || /\b(?:readme|attachment|file|document)\b/i.test(local)
  const lookup = /源码|源文件|写死|硬编码|仓库|source files?|codebase|hard.?coded/.test(local)
  if (/\b(?:quotes?|ticker|share price|closing price)\b|日\s*k\s*线|报价行情/.test(q) && !groups.includes("finance")) groups.push("finance")
  const needWeb = local!==q || /公告|搜同期|搜一搜|上网|查官网|网上|在线搜索|官方网站|\b(?:filings?|browse|look up online|publicly reported|current sources|source links)\b/.test(q)
  if (needWeb && !groups.includes("web")) groups.push("web")
  // Checking a release online is not itself a local programming task.
  if (/\bonline\b|release notes|official site|发布说明|版本日志/.test(positive) && !groups.includes("web")) groups.push("web")
  if (groups.includes("web") && /official (?:site|website)|官网|\bonline\b|release notes|发布说明|版本日志/.test(q) && !/代码|脚本|编程|debug|repo|script|测试|patch|edit |implement|fix |重构/.test(q)) {
    const i = groups.indexOf("code"); if (i >= 0) groups.splice(i,1)
  }
  if (offline && groups.includes("web")) groups.splice(groups.indexOf("web"),1)
  const follow = /继续|刚才|上面|接着|上次|再来|continue|same as|again/i.test(q)
  const exact = [...state.tools,...(state.sdk ?? []),...state.skills].filter(x=>q.includes(x.name.toLowerCase())).map(x=>x.name)
  const reset = /换个话题|另一个任务|改为|换成|instead|new (?:topic|task)|start over/.test(q)
  const carry = follow && !reset
  const linked = !reset && (follow || /^(?:再|然后|顺便|同时|另外再|基于此|沿用|接下来|and then\b|then\b|also\b|next\b|now\b)/.test(q.trim()))
  if (carry || (linked && !groups.length && !file && !lookup && !exact.length)) groups.push(...state.intent.groups.filter(g=>g!=="web" || !offline))
  if (!groups.length && !exact.length && /项目|这里|当前目录|this project/i.test(q)) groups.push(...state.project)
  const formats = ["xlsx","docx","pdf","pptx"].filter((_,i)=>[/xlsx|excel|工作簿/,/docx|\bword\b/,/pdf/,/ppt|powerpoint|幻灯片/][i].test(q))
  const focus = carry ? [...state.intent.focus,...state.intent.exact].filter(k=>!offline || !k.startsWith("web_")) : []
  // Directory requests need discovery even if another domain already matched.
  const directory=/本地|工作区|项目目录|文件清单|local (?:project|files?|folder)|workspace/.test(local)
  // A location alone is not an intent: do not turn an unclear task into glob-only.
  if (directory && groups.length) focus.push("glob")
  if (directory && /包含|命中行|匹配行|matching lines|occurrences/.test(local)) focus.push("glob","grep")
  if (file || (directory && groups.length && /规格书|说明书|读取|核对|比对|对照|内容|查看|compare|inspect/.test(local))) focus.push("read","glob")
  if (lookup) focus.push("glob","grep","read")
  if (/截图|屏幕快照|screenshot/.test(q)) focus.push("read_image")
  if (/文件夹|哪些文件|folders?/.test(local)) focus.push("glob")
  // Protect common workflows as a unit even in small windows. Only visible names can match.
  if (groups.includes("code") && /脚本|代码|测试|重构|修复|前端|react\b|test[s]?\b|repo(sitory|sitorio)|pruebas|debug/.test(q)) {
    focus.push("read","glob","grep","edit","apply_patch","pwsh","bash")
    if (/写|生成|创建|create|new file/.test(q)) focus.push("write")
  }
  if (groups.includes("media") && /海报|插画|信息图|生图|illustration|generate|draw/.test(q)) focus.push("generate_image","imagegen")
  if (groups.includes("cad") && /网格|mesh/.test(q)) focus.push("rhino_mesh")
  if (groups.includes("cad") && /圆角|倒角|fillet/.test(q)) focus.push("rhino_fillet")
  if (groups.includes("cad") && /导出|export/.test(q)) focus.push("rhino_export")
  // The offline budget experiment must reserve the loader as well as
  // document deliverables described by purpose rather than by extension.
  if (!formats.length && /手册|简报|(?:操作|处理)清单|\b(?:user manual|briefing|checklist)\b/.test(q)) formats.push("docx")
  if (groups.includes("docs") || formats.length) focus.push(...formats,"pwsh","write","glob","read")
  if (/流程图|\bflow ?chart\b/.test(q)) focus.push("frontend-design","write")
  if (groups.includes("web")) focus.push("web_search","web_fetch")
  if (groups.includes("notes") && /思源|笔记|siyuan/.test(q)) focus.push("siyuan_search","siyuan_read_doc","siyuan-notes")
  if (groups.includes("media") && /草图|照片|插图/.test(q)) focus.push("read_image","imagegen")
  if (groups.includes("media") && /参考图|背景|改图|edit|\.(png|jpe?g)/.test(q)) focus.push("read_image","edit_image")
  if (groups.includes("code") && /frontend|react\b|前端|界面|布局/.test(q)) focus.push("frontend-design")
  if (groups.includes("finance")) focus.push("stock_price","stock_kline","a-stock-data")
  if (groups.includes("schedule")) {
    focus.push("skill")
    if (/看板|任务板|task board/.test(q)) focus.push("task_board_list")
    if (/提醒|定时|reminder/.test(q)) focus.push("schedule_create")
  }
  const plain = !groups.length && !exact.length && /解释一下|什么是|谁是|为什么|如何|怎么理解|是什么意思|随机数|数字|integers|numbers|闲聊|你好|翻译|translate|translation|简单问答|simple question|what is|who is|why|how does|meaning of|define|explain|difference between|^hello$/i.test(q)
  return {linked,offline,groups:[...new Set(groups)],exact,focus:[...new Set(focus)].slice(-64),plain,file:file || fileCue,deepResearch}
}

const key = x => x.kind+":"+x.name
const sum = list => list.reduce((a,b)=>a+b.chars,0)
// An experimental UTF-16 allowance for variable entries only, not a token conversion.
export function plan(state) {
  const ptc = state.tools.some(x=>x.name === "run_code")
  const mode = !state.route ? "unknown" : ptc ? "ptc" : state.tools.length ? "native" : "none"
  const tools = [...state.tools.filter(x=>x.name !== "run_code"),...(ptc ? state.sdk ?? [] : [])]
  const loaders = tools.filter(x=>x.name === "skill")
  const items = loaders.length ? [...tools,...state.skills] : tools
  const {groups,exact,plain,focus} = state.intent
  const target = targetBand(state.intent)
  const budget = state.window == null ? null : Math.min(32768,Math.floor(state.window/4))
  const opaque = ptc && !state.sdk
  const history = new Map()
  let required = null, strategy = "fresh"
  let hardNames = [], optionalNames = [], recovery = false
  function result(selected,reason=null) {
    const hard = hardNames.map(key), optional = optionalNames.map(key)
    return {mode,opaque,budget,required,strategy:reason ? "full" : strategy,recentMatches:selected.filter(x=>history.has(key(x))).length,
      reason,uncertain:reason!==null,policy:strategy,items,toolCount:tools.length,skillCount:items.length-tools.length,chars:sum(items),
      scenario:target?.scenario ?? null,targetMin:target?.minTokens ?? null,targetMax:target?.maxTokens ?? null,
      suggestedChars:sum(selected),selected:selected.map(key),hard,optional,recovery}
  }
  if (!state.route || opaque || state.incomplete) return result(items,"incomplete")
  const previous = state.anchor
  if (previous?.full && !state.repair) return result(items,"keptFull")
  const priorFull = !!previous?.full
  const pinned = new Set(items.filter(x=>exact.includes(x.name) || focus.includes(x.name)))
  const hits = items.filter(x=>pinned.has(x) || x.groups.some(g=>groups.includes(g)))
  if (!hits.length && !plain) return result(items,"unclear")
  state.recent.forEach((step,i)=>{ for (const k of step) history.set(k,(history.get(k)??0)+8-i) })
  const rank = x => 2*(history.get(key(x))??0) + Number(x.groups.some(g=>state.project.includes(g)))
  hits.sort((a,b)=>rank(b)-rank(a)||a.chars-b.chars||(key(a)<key(b)?-1:key(a)>key(b)?1:0))
  const priorMembers = new Set(previous?.keys ?? [])
  for (const group of groups) {
    const candidates = hits.filter(x=>x.groups.includes(group))
    if (!candidates.length) return result(items,"missingDomain")
    if (!candidates.some(x=>pinned.has(x))) pinned.add(candidates.find(x=>priorMembers.has(key(x))) ?? candidates.find(x=>x.kind!=="skill") ?? candidates[0])
  }
  if ([...pinned].some(x=>x.kind==="skill")) for (const loader of loaders) pinned.add(loader)
  // A broad multi-domain request is safer as one fixed declaration than repeated partial guesses.
  const broad = groups.length >= 3 || focus.length >= 10
  if (!previous && broad) {
    strategy = "fixed"; hardNames = items.slice(); required = sum(items)
    const chosen = result(items,budget != null && required > budget ? "overBudget" : null)
    chosen.policy = "fixed"; chosen.strategy = "fresh"; return chosen
  }
  hardNames = [...pinned]
  required = sum(hardNames)
  // A full fallback is not permanent: the next confirmed linked step gets one recovery attempt.
  if (priorFull) { recovery = true; strategy = "fresh" }
  if (previous && !priorFull) {
    const prior = new Set(previous.keys)
    const reused = items.filter(x=>prior.has(key(x)))
    if (reused.length !== prior.size) return result(items,"catalogChanged")
    for (const x of reused) pinned.add(x)
    hardNames = [...pinned]; required = sum(hardNames)
    if (budget == null || required > budget) return result(items,budget == null ? "noWindow" : "overBudget")
    strategy = pinned.size===prior.size ? "reuse" : "expand"
  } else if (!previous) strategy = "fresh"
  optionalNames = previous ? [] : hits.filter(x=>!pinned.has(x))
  let remaining = (budget ?? Infinity) - required
  if (remaining < 0) return result(items,"overBudget")
  for (const x of optionalNames) {
    const batch = x.kind==="skill" ? [x,...loaders.filter(l=>!pinned.has(l))] : [x]
    const cost = sum(batch)
    if (cost > remaining) continue
    remaining -= cost
    for (const item of batch) pinned.add(item)
  }
  const selected = items.filter(x=>pinned.has(x))
  optionalNames = selected.filter(x=>!hardNames.some(h=>key(h)===key(x)))
  const chosen = result(selected); if (recovery) { chosen.policy = "recover"; chosen.strategy = "fresh" }
  else if (previous) chosen.policy = "stable"; else if (chosen.policy === "fresh") chosen.policy = "dynamic"
  return chosen
}
