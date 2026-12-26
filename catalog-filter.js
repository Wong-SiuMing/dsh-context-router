const ALWAYS_KEEP = new Set(["find-skills","dsh-doc"])

const INTENTS = [
  {id:"mail",cues:["邮件","邮箱","收件箱","发信","email","e-mail","inbox"],terms:["email","mail","gmail","outlook","inbox","邮件","邮箱","收件箱"]},
  {id:"notes",cues:["思源","笔记","知识库","siyuan","weknora"],terms:["思源","笔记","知识库","siyuan","weknora","knowledge base"]},
  {id:"code",cues:["写代码","源代码","源码","调试","编程","脚本","python","javascript","typescript","react","debug"],terms:["review-agent","openai-docs","claude-api","development","code","developer","programming","frontend","webapp","coding","编程","开发","代码","python","api"]},
  {id:"schedule",cues:["定时","提醒","看板","schedule"],terms:["task-board","task_board","schedule","reminder","task board","任务","提醒"]},
  {id:"video",cues:["视频","video"],terms:["video","videos","视频","higgsfield"]},
  { id:"image", cues:["信息图","效果图","宣传图","图片","图像","照片","插画","绘图","修图","裁切","裁剪","显微图","image","photo","picture","illustration"], terms:["imagegen","higgsfield","canvas","photoshoot","图片","图像","插画","image","images","photo","photos","photography","picture","illustration","raster","bitmap","graphic","graphics"] },
  { id:"document", cues:["手册","简报","文档","word","word文档","docx","word document","word file"], terms:["office","officecli","docx","word","word document","word template"] },
  { id:"slides", cues:["ppt","pptx","powerpoint","演示文稿","幻灯片","slides","presentation deck"], terms:["office","officecli","ppt","pptx","powerpoint","slides","presentation"] },
  { id:"spreadsheet", cues:["xlsx","excel","电子表格","销售表","复盘表","统计表","工作簿","表格","csv","spreadsheet"], terms:["office","officecli","xlsx","excel","spreadsheet","csv","table"] },
  { id:"pdf", cues:["pdf"], terms:["pdf"] },
  { id:"browser", cues:["浏览器","网页","网站","网页操作","browser","web page","website"], terms:["computer-use","frontend","浏览器","网页","browser","web page","website","websites","webapp","web app"] },
  { id:"finance", cues:["交易日","选股","沪深","基金","股价","日k","大盘","交易分析","a股","港股","美股","股票","行情","k线","财报","stock","stocks","share price","market data"], terms:["hithink","ifind","行情","选股","交易","金融","stock","stocks","finance","financial data","market data","a-share","港股","a股","股票"] },
  { id:"design", cues:["logo","品牌","视觉识别","横幅","海报","图标设计","看板布局","界面布局","页面布局","brand identity","visual identity","banner design"], terms:["design","image","imagegen","frontend","logo","brand","visual identity","banner","icon design","poster","typography"] },
  { id:"three-d", cues:["犀牛","rhino","sculta","grasshopper","网格","圆角","3d","三维","建模","网格模型","机械支架","机械模型","实体模型","可打印的模型","cad","blender","c4d","cinema 4d"], terms:["rhino","sculta","c4d","犀牛","建模","3d","mesh","cad","blender","cinema 4d","polyhedral"] },
  { id:"dsh-plugin", cues:["dsh插件","dsh plugin","mcp","mcp server","mcp服务器","cordis插件","开发插件","plugin","plugins"], terms:["dsh","skill","plugin","plugins","mcp","cordis","deepseek harness"] },
]

const MULTI_INTENT = /(?:同时|以及|并且|另外|再(?:做|帮|生成|处理)|顺便|compare| and | also | plus |(?:图|表|文档|报告|清单|幻灯片)(?:和|与|及|、)[^。！？\n]{0,16}(?:图|表|文档|报告|清单|幻灯片))/i
const UNSAFE_TEXT = /(?:https?:\/\/|\bwww\.|[A-Za-z]:[\\/]|(?:^|\s)\/(?:[\w.-]+\/)+|```)/i

export function hasCue(text, cue) {
  if (/^[a-z0-9][a-z0-9 +._-]*$/i.test(cue)) {
    return new RegExp(`(?:^|[^a-z0-9])${cue.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}(?:$|[^a-z0-9])`,"i").test(text)
  }
  return text.includes(cue)
}

function textOfUser(messages) {
  if (!Array.isArray(messages)) return null
  const userMessages = messages.filter(message => message?.role === "user" && message?.source?.kind === "user")
  if (userMessages.length !== 1) return null
  const blocks = userMessages[0].content
  if (!Array.isArray(blocks) || blocks.length !== 1 || blocks[0]?.type !== "text" || typeof blocks[0].text !== "string") return null
  const text = blocks[0].text.trim().toLowerCase()
  if (!text || text.length > 1000 || /(?:附件|全文检索|全部工具|全量|所有技能|[$@]|[\\/]|\b(?:use|call)\s+[a-z0-9_-]+[-_]|(?:调用|使用)\s*[a-z]|\b\w+\.\w{2,5}\b)/i.test(text) || UNSAFE_TEXT.test(text) || MULTI_INTENT.test(text)) return null
  return text
}

// Classify the instruction separately from a short, delimited translation payload.
const inlineTranslation=/^(?:请(?:帮我)?|帮我)?(?:把|将)(.{1,180}?)(?:翻译|翻|译)\s*(?:成|为)\s*(?:中文|英文|英语|汉语|日语|日文|法语|法文|德语|韩语|西班牙语)(?:[\s，,。；;]*只(?:需要|需|要)?(?:回复|返回|输出|给出|给我)(?:译文|翻译结果))?[。！!.？?]*$/u
const translationPrefix=/^(?:(?:请|帮我)?(?:把下面这句话翻译成|翻译成|翻译为|翻译一下|翻译)(?:中文|英文|英语|汉语|日语|法语)?|translate(?: into [a-z]+)?)[：:]\s*(?=\S.{0,300}$)/iu
// Text inside quotes is data. A separate instruction after it can need tools.
const quotedText=/“[^”]*”|「[^」]*」|"[^"]*"|'[^']*'/gu
const translationAction=/(?:[，,。！？;；.!?]\s*(?:然后|再|同时|顺便|另外|接着|并且|并(?=导出|保存|发|调用|使用)|导出|保存|调用|使用|发送)|\b(?:and\s+(?:then\s+)?|then\s+|also\s+)(?:export|save|email|send|call|use|upload|create)\b)/iu
const externalSource=/文件|路径|链接|网址|邮件|邮箱|收件箱|网页|剪贴板|目录|录音|截图|视频|附件|插件|技能|工具|调用|查找|搜索|下载|读取|打开|运行|同步|导出|保存|发送|然后|接着|上面|上述|之前|刚才|上一轮|最新|消息|纪要|记录|日历|日程|云盘|工作区|mcp__|[$@]|\b(?:files?|url|emails?|inbox|messages?|latest|website|folders?|clipboard|calendar|attachments?|from my)\b/i
function wantsFull(q) {
  return /(?:全量|(?:所有|全部|完整|列出|枚举|查看|盘点|已安装|可用|已注册)\s*(?:的|已装|已安装|可用|第三方|当前|本地|\s){0,8}(?:mcp|工具|技能|插件|skills?|plugins?|tools?)|(?:mcp|插件|工具|技能|skills?|plugins?|tools?)\s*(?:清单|列表|目录|有哪些|都有哪些)|\b(?:list|show|all|available|installed)\s+(?:all\s+)?(?:mcp|tools?|skills?|plugins?)\b)/iu.test(q)
}
// Action cues are for interpreting requests only. They do not expand the
// directory's keyword index (e.g. "test" in a tool description is not a task).
const actions = {
  image:/参考图|主图|图板|换背景|抠图|\b(?:photos|photoshoot|poster|swap the background)\b/,
  "three-d":/\b(?:mesh|fillet|stl|parametric model|step file)\b/,
  schedule:/任务板|\b(?:task board|reminder)\b/,
  design:/流程图|\b(?:poster|landing page)\b/,
  document:/操作清单|处理清单|\b(?:onboarding guide|user manual|bilingual brief|checklist)\b/,
  code:/配置文件|\b(?:bug|debugging|checkout page|repository|repositorio|run (?:the )?(?:existing )?tests)\b/,
  finance:/\ba-share\b|\bquote for \d{6}\b|放量|缩量|收盘价|市盈率|涨跌幅|支撑位|阻力位/,
  browser:/官网|调研|公开的.{0,16}(?:政策|资料)|\b(?:source links|current sources|publicly reported|official filing|release notes online|public guidance)\b/,
  files:/(?:工作区|项目目录).{0,20}(?:找|文件|目录)|\b(?:list|find|search|scan)\b.{0,32}\b(?:workspace|folders?)\b/
}
const extension = new Map([
  ["png","image"],["jpg","image"],["jpeg","image"],["webp","image"],["gif","image"],
  ["doc","document"],["docx","document"],["pdf","pdf"],["ppt","slides"],["pptx","slides"],
  ["xls","spreadsheet"],["xlsx","spreadsheet"],["csv","spreadsheet"],
  ["json","files"],["yaml","files"],["yml","files"],["txt","files"],["md","files"]
])
function domainsOf(text) {
  const hits=new Set()
  for(const i of INTENTS) if(i.cues.some(cue=>hasCue(text,cue))) hits.add(i.id)
  for(const [id,re] of Object.entries(actions)) if(re.test(text)) hits.add(id)
  for(const [,ext] of text.matchAll(/\.([a-z]+)\b/g)) if(extension.has(ext)) hits.add(extension.get(ext))
  return hits
}
const joiner=/(?:同时|以及|并且|另外|并(?=生成|发送|调用|同步|导入|导出|上传|做)|再(?=做|帮|生成|处理)|顺便|\b(?:and|also|plus)\b|(?<=[图表])(?:和|与|及|、)(?=[^。！？\n]{0,16}(?:图|表|文档|报告|清单|幻灯片)))/i
const continuation=/^[，,。\s]*(?:汇总|列出|保持|保留|不要修改|导出.{0,8}文件|(?:then )?(?:summarize|explain|verify|export|preserv\w+|add(?:ing)?|note|flag|test|draft|tell|summarise|format)\b)/i
// A conjunction inside a noun pair, language list or preservation constraint
// need not introduce another task. Keep unknown independent actions open.
function coordinatedTask(text) {
  return text
    .replace(/\b(english|chinese|french|japanese|spanish|german) and (english|chinese|french|japanese|spanish|german)\b/g,"$1 $2")
    .replace(/\b(support|income|profit|supply|input|costs?) and (resistance|expenses?|loss|demand|output|benefits?)\b/g,"$1 $2")
    .replace(/\b(?:keep|keeping|leaving) [^.,;]{1,80} and [\w -]{1,40} (?:unchanged|intact)\b/g,s=>s.replace(" and "," "))
}
function sameTaskClause(s,ids,index) {
  if(domainsOf(s).size) return true
  if(!index) return ids.has("finance") && /(?:多少钱|什么价|价格)[了呢吗呀?？。\s]*$/.test(s)
  const part=s.trim()
  return continuation.test(part) ||
    /^(?:看看|确认|检查)(?:具体|它|这个|是否|有没)/.test(part) ||
    /^(?:any |the )?(?:uncertaint(?:y|ies)|limitations?|assumptions?|exceptions?|caveats?)[.!?]?$/.test(part)
}
function routeText(messages) {
  if (!Array.isArray(messages) || messages.length!==1) return null
  const [m]=messages
  if(m?.role!=="user" || m.source?.kind!=="user" || m.content?.length!==1 || m.content[0]?.type!=="text") return null
  let q=m.content[0].text?.trim().toLowerCase()
  if(!q || q.length>1000 || UNSAFE_TEXT.test(q) || /附件|全文检索|[\\/]/.test(q)) return null
  // A single quoted operand cannot name an external source or a second task.
  const operand=inlineTranslation.exec(q)?.[1]?.trim()
  if(operand && /^(?:“[^”]+”|「[^」]+」|"[^"]+"|'[^']+')$/u.test(operand)) return {q,domain:"chat"}
  const prefix=translationPrefix.exec(q)
  if(prefix) {
    const body=q.slice(prefix[0].length)
    const payload=body.replace(quotedText,s=>" ".repeat(s.length))
    const action=translationAction.exec(payload)
    if(action) {
      const tail=body.slice(action.index)
      if(externalSource.test(payload.slice(0,action.index)) || !/(?:导出|保存|生成|整理|做成|制成|发|export|save|email|send|create)/i.test(tail) || !domainsOf(tail).size) return null
      q=tail.replace(/^[，,。！？;；.!?\s]+/u,"").replace(/^(?:然后|再|同时|顺便|另外|接着|并且|并|and\s+(?:then\s+)?|then\s+|also\s+)/iu,"")
    } else if(!externalSource.test(payload)) return {q,domain:"chat"}
  }
  if(wantsFull(q) || /(?:不用|不要|别用|禁止|do not |don't ).{0,8}(?:查|调用|使用|写代码|use |call )/.test(q)) return null
  // Classify bare filenames by extension. Never use their stems as service names.
  let unknownFile=false
  const clean=q.replace(/mcp__[\w.-]+?__[\w.-]+|[\w-]+\.([a-z][a-z0-9]{1,9})\b/g,(name,ext)=>{
    if(!ext) return name
    if(!extension.has(ext)) unknownFile=true
    return " ."+ext+" "
  })
  if(unknownFile) return null
  const task=clean.replace(/mcp__[\w.-]+?__[\w.-]+/g," ")
  const ids=domainsOf(task)
  const parts=coordinatedTask(task).split(joiner)
  if(parts.length>1) {
    if(!ids.size || parts.some((p,i)=>!sameTaskClause(p,ids,i))) return null
  }
  if(task!==clean || /[$@]|\b(?:use|call)\s+[a-z0-9_-]+[-_]|(?:调用|使用)\s*[a-z]/i.test(q)) {
    if(parts.length>1 || task!==clean && ids.size) return null
    return {q:clean,domain:null}
  }
  return {q:clean,domain:[...ids].join("+")||null,independent:!!prefix}
}
export function requestText(messages) {
  return routeText(messages)?.q??""
}
export function domainFor(messages) {
  return classify(messages,routeText(messages))
}
export function requestRoute(messages) {
  const route=routeText(messages)
  return {text:route?.q??"",domain:classify(messages,route),independent:route?.independent}
}
function classify(messages,route) {
  if(!route || route.domain) return route?.domain??null
  const text=route.q
  if(/^(?:请|帮我|给我|随便|来|生成|随机|一些|一组|几个|\d+个|\s)*(?:随机数(?:字)?|随机整数)[。！!？?]*$/.test(text)) return "chat"
  if (!textOfUser(messages) || /mcp__[\w.-]+__[\w.-]+/.test(text)) return null
  if (/^(?:(?:请问|请告诉我)?(?:现在几点了?|今天星期几|今天几号|今天是几号|你叫什么名字|早安|下午好|在不在|hi there|how are you)|[\d\s()+*/×÷=-]+(?:等于多少|是多少|等于几))[?？!！。 ]*$/iu.test(text)) return "chat"
  // Inline translation is a closed task only when no file, tool, domain or
  // independent action was identified above. Accept a short output constraint.
  if (inlineTranslation.test(text) &&
      !externalSource.test(text.replace(quotedText," "))) return "chat"
  if (/^translate\b.{1,240}$/iu.test(text) && !externalSource.test(text.replace(quotedText," "))) return "chat"
  if (/^(?:(?:what is|what's|什么是|解释一下|解释下)[^?？。]{1,64}[?？。]?|[\d\s+×÷*=().-]{3,60}[?？]?)$/iu.test(text)) return "chat"
  if (/^(?:你好|您好|早上好|晚上好|谢谢|你好呀|hi|hello|thanks|你是谁|在吗|讲个笑话|说个笑话|晚安)[，。？?！!.\s]*$/i.test(text)) return "chat"
  return null
}

// Index only advertised summaries. No file scan, user text cache or model call.
const noise = new Set(("api cli sdk service format run call system default new request response results return result path value current workflow agent access local text extract project skill model auto type name prompt options domain context list use work existing project content result given mode edit tool field designations generate common 读取 更新 返回 当前 建立 操作 设置 查看 获取 需要 执行 选择 这个 名称 模式 项目 进行 可以 信息 帮助 能否 是否 详细 找到 新建 修改 管理 打开 以及 其中 支持 其他 创建 保存 目录 文本 " + "for and from that with this when your using into only task tools tool skill skills server client mcp plugin dsh api use help get list read write create find make generate show please should need user before after file files data value name output input the are can all new search open about how current " +
  "使用 调用 帮我 一个 生成 给我 一下 需要 处理 这个 工具 插件 技能 查询 搜索 文件 进行 根据 内容 相关 任务 用于 数据 服务 当前 通过 支持 信息 创建 输出 返回 完成 现在 可以 如何 查看 能力 默认 读取 所有 检索 用户 提供 结果 直接").split(" "))
function words(text) {
  const set=new Set()
  for (const word of text.normalize("NFKC").replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase().match(/[a-z][a-z0-9]{2,}|[\p{Script=Han}]{2,}/gu)??[]) {
    if (/^[a-z]/.test(word)) {if (!noise.has(word)) set.add(word);continue}
    for (let i=0;i<word.length-1;i++) {
      const pair=word.slice(i,i+2)
      if(!noise.has(pair)) set.add(pair)
    }
  }
  return set
}
const incidental=new Set("which under latest changes source workspace paths turn column docs web identity still into these other folder folders without only directly any some what each those their such than where when about".split(" "))
const alias = new Map(INTENTS.map(i=>[i.id,new Set([...i.cues,...i.terms].flatMap(s=>[...words(s)]).filter(w=>!incidental.has(w)))]))
const generalTerms=new Set(["code","python","api","word","table","notes","test","document","plugin","design","brand","数字","任务","脚本","源码","代码","开发","插件","程序","调试","系统","数据","图片","生成","文章"])
export function primaryDomain(name) {
  const lower=name.toLowerCase().replace(/_/g,"-")
  const keys=words(lower)
  return INTENTS.find(i=>[...keys].some(key=>alias.get(i.id).has(key)))?.id
}
const catalogCache=new WeakMap()
function termsOf(entry) {
  let doc=catalogCache.get(entry)
  if (!doc || doc.name!==entry.name || doc.description!==entry.description) {
    doc={name:entry.name,description:entry.description,owner:primaryDomain(entry.name),ids:words(entry.name),terms:words(entry.description.slice(0,1200))}
    catalogCache.set(entry,doc)
  }
  return doc
}
export function indexMatches(entries, domain, text="") {
  const matched=new Set(), direct=new Set(), tokens=words(text.replace(/mcp__([\w.-]+?)__[\w.-]+/g," $1 "))
  if (domain==="chat") return {matched,direct}
  const domains=domain?.split("+")??[]
  const keys=new Set(domains.flatMap(id=>[...(alias.get(id)??[])]))
  const wanted=new Set([...keys,...tokens])
  const postings=new Map(), ids=new Map(), summaryHits=new Map()
  function add(map,word,name){
    if (!map.has(word)) map.set(word,new Set())
    map.get(word).add(name)
  }
  for (const entry of entries) {
    const doc=termsOf(entry)
    for (const w of doc.ids) if(wanted.has(w)) add(ids,w,entry.name)
    // Build only buckets this query reads. Keep rarity counts over the full registry.
    for (const w of wanted.size<doc.terms.size?wanted:doc.terms)
      if(wanted.has(w) && doc.terms.has(w)) add(postings,w,entry.name)
    const key=entry.name.toLowerCase()
    if (text && key.length>=2 && hasCue(text,key)) direct.add(entry.name)
  }
  for(const key of tokens) {
    if(incidental.has(key)) continue
    for(const n of ids.get(key)??[]) direct.add(n)
    const bucket=postings.get(key)
    if(!generalTerms.has(key) && bucket && bucket.size<=Math.max(2,entries.length*.16) && (key.length>=4 || /[\p{Script=Han}]/u.test(key))) {
      for(const n of bucket) summaryHits.set(n,(summaryHits.get(n)??0)+1)
    }
  }
  // A stray word from a long request is weak evidence for an entire server.
  for(const [n,hits] of summaryHits) if(hits>=2 || tokens.size<=2) direct.add(n)
  for(const n of direct) matched.add(n)
  for(const key of keys) {
    for(const n of ids.get(key)??[]) matched.add(n)
    if(!generalTerms.has(key)) for(const n of postings.get(key)??[]) matched.add(n)
  }
  for(const e of entries) {
    if(!domain || !matched.has(e.name) || direct.has(e.name) || e.name.startsWith("mcp__"))continue
    const owner=termsOf(e).owner
    if(owner && !domains.includes(owner) && ![...termsOf(e).ids].some(id=>keys.has(id))) matched.delete(e.name)
  }
  return {matched,direct}
}

const protectedSkill=/^(?:safety|security|context-optimizer|context-router|system-guard)(?:-|$)/i
const guideSuffix=/[-_.]guide$/i
// Only collapse a companion guide with the same task summary. Some registries
// include the entry's own name in each summary. Do not fuzzily rank instructions.
function distinctGuides(selected,text,prior) {
  if(selected.length<2 || !selected.some(e=>guideSuffix.test(e.name)) ||
     /技能|指南|[$@]|\b(?:skills?|guides?)\b/i.test(text)) return selected
  const retained=new Set(prior)
  const summaries=new Map()
  function summary(e) {
    const label=e.name.toLowerCase()
    const desc=e.description.trim().toLowerCase()
    if(!/^[a-z0-9._-]+$/.test(label) || desc.length>1200) return ""
    const at=desc.lastIndexOf(label)
    if(at<0) return desc
    if(/[a-z0-9_.-]/.test(desc[at-1]??"") || /[a-z0-9_-]/.test(desc[at+label.length]??"")) return desc
    return (desc.slice(0,at)+desc.slice(at+label.length)).replace(/\s+/g," ").trim()
  }
  for(const e of selected) {
    if(guideSuffix.test(e.name) || ALWAYS_KEEP.has(e.name) || protectedSkill.test(e.name) || e.name.endsWith("-shared")) continue
    const key=summary(e)
    if(key.length>=4) summaries.set(key,summaries.has(key)?null:e)
  }
  return selected.filter(e=>{
    if(!guideSuffix.test(e.name) || protectedSkill.test(e.name) || retained.has(e.name) || hasCue(text,e.name.toLowerCase())) return true
    const base=summaries.get(summary(e))
    if(!base || e.invocation?.modelInvocable===false || base.invocation?.modelInvocable===false ||
       base.invocation?.userInvocable!==e.invocation?.userInvocable) return true
    const root=e.name.replace(guideSuffix,"").toLowerCase()
    const owner=primaryDomain(base.name)
    if(hasCue(base.name.toLowerCase(),root)) return false
    if(!owner) return true
    // A short suffix such as "sheet" needs a corroborating spreadsheet cue.
    return primaryDomain(root)!==owner &&
      !(root.length>=5 && owner.endsWith(root) && domainsOf(summary(e)).has(owner))
  })
}

export function skillsFor(domain,entries,text="",prior=[],toolMatched=false,original=entries) {
  if (!Array.isArray(entries) || !entries.length || (!domain && !text && !prior.length && !toolMatched)) return null
  const names=new Set()
  for (const e of entries) {
    if (!e || typeof e.name!=="string" || !e.name || typeof e.description!=="string" || names.has(e.name)) return null
    names.add(e.name)
  }
  const {matched}=indexMatches(entries,domain,text)
  for(const name of prior) if(names.has(name)) matched.add(name)
  if (!matched.size && !domain && !toolMatched) return null
  const hits=original.filter(e=>(ALWAYS_KEEP.has(e.name) && !((domain==="chat" || domain==="targeted") && e.name==="dsh-doc" && names.has("find-skills"))) || matched.has(e.name) ||
    protectedSkill.test(e.name) ||
    (e.name.endsWith("-shared") && [...matched].some(n=>n.startsWith(e.name.slice(0,-6)))))
  const selected=toolMatched && domain ? distinctGuides(hits,text,prior) : hits
  // A matching business tool need not have a companion skill. Keep the
  // directory open for ambiguous, compound and explicit skill requests.
  const toolOnly=toolMatched && domain && !domain.includes("+") &&
    !/技能|[$@]|\bskills?\b/i.test(text)
  return (selected.length || domain==="chat" || toolOnly) && selected.length<entries.length ? selected : null
}

export function selectSkillEntries(messages, entries) {
  return skillsFor(domainFor(messages), entries)
}

const ALWAYS_KEEP_TOOLS = new Set([
  "skill", "ask_user_question", "todo_write", "web_search", "web_fetch",
  "read", "write", "glob", "grep", "pwsh",
])

export function selectToolEntries(messages, entries) {
  const text = textOfUser(messages)
  if (!text || !Array.isArray(entries) || entries.length < 2) return null
  const intents = INTENTS.filter(intent => intent.cues.some(cue => hasCue(text,cue)))
  if (intents.length !== 1) return null
  const intent = intents[0]
  const names = new Set()
  for (const entry of entries) {
    if (!entry || typeof entry.name !== "string" || typeof entry.description !== "string" || names.has(entry.name)) return null
    names.add(entry.name)
  }
  const selected = entries.filter(entry => {
    if (ALWAYS_KEEP_TOOLS.has(entry.name)) return true
    return intent.terms.some(term => hasCue(entry.name.toLowerCase(),term) || hasCue(entry.description.toLowerCase(),term))
  })
  return selected.length > 0 && selected.length < entries.length ? selected : null
}

function catalogLines(text, entries) {
  if (typeof text !== "string") return null
  const lines = text.split("\n")
  const open = lines.indexOf("<available_skills>")
  const close = lines.indexOf("</available_skills>")
  if (open < 0 || close <= open || lines.lastIndexOf("<available_skills>") !== open || lines.lastIndexOf("</available_skills>") !== close) return null
  const body = lines.slice(open + 1, close)
  if (body.length !== entries.length) return null
  const byName = new Map()
  for (let i = 0; i < entries.length; i++) {
    const prefix = "- `" + entries[i].name + "`: "
    if (!body[i].startsWith(prefix) || byName.has(entries[i].name)) return null
    byName.set(entries[i].name, body[i])
  }
  return { lines, open, close, byName }
}

export function filterCatalogDecision(decision, messages, domain=domainFor(messages), prior=[], stats=null, toolMatched=false, indexed=null) {
  if (!decision || decision.kind !== "enter" || !Array.isArray(decision.messages)) return decision
  const catalogs = decision.messages.filter(message => message?.source?.kind === "skill-catalog" && message.source.form === "catalog")
  if (catalogs.length !== 1) return decision
  const message = catalogs[0]
  if (message.source.incomplete === true || !Array.isArray(message.source.entries)) return decision
  if (!Array.isArray(message.content) || message.content.length !== 1 || message.content[0]?.type !== "text") return decision
  const rows=message.source.entries
  const reusable=indexed?.length===rows.length && rows.every((e,i)=>e?.name===indexed[i]?.name && e?.description===indexed[i]?.description)
  const selected = skillsFor(domain,reusable?indexed:rows,requestText(messages),prior,toolMatched,rows)
  if (!selected) return decision
  const parsed = catalogLines(message.content[0].text, message.source.entries)
  if (!parsed) return decision
  const chosen=new Set(selected.map(e=>e.name))
  // Refresh order can vary between sessions. Canonicalize only the live
  // shortlist, with the same original entry objects and matching text lines.
  const visible = reusable ? rows.filter(e=>chosen.has(e.name)).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0) : selected
  const selectedLines = visible.map(entry => parsed.byName.get(entry.name))
  if (selectedLines.some(line => typeof line !== "string")) return decision
  const nextLines = [...parsed.lines.slice(0, parsed.open + 1), ...selectedLines, ...parsed.lines.slice(parsed.close)]
  // DSH's stock introduction promises a list even when there are no rows.
  // Leave the host's invocation, direct-skill and recovery rules intact.
  if (domain==="chat" && !visible.length && parsed.open===3 &&
      nextLines[0]==="<system-reminder>" &&
      nextLines[1]==="A skill is a reusable set of task-specific instructions. The following skills are available in this session:") {
    nextLines[1]="No skills selected. Answer directly if the task needs no tools."
  }
  const filteredMessage = {
    ...message,
    content: [{ ...message.content[0], text: nextLines.join("\n") }],
    source: { ...message.source, entries: visible, routerTotal: message.source.entries.length, ...(stats?{routerStep:stats}:{}) },
  }
  return { ...decision, messages: decision.messages.map(item => item === message ? filteredMessage : item) }
}

export function installSkillCatalogFilter(ctx) {
  return ctx.on("agent/pre-step", async (payload, next) => {
    const decision = await next()
    try { return filterCatalogDecision(decision, payload?.messages) } catch { return decision }
  }, {prepend:true})
}
