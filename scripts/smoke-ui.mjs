// Minimal DOM harness: verifies compiled standalone module wiring, not browser layout.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const ids=new Map();
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.events={};this.value="";this.selectionStart=0;this.selectionEnd=0;this.className="";this.text="";this.style={};this.classList={toggle:()=>{}};}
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
 createElementNS:(_,tag)=>new Element(tag),
 createTextNode(text){const n=new Element("text");n.textContent=text;return n;},
 querySelectorAll:()=>[],
};
const html=readFileSync("dist/CompilerLab.html","utf8");
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
await import("data:text/javascript;base64,"+Buffer.from(script).toString("base64"));
const get=id=>ids.get(id), tab=n=>get("phases").children[n].click();
const all=n=>[n,...n.children.flatMap(all)];
const find=(n,txt)=>n.tagName==="button"&&n.textContent.includes(txt)?n:n.children.map(c=>find(c,txt)).find(Boolean);
assert.match(get("consoleBody").textContent,/Compiled successfully/);
tab(1);const nodes=()=>all(get("panel")).filter(n=>n.tagName==="text").map(n=>n.textContent);
assert.deepEqual(nodes(),["program","int =","int =","int =","print","x","5","y","3","result","+","result","x","*","y","2"]);
tab(0);find(get("panelActions"),"DFA").click();assert.match(get("panel").textContent,/q0iq1nq1tq1accepts KEYWORD/);find(get("panelActions"),"Tokens").click();tab(1);
find(get("panelActions"),"Parse tree").click();assert.ok(nodes().includes("printStmt")&&!nodes().includes("logicalOr"));
find(get("panel"),"Skip single steps").click();assert.ok(nodes().includes("logicalOr"));
tab(2);assert.match(get("panel").textContent,/Symbol table/);
tab(4);assert.match(get("panel").textContent,/33%/);
tab(5);get("compile").click();assert.match(get("panelTitle").textContent,/TARGET/);
tab(6);find(get("panelActions"),"Run VM").click();assert.match(get("panel").textContent,/11/);
get("example").value="loop";get("example").onchange();find(get("panelActions"),"Run VM").click();assert.match(get("panel").textContent,/0\n1\n4/);
for(const [example,pattern] of [["error",/not declared/],["syntax",/Expected ';'/],["lex",/Unexpected character/]]){
 get("example").value=example;get("example").onchange();assert.match(get("panel").textContent,pattern);
 assert.ok(all(get("colors")).some(n=>n.className.includes("c-error")));
}
get("example").value="error";get("example").onchange();tab(0);find(get("panelActions"),"DFA").click();find(get("panel"),"Token →").click();
assert.ok(all(get("colors")).some(n=>n.className.includes("c-error")));find(get("panelActions"),"Tokens").click();
get("example").value="runtime";get("example").onchange();tab(6);find(get("panelActions"),"Run VM").click();
assert.match(get("panel").textContent,/Division by zero at line 5.*Output before the error5/);
get("example").value="basic";get("example").onchange();tab(0);
const walk=n=>[n,...n.children.flatMap(walk)];
const row=walk(get("panel")).find(n=>n.tagName==="tr"&&n.textContent.includes("IDENTIFIER"));row.click();
assert.equal(get("source").value.slice(get("source").selectionStart,get("source").selectionEnd),"x");
get("source").value="print(99);";get("source").events.input.forEach(fn=>fn());assert.match(get("panel").textContent,/Compile the source/);
get("compile").click();tab(6);find(get("panelActions"),"Run VM").click();assert.match(get("panel").textContent,/99/);
tab(5);assert.match(get("panel").textContent,/Reference stack VM ISA/);
tab(6);find(get("panelActions"),"Step by step").click();assert.match(get("panel").textContent,/Step 1 · PUSHI 99: Push the value 99/);
for(let i=0;i<3;i++)find(get("panel"),"Next").click();assert.match(get("panel").textContent,/Finished after 3 steps.*99/);
find(get("panel"),"Back").click();assert.match(get("panel").textContent,/Step 3 · HALT: Stop the program.Line 1: print\(99\);/);
tab(1);find(get("panelActions"),"FIRST").click();assert.equal(get("view-compiler").hidden,true);assert.match(get("labPanel").textContent,/elsePartelse  ε/);
get("grammarSample").value="prefix";get("grammarSample").onchange();find(get("labTabs"),"Derivation").click();assert.match(get("labPanel").textContent,/exactly one parse tree/);
get("grammarText").value="S -> a";get("grammarText").events.input.forEach(fn=>fn());
get("grammarSample").value="ll1";get("grammarSample").onchange();get("grammarSample").value="mine";get("grammarSample").onchange();assert.equal(get("grammarText").value,"S -> a");
get("tab-compiler").onclick();assert.equal(get("view-compiler").hidden,false);
console.log("Standalone UI module integration checks passed (DOM harness; not a real browser).");
