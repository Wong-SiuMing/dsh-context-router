// Generate a local candidate index only. No network, git push or release API.
import {execFileSync} from "node:child_process"
import {mkdirSync,readFileSync,writeFileSync} from "node:fs"
import assert from "node:assert/strict"
import pkg from "../package.json" with {type:"json"}
import en from "../locale/en.json" with {type:"json"}
import zh from "../locale/zh.json" with {type:"json"}

const git=(...args)=>execFileSync("git",args,{encoding:"utf8",windowsHide:true}).trim()
assert.equal(git("status","--porcelain","--untracked-files=normal"),"","Commit the reviewed files before generating the index")
const commit=git("rev-parse","HEAD")
assert.match(commit,/^[0-9a-f]{40}$/)
const url=pkg.repository.url.replace(/^git\+/,"").replace(/\.git$/,"")
const icon="data:image/svg+xml;base64,"+readFileSync("icon.svg").toString("base64")
const publishTimestamp=Number(process.argv[2]??git("show","-s","--format=%ct","HEAD"))
assert(Number.isSafeInteger(publishTimestamp)&&publishTimestamp>0)
const title={en:en.meta.title,zh:zh.meta.title}
const entry={
  name:pkg.name,title,icon,author:pkg.author,homepage:pkg.homepage,repository:{url},
  description:{en:en.meta.description,zh:zh.meta.description},
  versions:[{version:pkg.version,publishTimestamp,engines:{dsh:pkg.engines.dsh},source:{type:"git",url,commit}}]
}
mkdirSync("release",{recursive:true})
writeFileSync("release/index.json",JSON.stringify({format:1,title,plugins:[entry]},null,2)+"\n")
console.log("Local market index ready for",pkg.version,commit)
