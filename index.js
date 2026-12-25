import {mountRouting} from "./live.js"
import {localCalibration} from "./calibration.js"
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
    return {
      system, message:estimateMessage,declared:tools=>estimateToolsTokens({tools}),
      tools(hidden,ptc) {
        const schemas=hidden.map(t=>projectToolSchema(t,false))
        // Only the two SDK member lists change. Subtract the fixed wrapper once.
        if(ptc) return system(renderToolsSdk(schemas.map((s,i)=>({...s,output:hidden[i].output.schema}))))-emptySdk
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
  const times = {routing:z.object({removed:n,domain:str.nullable(),mcp:n,sections:n,estimatedSaved:n.optional(),basis:basis.optional()}).nullable(),skillTotal:n,lastMiss,firstMs:n,modelMs:n,toolMs:n,retries:n,input:n,output:n,cache:n,cacheWrite:n.optional(),confirmed:b,window:n,totals}
  const lock=z.object({full:b,keys:z.array(str)}).nullable()
  const stateSchema = z.object({...times,carried:b,repair:b,repairUsed:b,interrupted:b,start:n,turn:n,step:n,conflict:b,fault:b,incomplete:b,
    anchor:lock,staged:lock,actual:z.array(str),learned:z.array(str),pending:z.array(z.object({id:str,time:n})),recent:z.array(z.array(str)),project:z.array(str),
    intent:z.object({groups:z.array(str),exact:z.array(str),focus:z.array(str),plain:b,file:b.optional(),deepResearch:b.optional(),linked:b,offline:b}),route:z.object({provider:str,model:str}).nullable(),
    tools:z.array(entry),sdk:z.array(entry).nullable(),skills:z.array(entry)})
  const calibration=z.object({samples:n,confidence:z.enum(["low","medium"]),lower:n.optional(),upper:n.optional(),
    source:z.enum(["auto","learning"]).optional()})
  const viewSchema = z.object({...times,calibration:calibration.optional(),inputTotal:n,untracked:b,routeState:str,provider:str.nullable(),model:str.nullable(),mode:str,
    tools:n,skills:n,items:z.array(entry.extend({used:b}))})
  await ctx.sessionProjections.register({key:"dshContextRouter",stateVersion:9,stateSchema,init,apply:reduceRuntime,
    wire:{summary:false,viewSchema,view}})
  mountRouting(ctx,meter,auto)
}
