import {mountRouting} from "./live.js"
import {localCalibration} from "./calibration.js"
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import { init, reduceRuntime, runtimeView } from "./projection.js"
export const name = "dsh-context-router"
export const inject = ["sessionProjections","tools"]
// Use the running DSH installation. A missing estimator must not disable routing.
function estimateMeter(ctx) {
  try {
    const require=createRequire(ctx.get?.("profileContext")?.installAnchor ?? import.meta.url)
    const host=id=>require("@deepseek-ai/"+id)
    const {estimateToolsTokens,estimateMessage,estimateSystemMessage}=host("dsh-token-meter/estimate")
    const {projectToolSchema}=host("dsh-tools")
    const {renderToolsSdk}=host("dsh-tool-registry-ptc")
    const system=text=>estimateSystemMessage({content:[{type:"text",text}]})
    const emptySdk=system(renderToolsSdk([]))
    // Meter only. Re-project live declarations on every step. No schema,
    // session data, tool availability or output survives in this cache.
    const ptcCosts=new Map()
    function ptcCost(rows) {
      const key=createHash("sha256").update(JSON.stringify(rows)).digest("hex")
      if(ptcCosts.has(key)) return ptcCosts.get(key)
      const cost=system(renderToolsSdk(rows))-emptySdk
      if(ptcCosts.size>=32) ptcCosts.delete(ptcCosts.keys().next().value)
      ptcCosts.set(key,cost)
      return cost
    }
    return {
      skillMessage:(skill,field)=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-skill",name:skill.name},
        content:[{type:"text",text:"<system-reminder>DSH already loaded this skill. Read and follow it directly. Reload only if required or requested."+
          (field?" This lookup requires {"+field+": string}.":"")+"</system-reminder>\n"+
          host("dsh-skill").renderSkillContent(skill)}]
      }),
      missingFile:()=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-file-check"},
        content:[{type:"text",text:"<system-reminder>The latest spreadsheet export has no confirmed success here. Do not guess a path or substitute an older file. Only present the requested file if independently verified. Otherwise explain that delivery is unconfirmed. Do not regenerate it.</system-reminder>"}]
      }),
      readError:name=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-read-error"},
        content:[{type:"text",text:"<system-reminder>The previous program failed before dispatch. If still needed and permitted after required skills, check the current SDK and inspect the result of tools["+JSON.stringify(name)+"] directly. Do not repeat completed actions or attempt writes.</system-reminder>"}]
      }),
      resumeRead:name=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-resume-read"},
        content:[{type:"text",text:"<system-reminder>For this continuation, use the current "+name+" instructions already in view. Reload if required, changed or incomplete. Fetch the requested data afresh.</system-reminder>"}]
      }),
      recap:latest=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-recap"},
        content:[{type:"text",text:latest
          ? "<system-reminder>仅按本次对话逐项回答所问的最新值，不附带已被更正的旧值。无法确定时如实说明，不猜测。</system-reminder>"
          : "<system-reminder>本次摘要按用户列出的字段逐项给出最终值。只填所问的值，不附加未要求的标题、来源、括注或举例，也不要复述排除项。</system-reminder>"}]
      }),
      filename:(supplied,ptc,binding,again,field,guide,gap)=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-filename"},
        content:[{type:"text",text:"<system-reminder>"+(ptc && !guide
          ? "Reuse fully visible, unchanged skill instructions without reloading unless a fresh load is requested or required. "
          : "")+(gap
          ? "Required skills and verified data are prerequisites. Do not export unverified values. "
          : again && field
          ? "After required skills, if confirmed inputs suffice, pass the requested fields as text in "+JSON.stringify(field)+" to "+(ptc?"tools["+JSON.stringify(binding)+"]":JSON.stringify(binding))+". "+(ptc?"Inspect":"Check")+" the receipt. Copy the exact filename from this call only. "
          : again
          ? "Use current confirmed values when sufficient. After required skills, inspect one tools["+JSON.stringify(binding)+"] result. Use only the requested fields and required inputs. "
          : ptc && binding && field
          ? (supplied ? "Use the confirmed rows as supplied. " : "Use confirmed data if sufficient. ")+
            "If permitted after required skills, inspect(await tools["+JSON.stringify(binding)+"]({"+field+": rowsText})). Use one string for all columns. Omit unrequested options. Copy the exact returned filename. "
          : supplied
          ? "Use the confirmed rows as supplied. After required skills, export directly and "+(ptc?"inspect":"read")+" the returned filename. "
          : ptc && binding ? "After required skills, use confirmed inputs directly when sufficient. Inspect the result of tools["+JSON.stringify(binding)+"] once. "
          : "Use the exact filename in the tool result, with no prose or formatting. ")+"On successful export, reply with the filename only, without calling present this turn. Report any failure.</system-reminder>"}]
      }),
      reuse:()=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-reuse"},
        content:[{type:"text",text:"<system-reminder>For this calculation, use the successful results already in the conversation. Look up only missing or stale facts, or anything the user asks to refresh.</system-reminder>"}]
      }),
      reminder:(ptc,target,skillOnly)=>host("dsh-llm").createUserMessage({
        source:{kind:"context-router-check"},
        content:[{type:"text",text:"<system-reminder>\n"+(skillOnly?"Only skill instructions were loaded. The requested lookup has not run.":"The requested lookup has no tool call.")+" If permitted, use the declared read-only lookup "+(ptc?"tools["+JSON.stringify(target)+"] via run_code and inspect the result":JSON.stringify(target))+" to verify and correct the answer. Otherwise state what is unverified. Do not perform any write or repeat an action.\n</system-reminder>"}]
      }),
      system, message:estimateMessage,declared:tools=>estimateToolsTokens({tools}),
      tools(hidden,ptc) {
        const schemas=hidden.map(t=>projectToolSchema(t,false))
        // Only the two SDK member lists change. Subtract the fixed wrapper once.
        if(ptc) return ptcCost(schemas.map((s,i)=>({...s,output:hidden[i].output.schema})))
        // Keep a placeholder on both sides to cancel fixed header overhead.
        return estimateToolsTokens({tools:[{},...schemas]})-estimateToolsTokens({tools:[{}]})
      }
    }
  } catch { return null }
}
export async function apply(ctx,config={}) {
  const {z} = createRequire(import.meta.url)("zod")
  // Local, matched measurements only. Keep configuration out of the session.
  const count=z.int().nonnegative()
  const samples=z.array(z.tuple([count,count,count,count,count]).refine(
    ([removed,mcp,tools,skills])=>mcp<=removed && tools+skills>0
  )).max(256).optional()
  const profiles=z.array(z.object({
    provider:z.string().min(1),model:z.string().min(1),native:samples,ptc:samples
  })).max(64).safeParse(config?.calibration)
  const meter=estimateMeter(ctx)
  const auto=meter && config?.autoCalibration!==false
    ? await localCalibration(ctx.get?.("profileContext")?.dir,meter) : null
  const view=auto || (profiles.success && profiles.data.length)
    ? state=>runtimeView(state,profiles.success?profiles.data:[],auto) : runtimeView
  const n = z.number().nonnegative().nullable(), str = z.string(), b = z.boolean()
  const entry = z.object({name:str,kind:str,groups:z.array(str),chars:n})
  const totals = z.object({hits:n,used:n,evaluated:n,skipped:n,changes:n,inputTokens:n.optional(),readTokens:n.optional()})
  const lastMiss = z.object({turn:n,step:n,keys:z.array(str)}).nullable()
  const basis=z.object({mode:z.enum(["native","ptc"]),tools:n,skills:n})
  const turnStats=z.object({lastStep:n,steps:count,skipped:count,input:n,read:n,output:n,retries:count})
  const times = {turnStats:turnStats.optional(),routing:z.object({removed:n,domain:str.nullable(),mcp:n,sections:n,estimatedSaved:n.optional(),estimatedAdded:n.optional(),basis:basis.optional()}).nullable(),skillTotal:n,lastMiss,firstMs:n,modelMs:n,toolMs:n,retries:n,input:n,output:n,cache:n,cacheWrite:n.optional(),confirmed:b,window:n,totals}
  const lock=z.object({full:b,keys:z.array(str)}).nullable()
  const stateSchema = z.object({...times,carried:b,repair:b,repairUsed:b,interrupted:b,start:n,turn:n,step:n,conflict:b,fault:b,incomplete:b,
    anchor:lock,staged:lock,actual:z.array(str),learned:z.array(str),pending:z.array(z.object({id:str,time:n})),recent:z.array(z.array(str)),project:z.array(str),
    intent:z.object({groups:z.array(str),exact:z.array(str),focus:z.array(str),plain:b,file:b.optional(),deepResearch:b.optional(),linked:b,offline:b}),route:z.object({provider:str,model:str}).nullable(),
    tools:z.array(entry),sdk:z.array(entry).nullable(),baseSize:count,skills:z.array(entry)})
  const calibration=z.object({samples:n,confidence:z.enum(["low","medium"]),lower:n.optional(),upper:n.optional(),
    source:z.enum(["auto","learning"]).optional()})
  const viewSchema = z.object({...times,calibration:calibration.optional(),inputTotal:n,untracked:b,routeState:str,provider:str.nullable(),model:str.nullable(),mode:str,
    tools:n,skills:n,items:z.array(entry.extend({used:b}))})
  await ctx.sessionProjections.register({key:"dshContextRouter",stateVersion:12,stateSchema,init,apply:reduceRuntime,
    wire:{summary:false,viewSchema,view}})
  mountRouting(ctx,meter,auto)
}
