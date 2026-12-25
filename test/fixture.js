import {init,reduce,view} from "../projection.js"
export const event = (type,data,time=1000)=>({type,data,time})
export const start = (step=1)=>event("step/start",{turn:1,step})
export const row = name=>({name,description:"",parameters:{type:"object",properties:{}},output:{type:"string"}})
export const header = (provider,model,names=[])=>event("request/header",{header:{config:{provider,model},tools:names.map(row)}})
export const context = (provider,model,contextWindow)=>event("request/context",{provider,model,contextWindow})
export const user = text=>event("user/message",{role:"user",source:{kind:"user"},content:[{type:"text",text}]})
export const catalog = (...names)=>event("user/message",{source:{kind:"skill-catalog",entries:names.map(name=>({name,description:""}))}})
export const sdk = text=>event("system/message",{message:{source:{kind:"system-prompt",sections:[{name:"tools:sdk",state:"active",contentIndex:0}]},content:[{type:"text",text}]}})
export const call = (name,args="{}")=>event("tool/call",{name,callId:"outer",arguments:args},2400)
export const inner = (name,args={})=>event("tool/ptc-dispatch",{name,arguments:args})
export const reply = (provider,model,step=1)=>event("assistant/message",{turn:1,step,message:{source:{kind:"model",provider,model}},
  usage:{inputTokens:3184,cacheReadTokens:1024,outputTokens:97},stream:[{type:"text-chunks",index:0,time0:1380,dt:[26],texts:[" ","ok"]}]},2310)
export const rawSdk = names=>["ToolArgsMap","ToolOutputMap"].map(type=>
  ["interface "+type+" {",...names.map(x=>"  "+JSON.stringify(x)+": string;"),"}"].join("\n")).join("\n\n")
export const replay = (...events)=>events.reduce(reduce,init())
export const simulate = (...events)=>view(replay(...events))
export const sample = [start(),sdk(rawSdk(["rhino_fillet","web_search","read_image","skill","rhino_mesh","stock_price","export_pdf","siyuan_search"])),
  user("把建模的圆角改大"),catalog("sculta","a-stock-data","imagegen"),header("fixture","model-X",["run_code"]),context("fixture","model-X",65536),
  reply("fixture","model-X"),call("run_code"),inner("rhino_fillet"),inner("skill",{name:"sculta"}),inner("read_image"),
  event("tool/result",{message:{source:{callId:"outer"}}},2650),event("step/end",{})]
