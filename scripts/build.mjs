import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve,dirname,extname} from "node:path";
import {stripTypeScriptTypes} from "node:module";
const cache=new Map();
function transform(path) {
  const raw=readFileSync(path,"utf8");
  const js=extname(path)===".ts"?stripTypeScriptTypes(raw,{mode:"strip"}):raw;
  return js.replace(/(\bfrom\s*["'])(\.[^"']+)(["'])/g,(_,a,s,b)=>a+moduleURL(resolve(dirname(path),s))+b);
}
function moduleURL(path) {
  if(cache.has(path))return cache.get(path);
  const url="data:text/javascript;base64,"+Buffer.from(transform(path)).toString("base64");
  cache.set(path,url);return url;
}
const template=readFileSync("web/index.html","utf8");
const css=readFileSync("web/style.css","utf8");
const js=transform(resolve("web/app.js"));
mkdirSync("dist",{recursive:true});
// Images go inside the page so it stays one file that works offline.
const page=template.replace(/(src|href)="(assets\/[\w-]+\.png)"/g,(_,a,f)=>`${a}="data:image/png;base64,${readFileSync("web/"+f).toString("base64")}"`);
const built=page.replace("/*STYLE*/",()=>css).replace("/*SCRIPT*/",()=>js);
writeFileSync("dist/CompilerLab.html",built);
writeFileSync("dist/index.html",built);
console.log("Built dist/CompilerLab.html");
