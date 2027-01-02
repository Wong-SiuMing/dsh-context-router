const ALWAYS_KEEP = new Set(["find-skills","dsh-doc"])

const INTENTS = [
  {id:"weather",cues:["天气","气温","weather"],terms:["天气","气温","weather","weather forecast"]},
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
  if (!/^[a-z0-9][a-z0-9 +._-]*$/i.test(cue)) return text.includes(cue)
  // Most registered names are absent. Avoid compiling a regex per entry.
  const haystack=text.toLowerCase(), needle=cue.toLowerCase()
  for(let i=haystack.indexOf(needle);i>=0;i=haystack.indexOf(needle,i+1)) {
    if(!/[a-z0-9]/.test(haystack[i-1]??"") && !/[a-z0-9]/.test(haystack[i+needle.length]??"")) return true
  }
  return false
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
const inlineTranslation=/^(?:请(?:帮我)?|帮我)?(?:把|将)(.{1,180}?)(?:翻译|翻|译)\s*(?:成|为)\s*(?:中文|英文|英语|汉语|日语|日文|法语|法文|德语|韩语|西班牙语)(?:[\s，,。；;]*只(?:需要|需|要)?(?:回复|返回|输出|给出|给我)?(?:译文|翻译结果))?[。！!.？?]*$/u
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
  notes:/\b(?:search|find in)\b.{0,32}\bnotes\s+for\b/,
  mail:/\b(?:search|find in)\b(?:.{0,32}\bmailbox\s+for|\s+(?:(?:my|the)\s+)?mail)\b/,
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
// Only mask a literal with an explicit role and a destination outside the
// quotes. The original message, including its payload, is never rewritten.
function routingInstruction(q) {
  if(!/[“「"']/.test(q)) return q
  return q.replace(quotedText,(literal,i)=>{
    if(/[“”「」"'\n]/.test(literal.slice(1,-1)) || /[$@]|mcp__|技能|插件|\b(?:tool|skill|plugin)s?\b/i.test(literal)) return literal
    const left=q.slice(0,i), right=q.slice(i+literal.length)
    const scope=left.split(/[。！？；;，,\n]/).pop()
    const search=/(?:思源|笔记|知识库|邮箱|邮件|收件箱).{0,18}(?:搜索|查找|检索|搜一下|搜|找出)(?:关键词|(?:主题|标题)(?:为|是|叫))?[：:\s]*$|\b(?:search|find in)\b.{0,32}\b(?:inbox|mailbox|mail|email|notes|siyuan)\s+for\s*$/u
    if(search.test(scope) && !/^\s*(?:里|中|内|的(?:文件|数据|表格|文档)|\b(?:in|from)\b)/u.test(right)) return " "
    if(/(?:标题|列名|表头|标签|文件名)(?:为|是|设为|写成|改成|改为|叫)[：:\s]*$|\b(?:exact headline|column name|title|label|filename)\s*(?:is|=|:)?\s*$/u.test(left)
        && /海报|幻灯片|文档|表格|笔记|\b(?:poster|slides?|document|excel|xlsx|spreadsheet|notes)\b/u.test(left)) return " "
    if(/(?:把|将)\s*$/.test(left) && /^\s*(?:写入|填入|填到|写到)\s*(?:excel|xlsx|表格|电子表格|思源笔记)/u.test(right)) return " "
    return literal
  })
}
// Restrict this fast path to text-only responses. Check the whole request
// before accepting a short closing instruction or a reference to past values.
function localAnswer(q) {
  if(q.length>240) return false
  let body=q.replace(/^(?:(?:不用|无需|不必)再查|不重新查)[，,]\s*/,"")
  // Restating a supplied event location is distinct from making a booking.
  // Only disambiguate a bare venue clause in a completed statement. Keep
  // requests to reserve, verify availability or consult a calendar open.
  if(/有(?:个|一场|一次|一个)[^。！？]{1,100}。请?用一句话(?:确认|复述|概括)[^。！？]{0,22}(?:地点|场地|地址)[。！!]?$/u.test(body) &&
     !/帮|代订|订好|订下|预约|能否|是否|可用|空闲|空余|核实|核对|执行|办理|落实|房态|下单|替我|给我|请预|需要|还没|尚未|待定|打算|准备|计划|[?？]/.test(body)) {
    body=body.replace(/([，,])预定(?=(?:在|于)?[\p{Script=Han}]{1,8}(?:楼|厅|馆|区|室)\s*\d{1,5}(?:室|号)?[，,。])/u,"$1")
  }
  // A closing recap of earlier facts is a writing task. The same source
  // and action checks below still apply to the entire request.
  const recap=/^(?:最后|根据前文|根据上文|基于前文|就以上内容|结合刚才的内容)[，,]?(?:请)?(?:给我|写|拟|整理成|帮我写|帮我整理)(?:一条|一段|一份|一则)?(?:交接信息|交接摘要|交接说明|总结|小结|回顾)[，,](?:包含|包括|列出|写明|涵盖)[^。！？；;]{1,100}[。！!]?$/u.test(body) &&
    !/发|转交|转达|交付|送|分享至|保存|导出|推给|递交|打开|下载|补充|新增|安排|最新|实时|另查|核实|验证|确认一下|通知|提醒|改成|并|然后|接着/.test(body)
  const restate=/^[^？?！!;；\n]{8,180}[，,。](?:请|先|仅|只)?(?:复述|重述)(?:一下)?(?:代号|项目名|名称|标题|地点|时间|场地|地址|日期|主题|人数)(?:[、和与及](?:代号|项目名|名称|标题|地点|时间|场地|地址|日期|主题|人数)){0,4}[。！!]?$/u.test(body) &&
    !/是否|可否|能否|预留|预约|订|帮我|替我|转达|登记|记入|通知|核实|核对|验证|检查|需要|安排|申请/.test(body)
  // An explicitly supplied change can be quoted in a draft. Keep the
  // freshness veto for anything that would need checking elsewhere.
  if(/(?:地点|场地|地址)(?:已)?(?:改为|改到|变更为)[^，,。！？]{1,30}[，,。](?:请)?(?:写|拟)一句通知[，,]/u.test(body))
    body=body.replace(/最新(?=地点|场地|地址)/gu,"")
  if((!recap && !restate && !/(?:一句话|写一|拟一|仅用对话|只用对话|清单|合计|总共|一共|算一下|计算|还剩)/.test(body)) ||
    /以后(?!提到)|今后(?!提到)|下次|往后|记住|记下|记忆|查|搜|联网|识别|扫码|预定|预约|预留|登记|转达|核实|核验|核对|订票|订酒店|闹钟|签名|转账|打印|删除|推送|发出|转给|分享给|联系|提醒|拨打|帮我订|访问|帮我发|转发|群发|发布|发给|发到|寄给|通知大家|提交|上传|创建|更新(?!后)|修改|执行|安排|预订|下单|添加|同步|操作|检索|读取|获取|调用|使用|生成|制作|画|另存|再做|新建|顺便|另外|以及|并且|同时|工具|技能|插件|软件|接入|接口|全量|[$@_]|[a-z]{2,}|\.[a-z]/i.test(body) ||
    externalSource.test(body.replace(/刚才|之前|上面|上述|上一轮/g,"")) || domainsOf(body).size) return false
  if(recap || restate) return true
  if(/^(?:按(?:刚才|上述|最终)(?:的)?(?:人数|数量)[，,]?)?每(?:位|人|个|组)[\p{Script=Han}]{0,4}[\d一二两三四五六七八九十]+\s*[\p{Script=Han}]{1,3}[，,]?(?:另备|另加|加上)\s*[\d一二两三四五六七八九十]+\s*[\p{Script=Han}]{1,3}[，,](?:一共|合计|总共)(?:要|需要)?(?:准备)?(?:几|多少)[\p{Script=Han}]{1,3}[。？?]?$/u.test(body)) return true
  if(/(?:不超过|最多|限)\s*\d+\s*字.{0,24}清单(?:[。！!，,]|$)/u.test(body)) return true
  if(/(?:仅用|只用)对话(?:里|中)的(?:信息|内容)[。！!]?$/u.test(body)) return true
  if(/(?:用|只要)一句话(?:确认|复述|概括|总结)[^，,。？！]{0,36}[。！!]?$/u.test(body) && body.length>24) return true
  // An audience in a writing prompt is not a delivery instruction.
  if(/(?:写|拟)一[份条段封则句](?:给(?:同事|同学|家长|老师|客户|朋友|团队|组员|大家|员工|成员)的)?(?:群)?(?:通知|文案|短句|邀请函)(?:[，,](?:带上|提到|写明|包括|注明|包含)[^，,。！？]{1,50})?[。！!]?$/u.test(body)) return true
  return /(?:[这那](?:些|几|[一二两三四五六七八九十0-9]+)(?:笔|项|个|场|组|人|天|份|条|次|种|数)|以上|前面|上述|上面|刚才|之前|上一轮)/.test(body) &&
    /(?:合计|总共|一共|还剩).{0,10}(?:多少|几|多长)|(?:计算|算一下).{0,12}(?:差额|总和|涨幅|降幅|百分比|均值)/.test(body)
}

// A closed table of supplied quotes is export input, not a market lookup.
// Require an explicit source, a symbol per row and values for every named
// price column. Any other instruction falls through to normal routing.
export const shortFilename=/(?:^|[，。；,;.!！]\s*)(?:(?:只|仅)给(?:我)?文件名|(?:回复|返回)文件名即可)[。！.!]?\s*$/u
function suppliedTable(q,ptc) {
  const head=/^(?:请|帮我)?(?:把|将)(?:以下|下面|这些)?(?:[一二两三四五六七八九十\d]+[项条组行个])?(?:已确认|已知|给定|已提供|已核对)(?:的)?(?:数据|报价|行情|股价|股票数据|行情数据)(?:整理成|做成|制成|导出为|保存为|转成)\s*(?:excel|xlsx|csv|电子表格|工作簿|表格)/u.exec(q)
  if(!head) return
  const tail=(ptc && shortFilename.exec(q)?.[0]) ||
    /(?:[。！,，]\s*(?:只|仅)(?:告诉我|回复|返回|输出)(?:生成的|导出的)?文件名)?[。！!]?$/u.exec(q)[0]
  const body=q.slice(head[0].length,q.length-tail.length).trim()
  const list=/^(?:[，,]\s*(?:带上|包括|包含|列出|保留)([^。:：\n]{1,60}))?[。:：\n]\s*(.+)$/su.exec(body)
  if(!list) return
  const columns=list[1]?.split(/[、，,和与及]/).map(x=>x.trim())??[]
  const required=columns.filter(x=>!["股票代码","证券代码","代码"].includes(x))
  for(const row of list[2].split(/[；;\n。]+/)) {
    const symbol=/^(?:(?:股票代码|证券代码|代码)\s*[:：]?\s*)?(?:[a-z]{1,6}|\d{5,6})(?:\.(?:sh|sz|hk|us))?(?:\s+|[,，:：]\s*)/u.exec(row.trim())
    if(!symbol) return
    const fields=new Set()
    for(const field of row.trim().slice(symbol[0].length).split(/[,，、]/)) {
      const value=/^(现价|股价|最新价|昨收|昨收价|收盘价|开盘价|最高价|最低价|成交量|涨跌幅)\s*[:：=]?\s*[-+]?\d+(?:\.\d+)?\s*(?:元|港元|美元|股|手|%|％|usd|cny|hkd)?$/u.exec(field.trim())
      if(!value || fields.has(value[1])) return
      fields.add(value[1])
    }
    if(required.some(name=>!fields.has(name))) return
  }
  return {q:head[0].slice(head[0].search(/整理成|做成|制成|导出为|保存为|转成/))+tail,domain:"spreadsheet",independent:true,supplied:true}
}

function routeText(messages,ptc=false) {
  if (!Array.isArray(messages) || messages.length!==1) return null
  const [m]=messages
  if(m?.role!=="user" || m.source?.kind!=="user" || m.content?.length!==1 || m.content[0]?.type!=="text") return null
  let q=m.content[0].text?.trim().toLowerCase()
  if(!q || q.length>1000 || UNSAFE_TEXT.test(q) || /附件|全文检索|[\\/]/.test(q)) return null
  q=routingInstruction(q)
  // A history-only question does not need a fresh declaration for each
  // domain it mentions. Keep explicit operations and mixed requests open.
  let recall=/^(?:请)?(?:只|仅)(?:根据|依据|按|用)(?:前文|上文|本次对话|对话(?:内容|记录)?|已有信息)(?:来)?(?:回答|回顾|复述|总结|计算|作答)?[，,：:\s]+(.{2,140})$/u.exec(q)?.[1]
  // In a single history-only question, "上次查到的最新价" describes a
  // completed read. Strip just that qualifier in the classifier, so any
  // additional action or request for fresh data still vetoes recall.
  let latest=false
  const historyAction=/预[订定]|预约|提醒|预留|转给|补充|联系|帮忙|核验|记录到|记住|推送|转发|分享|发到|发出|发至|校验|重算|存到|申请|寄出|打印|复制|粘贴|渲染|写一|外部|获取|使用|接入|对比|比较|同时|再去|设置|改为|改成|变更为|开通|交付|[a-z]{6,}/
  const past=/^(?:请)?(?:只|仅)(?:从|凭|基于|根据|依据|按|用)(?:(?:当前|本次|这段|上面的|前面的)?(?:对话(?:历史|记录|内容)?|聊天记录)|前文|上文)(?:中|里)?(?:来)?(?:回答|回顾|作答)?[，,：: ]+([^。！？!?；;，,]{2,100}[。？?]?)$/u.exec(q)?.[1]
  if(past && !historyAction.test(past)) {
    const field=/最新(?:的)?(?:笔记|订单|项目|工单|会议|活动)?(?:编号|名称|代号|人数|时长|地点|地址|日期|时间)(?:分别)?(?:是|为|有|叫)?(?:什么|哪[个些]|多少|几[人个点位分])[？?。]?$/u
    latest=field.test(past) && !/旧|最早|历史|原来|先前|以前|之前|原始|最初|曾经|首次|原因|变化|变动|变更|差异|差额|相差|经过|沿革|过程|版本|说明|解释|列出|包括|附上|标注|来源|分别列|及其|第一[版次]|和新|新旧/.test(past)
    const plain=(latest?past.replace(field,s=>s.replace("最新","最终")):past).replace(/(?:之前|先前|刚才|上次|最后一次|当时|已经)(?:查询?|搜索?|检索)到的(?:最新)?/gu,"之前的")
    if(plain!==past && !/检索|上网|再|重试/.test(plain))recall=plain
  }
  if(recall && /^(?:最早|首次|第一次|上次|最后一次)(?:交付|生成|导出)的文件(?:和(?:最早|首次|第一次|上次|最后一次)(?:交付|生成|导出)的文件)?(?:分别)?(?:叫什么|名是什么|叫什么名字)[？?。]?$/u.test(recall))
    return {q,domain:"chat",contextual:true,independent:true}
  if(recall && !historyAction.test(recall) && !/检索|上网|重试/.test(recall) &&
     /^(?:按|根据)最新(?:的)?(?:时长|人数|数量)(?:合计|计算|算一下)[^。！？!?；;]{1,90}(?:几|多少)[\p{Script=Han}]{1,4}[？?。]?$/u.test(recall))
    recall=recall.replace("最新","最终")
  if(recall && /[？?]|多少|什么|哪[个项些]|几[人点位张度分]|差额|相差|合计|分别是/.test(recall) &&
     !/查|搜|刷新|联网|外部|运行|计算器|文件|同步|下单|寄给|发给|发我|翻译|并|接着|再帮|转账|付款|通知|帮我|安排|添加|上传|启动|命令|脚本|更新|最新|实时|现在|核实|核对|确认一下|重做|再做|导出|另存|保存|发送|调用|访问|重新|打开|读取|制作|写入|删除|创建|修改|生成|下载|上传|编辑|执行|整理成|做成|转成|制表|绘制|画图|插件|工具|技能|全量|mcp__|[$@]|[;；]|然后|顺便|并且|另外|\b(?:use|fetch|search|call|read|run|export|create|open|send|check|refresh|update|write)\b/.test(recall))
    return {q,domain:"chat",contextual:true,independent:true,boundedRecap:latest?"latest":undefined}
  // An explicit recall request can mention many domains as past results.
  // Only close it when there is no request for a fresh or external action.
  if(/(?:只|仅|直接)(?:根据|依据|按|用)(?:前文|上文|对话(?:内容|记录)?)回答[。！.!]?$/u.test(q) &&
    /之前|上次|刚才|前面|叫什么|是什么/.test(q) &&
    !/查|搜|导出|保存为|再保存|发送|调用|重新|打开|读取|制作|写入|删除|创建|修改|生成|下载|插件|工具|技能|全量|最新|mcp__|[$@]/.test(q))
    return {q,domain:"chat",contextual:true}
  // A negative output constraint is not a request to load that domain.
  const beforeExclusion=q
  q=q.replace(/[，,。](?:请)?(?:不要|别)(?:混入|包含|提及|写入)(?:股票|行情|天气|邮件|笔记)(?:信息|内容|数据)?[。！!]?$/u,"")
  // A history-only handoff can exclude more than one topic. Require a
  // complete exclusion list and pass the requested content through all
  // normal action, source and freshness checks before closing the route.
  const summary=/^(?:请)?(?:仅|只)(?:根据|基于|依据|按|用)(?:前面的聊天|前文|上文|对话记录|聊天记录|本次对话)[，,]\s*(?:请)?(?:简要|简单)?(?:交接|总结|概括|回顾)([^。！？!?；;]{2,100})[，,](?:不要|别)(?:混入|包含|提及|写入)(?:股票|行情|天气|邮件|笔记)(?:(?:和|与|及|、)(?:股票|行情|天气|邮件|笔记))+(?:信息|内容|数据)?[。！!]?$/u.exec(q)
  if(summary && localAnswer("根据前文，写一条交接摘要，包含"+summary[1]))
    return {q,domain:"chat",contextual:true,independent:true,boundedRecap:true}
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
  const table=suppliedTable(q,ptc)
  if(table) return table
  if(localAnswer(q)) {
    const boundedRecap=q!==beforeExclusion && /(?:交接信息|交接摘要|交接说明|总结|小结|回顾)[，,](?:包含|包括|列出|写明|涵盖)/.test(q)
    return {q,domain:"chat",contextual:true,boundedRecap}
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
export function requestRoute(messages,ptc=false) {
  const route=routeText(messages,ptc)
  return {text:route?.q??"",domain:classify(messages,route),independent:route?.independent,contextual:route?.contextual,supplied:route?.supplied,boundedRecap:route?.boundedRecap}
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
// Preserve declaration-order precedence even if a later domain is named first.
const domainRank=new Map()
for(const [i,intent] of INTENTS.entries())
  for(const key of alias.get(intent.id)) if(!domainRank.has(key)) domainRank.set(key,i)
export function primaryDomain(name) {
  let first=INTENTS.length
  for(const key of words(name.toLowerCase().replace(/_/g,"-"))) {
    const rank=domainRank.get(key)
    if(rank<first) first=rank
  }
  return INTENTS[first]?.id
}
const catalogCache=new WeakMap()
function termsOf(entry) {
  let doc=catalogCache.get(entry)
  if (!doc || doc.name!==entry.name || doc.description!==entry.description) {
    doc={name:entry.name,key:entry.name.toLowerCase(),description:entry.description,
      owner:primaryDomain(entry.name),ids:words(entry.name),terms:words(entry.description.slice(0,1200))}
    catalogCache.set(entry,doc)
  }
  return doc
}
export function indexMatches(entries, domain, text="") {
  const matched=new Set(), direct=new Set()
  if (domain==="chat") return {matched,direct}
  const tokens=words(text.replace(/mcp__([\w.-]+?)__[\w.-]+/g," $1 "))
  const domains=domain?.split("+")??[]
  const keys=new Set(domains.flatMap(id=>[...(alias.get(id)??[])]))
  const wanted=new Set([...keys,...tokens])
  const normalized=text.toLowerCase()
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
    if (doc.key.length>=2 && normalized.includes(doc.key) && hasCue(text,doc.key)) direct.add(entry.name)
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
export function distinctGuides(selected,text,prior) {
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
  const query=domain==="chat" && !toolMatched ? "" : requestText(messages)
  const selected = skillsFor(domain,reusable?indexed:rows,query,prior,toolMatched,rows)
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
