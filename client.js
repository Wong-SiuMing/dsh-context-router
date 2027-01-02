window.__ModuleLoader__.load({
  id:"dsh-context-router",
  factory(require) {
    // Resolve the renderer only when the host actually renders the contribution.
    const ns = "dsh-context-router", slot = "conversation.view"
    const messages = {
      "zh": {
        "title": "上下文路由 · 按需加载",
        "shadow": "候选分析",
        "fixed": "固定保守",
        "dynamic": "动态选择",
        "stable": "任务沿用",
        "recover": "回退后探针",
        "fallback": "全量保留",
        "unverified": "信息不全 · 保留原样",
        "unknown": "未观测",
        "ptc": "PTC",
        "native": "原生工具",
        "none": "无工具",
        "route": "本次请求",
        "confirmed": "DSH 请求与响应字段一致",
        "pending": "待核实响应",
        "carried": "沿用上次请求头，待核实",
        "conflict": "请求与来源信息冲突",
        "interrupted": "响应已中断",
        "lastMiss": "最近遗漏 · 轮 / 步",
        "clear": "清空",
        "unavailable": "能力目录尚不可用",
        "noCalls": "本步尚无可识别的调用",
        "matched": "匹配",
        "metrics": "步骤数据",
        "window": "上下文窗口",
        "input": "未缓存输入 token",
        "inputTotal": "当前请求输入总计",
        "turnInput": "本轮已结算输入",
        "turnHits": "缓存命中",
        "turnMiss": "未命中（含写入）",
        "turnOutput": "本轮输出",
        "turnSteps": "已结算步数",
        "turnSkipped": "未计入",
        "turnUnknown": "缓存明细缺失",
        "output": "输出 token",
        "cache": "缓存读取 token",
        "cacheWrite": "缓存写入 token",
        "time": "步骤至响应结束",
        "first": "首段非空文字",
        "toolTime": "外层工具累计",
        "retry": "失败尝试",
        "cover": "调用覆盖",
        "count": "工具 / 技能",
        "size": "条目字符模拟",
        "fresh": "建议新组合",
        "reuse": "建议沿用任务能力",
        "expand": "建议增补任务能力",
        "full": "建议保留原样",
        "keptFull": "本任务已转为全量保留",
        "catalogChanged": "原组合有能力退役，保留当前目录",
        "noWindow": "窗口未知，保留全部",
        "budget": "条目预算（字符）",
        "required": "优先组合（字符）",
        "recentMatches": "建议中近期用过",
        "overBudget": "优先组合超出预算，保留全部",
        "missingDomain": "有领域未匹配到能力，保留全部",
        "unclear": "无法识别任务，保留全部",
        "incomplete": "声明或路由待核实，保留原样",
        "hint": "条目来自请求头、PTC 内层声明和可见技能目录。已调用表示发起过调用，不代表成功。缓存占比按已结算步骤的缓存读取量除以总输入计算，有已结算步骤缺少缓存读取量时不显示占比。",
        "query": "查找能力名称或类别",
        "all": "全部",
        "selected": "建议",
        "used": "已调用",
        "miss": "遗漏",
        "skill": "技能",
        "sdk": "内层工具",
        "empty": "没有匹配的能力",
        "more": "显示更多",
        "finance": "金融",
        "cad": "建模",
        "media": "媒体",
        "web": "检索",
        "docs": "文档",
        "code": "开发",
        "notes": "笔记",
        "schedule": "任务",
        "session": "会话累计覆盖（匹配/已用）",
        "evaluated": "已结算步骤",
        "skipped": "未结算步骤",
        "changes": "模型路由变更",
        "quick": "运行概况",
        "observing": "已执行筛选",
        "ptcKeep": "PTC 固定工具保留",
        "nativeRule": "标准模式",
        "notConfirmed": "此步没有可回放的路由记录",
        "actualStatus": "当前技能 / 原目录",
        "savedUnknown": "本步沿用原工具集",
        "simulation": "省去的工具总数",
        "mcpRemoved": "其中 MCP 条目",
        "sectionCount": "精简的插件说明",
        "chars": "字符",
        "simulated": "模拟值",
        "estimatedSaved": "本步预计节省",
        "estimatedAdded": "本步预计增加",
        "estimateMedium": "可信度中等",
        "estimateLow": "可信度低",
        "estimateBase": "DSH 粗估",
        "estimateLearning": "自动校准中，暂用 DSH 粗估",
        "estimateAuto": "本机自动校准",
        "toolBasis": "工具粗估（tokens）",
        "skillBasis": "技能目录粗估（tokens）",
        "estimatePairs": "组相近对照",
        "estimateRange": "样本波动较大，显示估算范围",
        "simulationNote": "按工具声明（含 MCP）、本步新发的技能目录和插件说明估算。有相近对照时，按同一供应商、模型和模式校准。缓存命中不算节省。",
        "visibleTools": "已声明工具（PTC 计内层）",
        "sessionInput": "会话已结算输入",
        "sessionCache": "会话缓存读取占比",
        "untracked": "有调用无法与当前声明对应，无法判断原因。",
        "unused": "未调用",
        "declared": "已声明",
        "layers": "四层边界 · 当前行为",
        "layerRules": "保留规则和权限。识别已加载插件提供的可选说明，按任务筛选。",
        "layerSkills": "按名称和描述索引最新技能目录。明确点名时优先保留，正文仍由 DSH 按需加载。",
        "layerTools": "组合任务合并能力。缺少工具或技能时用 context_router_expand 指定名称或需求，查找失败后才允许请求全量。",
        "layerHistory": "避免重复注入相同技能目录。旧消息与工具结果仍由 DSH 管理。",
        "flow": "高级观测显示实际声明和调用记录。工具变化在下一步生效。",
        "scenarioChat": "普通聊天 / 翻译 / 简单问答",
        "scenarioFiles": "日常文件处理",
        "scenarioDevelopment": "软件开发",
        "scenarioCad": "Rhino / C4D 操作",
        "scenarioTrading": "交易分析",
        "scenarioResearch": "深度研究",
        "expandable": "按需扩展",
        "tokens": "tokens",
        "details": "展开高级观测"
      },
      "en": {
        "title": "Context router · On demand",
        "shadow": "Candidate analysis",
        "fixed": "Conservative fixed",
        "dynamic": "Adaptive dynamic",
        "stable": "Task-stable",
        "recover": "Fallback recovery",
        "fallback": "Keep all",
        "unverified": "Unverified · keep all",
        "unknown": "Unknown",
        "ptc": "PTC",
        "native": "Native",
        "none": "No tools",
        "route": "Request",
        "confirmed": "DSH request and response fields match",
        "pending": "Awaiting verification",
        "carried": "Previous header, unverified",
        "conflict": "Conflicting route information",
        "interrupted": "Interrupted response",
        "lastMiss": "Last miss · turn / step",
        "clear": "Clear",
        "unavailable": "Catalog unavailable",
        "noCalls": "No recognized calls in this step",
        "matched": "Matches",
        "metrics": "Step metrics",
        "window": "Context window",
        "input": "Uncached input tokens",
        "inputTotal": "Current request input total",
        "turnInput": "Turn input so far",
        "turnHits": "Cache hits",
        "turnMiss": "Uncached incl. writes",
        "turnOutput": "Turn output",
        "turnSteps": "Settled steps",
        "turnSkipped": "Excluded",
        "turnUnknown": "Cache data unavailable",
        "output": "Output tokens",
        "cache": "Cache read tokens",
        "cacheWrite": "Cache write tokens",
        "time": "Step to response",
        "first": "First visible delta",
        "toolTime": "Outer tool time",
        "retry": "Failed attempts",
        "cover": "Call coverage",
        "count": "Tools / skills",
        "size": "Entry chars",
        "fresh": "Suggested new set",
        "reuse": "Suggested reuse",
        "expand": "Suggested expansion",
        "full": "Suggested unchanged",
        "keptFull": "Conservative mode · retain all for task",
        "catalogChanged": "Prior member unavailable · keep current catalog",
        "noWindow": "Unknown window · keep all",
        "budget": "Entry budget (chars)",
        "required": "Priority set (chars)",
        "recentMatches": "Recently used suggestions",
        "overBudget": "Priority set exceeds budget · keep all",
        "missingDomain": "Unmatched domain · keep all",
        "unclear": "Unclear task · keep all",
        "incomplete": "Unverified catalog or route · keep all",
        "hint": "Current declarations and visible skills. Calls are attempts, not successes. Cache share uses reported reads divided by total input on settled steps. The share is unavailable if any settled step lacks a cache read counter.",
        "query": "Filter by name or category",
        "all": "All",
        "selected": "Suggested",
        "used": "Used",
        "miss": "Missed",
        "skill": "Skill",
        "sdk": "Nested tool",
        "empty": "No matching capabilities",
        "more": "Show more",
        "finance": "Finance",
        "cad": "CAD",
        "media": "Media",
        "web": "Web",
        "docs": "Documents",
        "code": "Code",
        "notes": "Notes",
        "schedule": "Tasks",
        "session": "Session coverage (matched/used)",
        "evaluated": "Settled steps",
        "skipped": "Unsettled steps",
        "changes": "Route changes",
        "quick": "Quick status",
        "observing": "Routing active",
        "ptcKeep": "PTC built-ins preserved",
        "nativeRule": "Standard mode",
        "notConfirmed": "No recorded routing for this step",
        "actualStatus": "Visible / original skills",
        "savedUnknown": "Original tools retained",
        "simulation": "Omitted tools",
        "mcpRemoved": "Of which MCP",
        "sectionCount": "Reduced instructions",
        "chars": "chars",
        "simulated": "simulated",
        "estimatedSaved": "Estimated savings this step",
        "estimatedAdded": "Estimated overhead this step",
        "estimateMedium": "Moderate confidence",
        "estimateLow": "Low confidence",
        "estimateBase": "DSH estimate",
        "estimateLearning": "Learning locally, using DSH estimate",
        "estimateAuto": "Auto-calibrated locally",
        "toolBasis": "Tool estimate (tokens)",
        "skillBasis": "Skill estimate (tokens)",
        "estimatePairs": "matched comparisons",
        "estimateRange": "Estimates vary widely across samples",
        "simulationNote": "Covers tool declarations (including MCP), newly sent skill catalogs and plugin instructions. Calibration uses similar samples from the same provider, model and mode. Cache hits are excluded.",
        "visibleTools": "Declared tools (inner for PTC)",
        "sessionInput": "Settled session input",
        "sessionCache": "Session cache read share",
        "untracked": "Some calls could not be matched to the current declarations.",
        "unused": "Not called",
        "declared": "Declared",
        "layers": "Four-layer boundary · current behavior",
        "layerRules": "Keep policy and permissions. Select optional guidance from loaded plugins.",
        "layerSkills": "Match current skill names and descriptions. DSH loads instructions on demand.",
        "layerTools": "Use context_router_expand with a name or task to add capabilities. Full recovery requires a failed lookup.",
        "layerHistory": "Avoid duplicate skill catalogs. DSH manages prior messages and tool results.",
        "flow": "Advanced observations show recorded declarations and calls. Changes take effect on the next step.",
        "scenarioChat": "Chat / translation / simple Q&A",
        "scenarioFiles": "Daily file handling",
        "scenarioDevelopment": "Software development",
        "scenarioCad": "Rhino / C4D operation",
        "scenarioTrading": "Trading analysis",
        "scenarioResearch": "Deep research",
        "expandable": "Expand as needed",
        "tokens": "tokens",
        "details": "Open advanced observations"
      }
    }
    // The DSH web client runs separately from the package files. Embed the icon once.
    const starField = []
    for (let y=-5; y<=5; y++) for (let x=-5; x<=5; x++) {
      const step=9.15, radius=Math.hypot(x,y)*step/49
      const strength=Math.max(0,1-radius*radius)**1.45
      if (strength*.335 < .004) continue
      const round=n=>Number(n.toFixed(3))
      const size=round(step*(.09+.168*strength))
      starField.push(`<use href="#glint" transform="translate(${round(50+step*x)} ${round(50+step*y)}) scale(${size})" opacity="${round(.335*strength)}"/>`)
    }
    const iconURL="data:image/svg+xml,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="128" height="128" aria-label="DSH Context Router" role="img">
      <defs>
        <clipPath id="mask">
          <rect width="100" height="100" rx="22"/>
        </clipPath>
      </defs>
      <g clip-path="url(#mask)">
        <defs>
          <linearGradient id="v" x2="0" y2="1">
            <stop stop-color="#060924"/>
            <stop offset=".29" stop-color="#0C0A32"/>
            <stop offset=".5" stop-color="#1C0F5F"/>
            <stop offset=".72" stop-color="#2D18B8"/>
            <stop offset=".9" stop-color="#3445F0"/>
            <stop offset="1" stop-color="#498BFC"/>
          </linearGradient>
          <radialGradient id="a" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(105 36) rotate(-31) scale(63 37)">
            <stop offset="0" stop-color="#AD37F3" stop-opacity="0.76"/>
            <stop offset="0.37" stop-color="#8A2CCE" stop-opacity="0.65"/>
            <stop offset="0.77" stop-color="#631CC2" stop-opacity="0.18"/>
            <stop offset="1" stop-color="#501A9C" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="b" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(32 78) rotate(-15) scale(53 42)">
            <stop offset="0" stop-color="#4239FF" stop-opacity="0.7"/>
            <stop offset="0.62" stop-color="#3821CA" stop-opacity="0.38"/>
            <stop offset="1" stop-color="#1E0C92" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="f" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(20 114) rotate(-23) scale(46 44)">
            <stop offset="0" stop-color="#7AE4FF" stop-opacity="0.7"/>
            <stop offset="0.58" stop-color="#3E9FFF" stop-opacity="0.56"/>
            <stop offset="1" stop-color="#438DFF" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="c" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(75 106) rotate(-31) scale(92 55)">
            <stop offset="0" stop-color="#81EBFF"/>
            <stop offset="0.4" stop-color="#49AAFF" stop-opacity="0.97"/>
            <stop offset="0.72" stop-color="#4384FF" stop-opacity="0.68"/>
            <stop offset="1" stop-color="#4165FC" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="d" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(80 119) rotate(-36) scale(93 55)">
            <stop offset="0" stop-color="#CCF6FF"/>
            <stop offset="0.32" stop-color="#8EDEFF" stop-opacity="0.97"/>
            <stop offset="0.63" stop-color="#63C9FF" stop-opacity="0.71"/>
            <stop offset="1" stop-color="#487BFF" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="e" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(80 122) rotate(-26) scale(82 52)">
            <stop offset="0" stop-color="#F7F8FF"/>
            <stop offset="0.34" stop-color="#EAF5FF" stop-opacity="0.98"/>
            <stop offset="0.69" stop-color="#D7F2FF" stop-opacity="0.75"/>
            <stop offset="1" stop-color="#CAF5FF" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#v)"/>
        <rect width="100" height="100" fill="url(#a)"/>
        <rect width="100" height="100" fill="url(#b)"/>
        <rect width="100" height="100" fill="url(#f)"/>
        <rect width="100" height="100" fill="url(#c)"/>
        <rect width="100" height="100" fill="url(#d)"/>
        <rect width="100" height="100" fill="url(#e)"/>
        <g id="starlight" fill="#fff">
          <defs>
            <path id="glint" d="M0-1Q.14-.14 1 0Q.14.14 0 1Q-.14.14-1 0Q-.14-.14 0-1Z"/>
          </defs>
        ${starField.join("")}
        </g>
        <path d="M16 68H24A27.7778 27.7778 0 0 0 50 50A27.7778 27.7778 0 0 1 76 32H84" stroke="#fff" stroke-width="13" fill="none"/>
        <path fill="#fff" d="M16 55.5H24A15.2778 15.2778 0 0 0 38.3 45.6A40.2778 40.2778 0 0 1 66 20.7611C30 15.7611 37 42.5 16 42.5Z"/>
        <path fill="#fff" transform="rotate(180 50 50)" d="M16 55.5H24A15.2778 15.2778 0 0 0 38.3 45.6A40.2778 40.2778 0 0 1 66 20.7611C30 15.7611 37 42.5 16 42.5Z"/>
      </g>
      <rect x=".3" y=".3" width="99.4" height="99.4" rx="21.7" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width=".6"/>
    </svg>`)
    // Inherit DSH's color-scheme. These values are applied only to this panel.
    const palette = {
      surface:"light-dark(#fff, #0b0f20)",
      text:"light-dark(#111b37, #eef1ff)",
      muted:"light-dark(#506080, #b4bfe0)",
      border:"light-dark(#dbe2f4, #2a3353)",
      active:"light-dark(#5453e8, #8faeff)",
      savings:"light-dark(#423cbc, #b7cbff)",
      marker:"light-dark(#5452bf, #969ef6)",
      stats:"radial-gradient(ellipse 44% 150% at 102% 127%, light-dark(#c1edff, #3772ac91), transparent 86%), "+
        "linear-gradient(108deg, light-dark(#f1f5ff, #151e40), light-dark(#eeefff, #21214e) 63%, light-dark(#e4dfff, #372575))"
    }
    const border = "1px solid "+palette.border
    const muted = {color:palette.muted}
    const summary = {cursor:"pointer",fontWeight:600,color:palette.marker}
    const label = {color:palette.text}
    const row = {display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}
    const ctrl = {color:"inherit",background:"transparent",font:"inherit",border,borderRadius:6,padding:"5px 8px",maxWidth:"100%"}
    const num = v=>v == null ? "—" : v.toLocaleString()
    const ms = v=>v == null ? "—" : num(v) + " ms"
    function Strip({useProjection,t}) {
      const React = require("react"), h = React.createElement
      const v = useProjection("dshContextRouter")
      if (!v) return null
      return h("section",{style:{height:"100%",boxSizing:"border-box",padding:"18px clamp(14px,3vw,32px) 28px",fontSize:13,lineHeight:1.6,overflow:"auto",overflowWrap:"anywhere",color:palette.text,backgroundColor:palette.surface}},
        h("header",{style:{display:"flex",alignItems:"baseline",gap:10,flexWrap:"wrap",paddingBottom:12,borderBottom:border}},
          h("img",{src:iconURL,width:32,height:32,alt:"",style:{alignSelf:"center",flexShrink:0}}),
          h("strong",{style:{fontSize:17}},t("title")),
          h("span",{style:muted},"v0.16.9"),
          h("span",{style:{...muted,marginInlineStart:"auto"}},[v.provider,v.model].filter(Boolean).join(" / ") || t("unknown")," · ",t(v.mode)," · ",t(v.routeState))),
        h(QuickStatus,{v,t}),
        h("details",{style:{marginTop:12}},h("summary",{style:summary},h("span",{style:label},t("layers"))),
          h("p",{style:{...muted,marginBlock:8}},t("flow")),
          h("ul",{style:{marginBlock:8,paddingInlineStart:20}},["layerRules","layerSkills","layerTools","layerHistory"].map(key=>h("li",{key,style:{marginBlock:5}},t(key))))),
        h(Inspector,{v,t}))
    }
    function QuickStatus({v,t}) {
      const React = require("react"), h = React.createElement
      const mode = v.mode === "ptc" ? t("ptcKeep") : v.mode === "native" ? t("nativeRule") : t("notConfirmed")
      const active = v.routing && (v.routing.removed>0 || v.routing.sections>0 || v.skillTotal>v.skills)
      const added=v.routing?.estimatedAdded
      const saved=v.routing?.estimatedSaved, cal=v.calibration
      const range=cal?.lower!=null && cal.upper!=null
      const amount=range ? num(cal.lower)+"–"+num(cal.upper) : num(saved)
      const quality=saved>0 && cal && [
        t(cal.confidence==="medium"?"estimateMedium":"estimateLow"),
        cal.source==="auto" && t("estimateAuto"),
        cal.samples ? num(cal.samples)+" "+t("estimatePairs") : t(cal.source==="learning"?"estimateLearning":"estimateBase"),
        range && t("estimateRange")
      ].filter(Boolean).join(" · ")
      const grid=min=>({display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min("+min+"px,100%),1fr))",gap:"14px 18px"})
      const item = (label,value,note,large=false,color) => h("div",{style:{minWidth:0}},
        h("div",{style:{...muted,fontSize:12}},label),
        h("div",{style:{fontSize:large?22:16,fontWeight:600,color,overflowWrap:"anywhere"}},value),
        note && h("div",{style:{...muted,fontSize:12}},note))
      const turn=v.turnStats
      const tokenLabel=count=>count==null?"—":num(count)+" "+t("tokens")
      return h("section",{"aria-label":t("quick"),style:{marginTop:16,border,borderRadius:12,overflow:"hidden",fontVariantNumeric:"tabular-nums"}},
        h("div",{style:{...row,padding:"12px 18px",borderBottom:border}},
          h("strong",null,t("quick")),
          h("span",{style:{marginInlineStart:"auto"}},h("span",{style:{color:active?palette.active:"currentColor"}},"● "),t(!v.routing?"notConfirmed":active?"observing":"savedUnknown")),
          h("span",{style:muted},mode)),
        h("div",{style:{...grid(232),padding:"16px 18px",background:palette.stats}},
          item(t("inputTotal"),tokenLabel(v.inputTotal),null,true),
          added>0 ? item(t("estimatedAdded"),"≈ "+tokenLabel(added),t("estimateBase"),true) :
            item(t("estimatedSaved"),saved==null ? "—" : (saved>0?"≈ ":"")+amount+" "+t("tokens"),quality,true,palette.savings)),
        turn && (turn.steps>0 || turn.skipped>0) && h("div",{style:{...grid(142),padding:"14px 18px",borderBottom:border}},
          item(t("turnInput"),tokenLabel(turn.steps?turn.input:null)),
          item(t("turnHits"),turn.steps && turn.read!=null && turn.input>0 ? (100*turn.read/turn.input).toFixed(1)+"%" : "—",
            turn.read==null?t("turnUnknown"):turn.steps?tokenLabel(turn.read):null),
          item(t("turnMiss"),tokenLabel(turn.steps && turn.read!=null?turn.input-turn.read:null)),
          item(t("turnOutput"),tokenLabel(turn.steps?turn.output:null)),
          item(t("turnSteps"),num(turn.steps),t("retry")+" "+num(turn.retries)+" · "+t("turnSkipped")+" "+num(turn.skipped))),
        h("div",{style:{...grid(128),padding:"16px 18px"}},
          item(t("visibleTools"),num(v.tools)),
          item(t("actualStatus"),v.skillTotal==null?"—":num(v.skills)+" / "+num(v.skillTotal)),
          item(t("simulation"),num(v.routing?.removed)),
          item(t("mcpRemoved"),num(v.routing?.mcp)),item(t("sectionCount"),num(v.routing?.sections))),
        h("p",{style:{...muted,fontSize:12,padding:"0 18px 14px",margin:0}},t("simulationNote")))
    }
    function Inspector({v,t}) {
      const React = require("react"), h = React.createElement
      const [open,setOpen] = React.useState(false), [metrics,setMetrics] = React.useState(false)
      const [filter,setFilter] = React.useState("all"), [query,setQuery] = React.useState("")
      const [limit,setLimit] = React.useState(30)
      const details=body=>h("details",{style:{marginTop:14},onToggle:e=>setOpen(e.currentTarget.open)},
        h("summary",{style:summary},h("span",{style:label},t("details"))),body)
      // Retain the controls across toggles, without building hidden rows on every event.
      if(!open) return details(null)
      const needle=query.trim().toLowerCase(), labels=new Map()
      const group=g=>{
        if(!labels.has(g)) labels.set(g,t(g))
        return labels.get(g)
      }
      const results = !needle && filter==="all" ? v.items : v.items.filter(x=>
        (filter==="all" || (filter==="used" ? x.used : !x.used)) &&
        (!needle || [x.name,...x.groups,...x.groups.map(group)].join(" ").toLowerCase().includes(needle)))
      const fields = {window:num(v.window),input:num(v.input),inputTotal:num(v.inputTotal),output:num(v.output),cache:num(v.cache),cacheWrite:num(v.cacheWrite),
        first:ms(v.firstMs),time:ms(v.modelMs),toolTime:ms(v.toolMs),retry:num(v.retries),
        count:num(v.tools)+" / "+num(v.skills),toolBasis:num(v.routing?.basis?.tools),skillBasis:num(v.routing?.basis?.skills),sessionInput:num(v.totals.inputTokens),
        sessionCache:v.totals.inputTokens && v.totals.readTokens!=null ? (100*v.totals.readTokens/v.totals.inputTokens).toFixed(1)+"%" : "—",
        evaluated:num(v.totals.evaluated),skipped:num(v.totals.skipped),changes:num(v.totals.changes)}
      return details(h("section",{style:{padding:"14px 0 10px",fontVariantNumeric:"tabular-nums"}},
        h("div",{style:row},t("route"),h("strong",null,[v.provider,v.model].filter(Boolean).join(" / ") || "—"),
          h("span",{style:muted},t(v.routeState))),
        v.untracked && h("div",{role:"status"},t("untracked")),
        h("div",{style:row},h("input",{type:"search",style:{...ctrl,flex:"1 1 140px",minWidth:0},value:query,placeholder:t("query"),"aria-label":t("query"),
          onChange:e=>{setQuery(e.target.value);setLimit(30)}}),
          ["all","used","unused"].map(k=>h("button",{key:k,type:"button","aria-pressed":filter===k,style:{...ctrl,cursor:"pointer",fontWeight:filter===k?700:400,borderColor:filter===k?"currentColor":palette.border},onClick:()=>{setFilter(k);setLimit(30)}},t(k)))),
        h("div",{style:{...row,marginTop:6}},t("matched")+" "+num(results.length)+" / "+num(v.items.length),
          (query || filter!=="all") && h("button",{type:"button",style:ctrl,onClick:()=>{setQuery("");setFilter("all");setLimit(30)}},t("clear"))),
        h("details",{open:metrics,onToggle:e=>setMetrics(e.currentTarget.open)},
          h("summary",{style:{cursor:"pointer"}},t("metrics")," · ",t("sessionCache")," ",fields.sessionCache),
        h("dl",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(130px,100%),1fr))",gap:8}},
          Object.entries(fields).map(([key,value])=>h("div",{key},h("dt",{style:muted},t(key)),h("dd",{style:{margin:0,fontWeight:600}},value)))),
        h("p",{style:muted},t("hint"))),
        !results.length && h("p",null,t(v.tools===null || !v.provider ? "unavailable" :
          filter==="used" && !v.items.some(x=>x.used) ? "noCalls" : "empty")),
        results.slice(0,limit).map(x=>h("div",{key:x.kind+":"+x.name,style:{...row,padding:"5px 0",borderBottom:border}},
          h("span",{style:{...muted,minWidth:82}},t(x.kind)),h("code",{style:{flex:"1 1 135px",minWidth:0}},x.name),
          h("span",{style:muted},x.groups.map(group).join(" / ")),
          h("span",{style:{minWidth:80,textAlign:"end"}},num(x.chars)+" "+t("chars")),
          h("span",{style:{minWidth:70,textAlign:"end",fontWeight:x.used?650:400,...(x.used?{}:muted)}},t(x.used?"used":"declared")))),
        results.length>limit && h("button",{type:"button",style:ctrl,onClick:()=>setLimit(limit+30)},t("more"))))
    }
    return {inject:["slots","locale"],apply(ctx){
      ctx.effect(()=>ctx.locale.register(ns,messages),"context-router: locale")
      const tLabel=typeof ctx.locale.bind === "function" ? ctx.locale.bind(ns) : key=>messages.zh[key] ?? key
      ctx.slots.inject(slot,()=>ctx.slots.register({name:slot,id:ns,order:45,locale:ns,label:()=>tLabel("title")},Strip))
    }}
  }
})
