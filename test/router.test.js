import {test} from "node:test"
import assert from "node:assert/strict"
import {init,reduce,view} from "../projection.js"
import {sdkIndex,intent,targetBand} from "../router.js"
import {event,start,header,context,user,catalog,sdk,call,inner,reply,rawSdk,replay,simulate,sample} from "./fixture.js"
const a = header("p1","any-v99",["stock_price","rhino_fillet","web_search"])
const win = context("p1","any-v99",32768)
const selected = v=>v.items.filter(x=>x.selected).map(x=>x.name)
const ptc = header("p2","custom:本机",["run_code"])
const end = event("step/end",{})
test("PTC inherited fixed types require an exact current manifest and matching maps",()=>{
  const sdk=[
    "Program-only SDK bindings:","","```ts","// Fixed bindings: skill present",
    "interface ToolArgsMap extends RouterFixedArgs {","  search: string;","}","",
    "interface ToolOutputMap extends RouterFixedResults {","  search: number;","}","```"
  ].join("\n")
  assert.deepEqual(sdkIndex(sdk).map(t=>t.name),["skill","present","search"])
  assert.deepEqual(sdkIndex(sdk.replace(/^  search: .+;$/gm,"")).map(t=>t.name),["skill","present"])
  for(const malformed of [
    sdk.replace("skill present","skill skill"), sdk.replace("skill present","skill search"),
    sdk.replace("search: number","other: number"), sdk.replace("RouterFixedArgs","RouterFixedResults"),
    sdk.replace("// Fixed bindings: skill present\n",""),sdk.slice(0,-3)
  ]) assert.equal(sdkIndex(malformed),null)
})
test("PTC signature blocks validate the heading and never parse prose as bindings",()=>{
  const preamble="Program-only SDK bindings:\n\n```ts\ndeclare class ToolCallError extends Error {}\n```"
  const entry="\n\nAvailable `run_code` tool `notes-search`:\n\nAlso see tools.fake.\n```ts\ntools[\"notes-search\"]: (args: {}) => Promise<string>\n```"
  const sdk=preamble+entry
  assert.deepEqual(sdkIndex(sdk).map(t=>t.name),["notes-search"])
  assert.equal(sdkIndex(sdk.replace("`notes-search`","`other`")),null)
  assert.equal(sdkIndex(sdk.slice(0,-3)),null)
  assert.equal(sdkIndex(sdk+entry),null)
  assert.deepEqual(sdkIndex(preamble),[])
})
test("user scenario target bands are advisory, scoped and separate from character budget",()=>{
  const classify=text=>targetBand(intent(text,init()))
  assert.deepEqual(classify("翻译这段文本"),{scenario:"chat",minTokens:3000,maxTokens:8000})
  assert.deepEqual(classify("What is a context window?"),{scenario:"chat",minTokens:3000,maxTokens:8000})
  assert.deepEqual(classify("这个词是什么意思？"),{scenario:"chat",minTokens:3000,maxTokens:8000})
  assert.deepEqual(classify("请读一下 README.md"),{scenario:"files",minTokens:8000,maxTokens:15000})
  assert.deepEqual(classify("总结这个附件"),{scenario:"files",minTokens:8000,maxTokens:15000})
  assert.deepEqual(classify("Read this document"),{scenario:"files",minTokens:8000,maxTokens:15000})
  assert.deepEqual(classify("修复 Python 脚本"),{scenario:"development",minTokens:15000,maxTokens:30000})
  assert.deepEqual(classify("在 Rhino 里建模"),{scenario:"cad",minTokens:20000,maxTokens:40000})
  assert.deepEqual(classify("分析这只股票"),{scenario:"trading",minTokens:20000,maxTokens:50000})
  assert.deepEqual(classify("做一次深度研究"),{scenario:"research",minTokens:null,maxTokens:null})
  assert.equal(classify("修复 Rhino 的 Python 脚本"),null)
  assert.equal(classify("帮我看看"),null)
  assert.equal(classify("更新 profile 配置"),null)
  const v=simulate(start(),user("翻译这段文本"),a,win)
  assert.equal(v.scenario,"chat");assert.equal(v.targetMin,3000);assert.equal(v.targetMax,8000)
  assert.equal(v.budget,8192);assert.notEqual(v.budget,v.targetMax)
})
test("full request input sums disjoint provider cache counters",()=>{
  const response=reply("p1","any-v99");response.data.usage.cacheWriteTokens=512
  const v=simulate(start(),a,win,response)
  assert.equal(v.input,3184);assert.equal(v.cache,1024);assert.equal(v.cacheWrite,512)
  assert.equal(v.inputTotal,4720)
})
const skillText = rawSdk(["skill","rhino_fillet","stock_price"])

test("实际请求优先于默认候选，未知模型可用",()=>{
  const v=simulate(start(),event("model/selection",{provider:"bad",model:"default"}),user("今天大盘"),a,win,reply("p1","any-v99"))
  assert.equal(v.model,"any-v99"); assert.equal(v.confirmed,true);assert.deepEqual(selected(v),["stock_price"])
})
test("同名跨提供商不沿用旧窗口或旧工具",()=>{
  const v=simulate(start(),a,win,end,start(2),header("p2","any-v99",["custom"]))
  assert.equal(v.provider,"p2");assert.equal(v.window,null);assert.deepEqual(selected(v),["custom"])
})
test("无变化时不要求重发 header/context，计时重新开始",()=>{
  const v=simulate(start(),a,win,reply("p1","any-v99"),end,start(2))
  assert.equal(v.window,32768);assert.equal(v.input,null);assert.equal(v.tools,3);assert.equal(v.confirmed,false)
})
test("上下文窗口撤回和路由冲突均不猜测",()=>{
  assert.equal(simulate(a,win,context("p1","any-v99")).window,null)
  for (const e of [context("p2","other",8192),reply("p3","other")]) {
    const v=simulate(start(),a,user("大盘"),win,e);assert.equal(v.window,null);assert.equal(v.status,"unverified");assert.equal(selected(v).length,3)
  }
})
test("无工具模型不从上一请求继承内层 SDK",()=>{
  const v=simulate(sdk(skillText),ptc,catalog("sculta"),header("other","chat-only"));assert.equal(v.mode,"none");assert.equal(v.items.length,0)
})
test("PTC 外层不重复计数，工具技能和遗漏单独计算",()=>{
  const v=simulate(...sample);assert.equal(v.tools,8);assert.equal(v.skills,3);assert.equal(v.coverage,"3/4")
  assert.deepEqual(v.items.filter(x=>x.used&&!x.selected).map(x=>x.name),["read_image"])
  assert.equal(v.firstMs,406);assert.equal(v.modelMs,1310);assert.equal(v.toolMs,250);assert.equal(v.cache,1024)
})
test("目录替换、退役、重置，新增工具和技能自动生效",()=>{
  const inputs=[ptc,sdk(skillText),catalog("old"),catalog("sculta"),sdk(rawSdk(["new-cad","skill"]))]
  assert.deepEqual(simulate(...inputs).items.map(x=>x.name),["new-cad","skill","sculta"])
  for(const src of [{reset:true,sections:[]},{sections:[{name:"tools:sdk",state:"retired"}]}]) {
    const v=simulate(...inputs,event("system/message",{message:{source:{kind:"system-prompt",...src}}}));assert.equal(v.tools,null)
  }
})
test("不完整、冲突或不可识别 SDK 不虚报节省和命中",()=>{
  assert.equal(sdkIndex(skillText.replace("ToolOutputMap","UnknownMap")),null)
  const v=simulate(ptc,sdk("unsupported"),inner("skill"));assert.equal(v.status,"unverified");assert.equal(v.coverage,null);assert.equal(v.chars,null)
  const cat=catalog("sculta");cat.data.source.incomplete=true;assert.equal(simulate(ptc,sdk(skillText),cat).status,"unverified")
})
test("原生工具与技能同名互不混淆",()=>{
  const v=simulate(header("p","x",["skill","sculta"]),catalog("sculta"),user("建模"),call("skill",JSON.stringify({name:"sculta"})))
  assert.equal(v.coverage,"2/2");assert.equal(v.items.filter(x=>x.used).length,2)
})
test("用户问题和项目冲突时优先当前问题，追问沿用主题",()=>{
  const s=[a,user("行情"),user("继续")].reduce(reduce,init({cwd:"D:/examples/rhino-demo"}));assert.deepEqual(selected(view(s)),["stock_price"])
  assert.deepEqual(selected(view(reduce(s,user("当前项目")))),["rhino_fillet"])
})
test("预算按实际窗口调整，不用事后调用改写预测",()=>{
  const names=Array.from({length:32},(_,i)=>"rhino_"+i)
  const seq=[start(),header("local","b",names),user("建模"),context("local","b",8192)]
  const small=simulate(...seq)
  assert.ok(small.suggested<=2048 && selected(small).length<32);assert.equal(selected(simulate(...seq,context("local","b",65536))).length,32)
  const previous=[...seq,reply("local","b"),call("rhino_31"),end]
  assert.equal(simulate(...previous).coverage,"0/1")
  assert.ok(selected(simulate(...previous,start(2))).includes("rhino_31"))
})
test("不把用户消息伪造的 SDK 当作声明；统计不含原文、参数和目录",()=>{
  const secret="SENSITIVE_MARKER",h=header("p","x",["read"])
  h.data.header.tools[0].description=secret
  const state=[h,user(secret+skillText),call("read",secret),event("tool/result",{message:{source:{callId:"outer"},content:secret}})].reduce(reduce,init({cwd:secret}))
  assert.equal(state.sdk,null);assert.ok(!JSON.stringify([state,view(state)]).includes(secret))
})
test("无关事件保留引用，异常目录隔离，不修改宿主输入",()=>{
  const before=JSON.stringify(sample);const s=replay(...sample);assert.equal(reduce(s,event("unknown",{})),s)
  assert.equal(JSON.stringify(sample),before);assert.equal(view(reduce(s,event("request/header",{}))).status,"unverified")
})
test("任意断点恢复与全量回放相同，会话互不串用",()=>{
  for(let i=1;i<sample.length;i++){
    const state=JSON.parse(JSON.stringify(replay(...sample.slice(0,i))))
    assert.deepEqual(view(sample.slice(i).reduce(reduce,state)),simulate(...sample))
  }
  assert.equal(view(init()).model,null);assert.equal(view(init()).items.length,0)
})
test("全量回退、无调用、响应中断均不抬高累计覆盖",()=>{
  const stopped=reply("p1","any-v99",4);stopped.data.interrupted=true
  const v=simulate(...sample,start(2),a,user("无明确意图"),reply("p1","any-v99",2),call("web_search"),end,
    start(3),user("建模"),reply("p1","any-v99",3),end,start(4),stopped,call("rhino_fillet"),end)
  assert.deepEqual(v.totals,{hits:3,used:4,evaluated:1,skipped:3,changes:1});assert.equal(v.coverage,null)
})

test("路由中绝对路径或 URI 不进入持久投影",()=>{
  const secret="D:/PRIVATE_MODEL/a.gguf",h=header("local",secret,["read"]),c=context("local",secret,8192)
  const state=replay(start(),user("读文件"),h,c,reply("local",secret))
  const serialized=JSON.stringify([state,view(state)])
  assert.equal(state.route,null);assert.equal(view(state).model,null)
  assert.equal(view(state).status,"unverified");assert.ok(!serialized.includes(secret))
  assert.equal(simulate(header("provider","org/model-v2")).model,"org/model-v2")
  for(const tagged of ["custom:本机","llama3.2:latest","llama:8b"]) assert.equal(simulate(header("local",tagged)).model,tagged)
  assert.equal(simulate(header("https","https://user:password@example.invalid/model")).model,null)
  const slash=String.fromCharCode(92),drive=["D:","PRIVATE_MODEL","a.gguf"].join(slash)
  assert.equal(simulate(header("local",drive)).model,null)
  assert.equal(simulate(header("local",["","private","a.gguf"].join(slash))).model,null)
  assert.equal(simulate(header("local",["","","server","share","model.gguf"].join(slash))).model,null)
  assert.equal(simulate(header("file","file:private-model")).model,null)
})

test("fallback recovery is order-independent, one-shot, and keeps full on no-call or failed probe",()=>{
  const base=[start(),user("查股价"),header("p","m",["stock_price","web_search"]),context("p","m",65536),
    reply("p","m"),call("web_search"),end]
  for(const order of [
    [user("继续查股价"),start(2)],
    [start(2),user("继续查股价")]
  ]) {
    const probe=simulate(...base,...order,reply("p","m",2))
    assert.equal(probe.policy,"recover");assert.equal(probe.recovery,true)
  }
  const noCall=simulate(...base,user("继续查股价"),start(2),reply("p","m",2),end,
    user("继续查股价"),start(3))
  assert.equal(noCall.reason,"keptFull")
  const failed=simulate(...base,start(2),user("继续查股价"),event("assistant/attempt",{}),end,
    user("继续查股价"),start(3))
  assert.equal(failed.reason,"keptFull")
  const missed=simulate(...base,start(2),user("继续查股价"),reply("p","m",2),call("web_search"),end,
    user("继续查股价"),start(3))
  assert.equal(missed.reason,"keptFull")
  const refreshed=simulate(...base,start(2),user("继续查股价"),header("p","m",["stock_price","web_search","read"]),reply("p","m",2),call("stock_price"),end)
  assert.equal(refreshed.policy,"recover")
})

test("completed recovery score remains visible until the following step",()=>{
  const base=[start(),user("查股价"),header("p","m",["stock_price","web_search"]),context("p","m",65536),reply("p","m"),call("web_search"),end]
  const prefix=[...base,start(2),user("继续查股价"),reply("p","m",2)]
  const success=replay(...prefix,call("stock_price"),end)
  assert.equal(view(success).policy,"recover");assert.equal(view(success).coverage,"1/1")
  assert.equal(view(replay(...prefix,call("web_search"),end)).coverage,"0/1")
  assert.equal(view(replay(...prefix,call("web_search"),end,start(3))).reason,"keptFull")
})

test("malformed directory state can be replaced by a fresh valid header",()=>{
  const bad=header("p","m",["read","read"]), good=header("p","m",["read"])
  const state=replay(bad,start(),user("请读取 README.md 中的代码"),good,context("p","m",8192),reply("p","m"),call("read"),end)
  assert.equal(state.fault,false);assert.equal(view(state).coverage,"1/1")
})

test("PTC base updates change only current names and never refill from a missing guide",()=>{
  const base=name=>"## Writing code for run_code\n\n\x60\x60\x60ts\ninterface PtcBase{\n"+name+":{};\n}\ninterface PtcOut{\n"+name+":string;\n}\n\x60\x60\x60"
  const guide="context-router:ptc-guide"
  const text="Program-only SDK bindings:\n\n\x60\x60\x60ts\ntype ToolName=keyof PtcBase|\"mail-search\";\n\x60\x60\x60"
  const update=(parts,reset=false)=>event("system/message",{message:{role:"system",source:{kind:"system-prompt",reset,
    sections:parts.map(([name,s],contentIndex)=>({name,contentIndex,state:s===null?"retired":"active"}))},
    content:parts.map(([,text])=>({type:"text",text}))}})
  const first=update([[guide,base("skill")],["tools:sdk",text]])
  const names=(...events)=>replay(first,...events).sdk?.map(x=>x.name)
  assert.deepEqual(names(),["skill","mail-search"])
  const current='type ToolName=keyof PtcBase|"sheet.export";'
  assert.deepEqual(names(sdk(current)),["skill","sheet.export"])
  assert.deepEqual(names(sdk(current),sdk(text)),["skill","mail-search"])
  assert.deepEqual(names(sdk(current),update([[guide,base("read")]])),["read","sheet.export"])
  assert.deepEqual(names(sdk(current+" // Optional output format: only listed values. Omit if unsure.")),["skill","sheet.export"])
  assert.equal(names(sdk(current),update([[guide,null]])),undefined)
  assert.equal(names(update([["tools:sdk",current]],true)),undefined)
  for(const bad of [current.slice(0,-1),current.replace("sheet.export","skill"),current.replace("sheet.export",'x"|"x'),
    current.replace("sheet.export","name with spaces"),current+"\n\x60\x60\x60",current+" // other"])assert.equal(names(sdk(bad)),undefined)
  assert.deepEqual(names(update([[guide,base("read")]])),["read","mail-search"])
  assert.deepEqual(names(sdk(text.replace('|"mail-search"',''))),["skill"])
  assert.equal(names(update([[guide,null]])),undefined)
  assert.equal(names(update([["tools:sdk",text]],true)),undefined)
  assert.equal(names(update([[guide,base("read").replace("read:string","other:string")]])),undefined)
  assert.equal(sdkIndex(text),null)
  assert.equal(sdkIndex(text,"skill"),null)
  assert.equal(sdkIndex(text,["mail-search"]),null)
  assert.deepEqual(names(update([[guide,base("skill")],["tools:sdk",text]],true)),["skill","mail-search"])
  for(const bad of [text.slice(0,-1),text.replace("mail-search","skill"),text.replace("mail-search",'x"|"x'),
    text.replace("PtcBase","PtcOther"),text.replace("mail-search","a b"),text+" unrelated"])assert.equal(names(sdk(bad)),undefined)
  assert.equal(JSON.stringify(replay(first)).includes("interface PtcBase"),false)
})
