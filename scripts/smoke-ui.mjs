// Minimal DOM harness: verifies compiled standalone module wiring, not browser layout.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const ids=new Map();
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.events={};this.value="";this.selectionStart=0;this.selectionEnd=0;this.className="";this.text="";this.classList={toggle:()=>{}};}
 set textContent(t){this.text=String(t);this.children=[];}
 get textContent(){return this.text+this.children.map(x=>x.textContent).join("");}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.text="";this.children=nodes;}
 setAttribute(){}
 addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
 focus(){}
 setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}
 click(){this.onclick?.();for(const fn of this.events.click??[])fn({stopPropagation(){}});}
}
globalThis.Node=Element;
globalThis.document={
 getElementById(id){if(!ids.has(id))ids.set(id,new Element("id"));return ids.get(id);},
 createElement:tag=>new Element(tag),
 createTextNode(text){const n=new Element("text");n.textContent=text;return n;},
 querySelectorAll:()=>[],
};
const html=readFileSync("dist/CompilerLab.html","utf8");
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
await import("data:text/javascript;base64,"+Buffer.from(script).toString("base64"));
const get=id=>ids.get(id), tab=n=>get("phases").children[n].click();
const find=(n,txt)=>n.tagName==="button"&&n.textContent.includes(txt)?n:n.children.map(c=>find(c,txt)).find(Boolean);
assert.match(get("consoleBody").textContent,/Compiled successfully/);
tab(1);assert.match(get("panel").textContent,/BinaryExpression/);find(get("panelActions"),"Parse tree").click();assert.match(get("panel").textContent,/program/);
tab(2);assert.match(get("panel").textContent,/Symbol table/);
tab(4);assert.match(get("panel").textContent,/33%/);
tab(6);find(get("panelActions"),"Run VM").click();assert.match(get("panel").textContent,/11/);
get("example").value="loop";get("example").onchange();find(get("panelActions"),"Run VM").click();assert.match(get("panel").textContent,/0\n1\n4/);
for(const [example,pattern] of [["error",/not declared/],["syntax",/Expected ';'/],["lex",/Unexpected character/]]){
 get("example").value=example;get("example").onchange();assert.match(get("panel").textContent,pattern);
}
get("example").value="basic";get("example").onchange();tab(0);
const walk=n=>[n,...n.children.flatMap(walk)];
const row=walk(get("panel")).find(n=>n.tagName==="tr"&&n.textContent.includes("IDENTIFIER"));row.click();
assert.equal(get("source").value.slice(get("source").selectionStart,get("source").selectionEnd),"x");
get("source").value="print(99);";get("source").events.input.forEach(fn=>fn());assert.match(get("panel").textContent,/Compile the source/);
get("compile").click();tab(6);find(get("panelActions"),"Run VM").click();assert.match(get("panel").textContent,/99/);
tab(5);assert.match(get("panel").textContent,/Reference stack VM ISA/);
console.log("Standalone UI module integration checks passed (DOM harness; not a real browser).");
