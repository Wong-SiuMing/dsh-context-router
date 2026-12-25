// Only the installed registry and its error class are type-stripped. No page or renderer.
const assert=require("node:assert/strict")
const {registerHooks,stripTypeScriptTypes}=require("node:module")
const {pathToFileURL}=require("node:url")
const {readFileSync}=require("node:fs")
function realRegistry(core){
  const resolve=id=>require.resolve("@deepseek-ai/"+id,{paths:[process.env.DSH_INSTALL_DIR]})
  const entry=resolve("dsh-client-ui-renderer/src/client/registry.ts")
  const files=new Map([entry,resolve("dsh-client-ui-renderer/src/client/errors.ts")].map(p=>[pathToFileURL(p).href,p]))
  const urls=new Map([["@deepseek-ai/dsh-client-ui-slots/client",pathToFileURL(__filename).href],
    ["@deepseek-ai/cordis",pathToFileURL(resolve("cordis")).href]])
  // Expose the actual browser factory exports to the registry ES module.
  module.exports.SlotCore=core.SlotCore
  module.exports.StaleAuthorizationError=core.StaleAuthorizationError
  module.exports.standardHookPropName=core.standardHookPropName
  const hook=registerHooks({
    resolve(id,ctx,next){
      if(files.has(ctx.parentURL) && urls.has(id))return {shortCircuit:true,url:urls.get(id)}
      return next(id,ctx)
    },
    load(url,ctx,next){
      if(!files.has(url))return next(url,ctx)
      const source=stripTypeScriptTypes(readFileSync(files.get(url),"utf8"),{mode:"transform",sourceUrl:url})
      return {format:"module",source,shortCircuit:true}
    }
  })
  try {return require(entry).SlotRegistry} finally {hook.deregister()}
}
module.exports.mount=async function mount(mod,core,client,locale,slot,setLanguage){
  const ctx=new (mod("cordis").Context)()
  const SlotRegistry=realRegistry(core)
  new SlotRegistry(ctx)
  ctx.provide("locale",locale)
  const count=()=>ctx.slots.entries(slot).length
  const owner=()=>ctx.slots.register({name:"root",children:{[slot]:{kind:"list",scope:"session"}}},null)
  try {
    const fiber=ctx.plugin(client);await fiber
    assert.equal(count(),0)
    const detach=owner();assert.equal(count(),1)
    const entry=ctx.slots.entries(slot)[0]
    assert.equal(entry.locale,"dsh-context-router");assert.equal(typeof entry.component,"function")
    assert.equal(typeof entry.options.label,"function");assert.equal(entry.options.label(),"上下文路由 · 按需加载")
    assert.equal(entry.options.id,"dsh-context-router")
    setLanguage("en");assert.equal(entry.options.label(),"Context router · On demand")
    detach();assert.equal(count(),0)
    const clear=owner();assert.equal(count(),1)
    const remounted=ctx.slots.entries(slot)[0]
    assert.equal(remounted.options.label(),"Context router · On demand")
    setLanguage("zh");assert.equal(remounted.options.label(),"上下文路由 · 按需加载")
    await fiber.dispose();assert.equal(count(),0);clear()
    return {slot,registry:"SlotRegistry",labels:"zh-en-zh",registered:true,remounted:true,disposed:true,rendered:false}
  } finally {await ctx.fiber.dispose()}
}
