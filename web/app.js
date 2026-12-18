import {tokenize} from "../src/compiler/lexer/lexer.ts";
import {parse} from "../src/compiler/parser/parser.ts";
import {analyzeSemantics} from "../src/compiler/semantic/analyzer.ts";
import {generateIR} from "../src/compiler/ir/generator.ts";
import {optimizeIR} from "../src/compiler/optimizer/optimizer.ts";
import {formatInstruction} from "../src/compiler/ir/types.ts";
import {generateTarget,formatMachine,executeTarget} from "../src/compiler/target/machine.ts";
import {executeIR} from "../src/compiler/ir/interpreter.ts";

const $=id=>document.getElementById(id);
const source=$("source"), panel=$("panel");
const examples={
 basic:"// Arithmetic and operator precedence\nint x = 5;\nint y = 3;\nint result = x + y * 2;\nprint(result);",
 loop:"int x = 0;\nwhile (x < 3) {\n  if (x == 1) {\n    print(x);\n  } else {\n    print(x * 2);\n  }\n  x = x + 1;\n}",
 logic:"bool flag = false;\nprint(flag && (1 / 0 == 0));\nprint(true || (1 / 0 == 0));",
 scope:"int x = 5;\n{\n  int x = x + 1;\n  print(x);\n}\nprint(x);",
 error:"int x = true;\nprint(unknown);\nbool flag = false;\nflag = 12;\nwhile (x) {\n  print(x);\n}",
 syntax:"int x = 5\nprint(x);",
 lex:"int x = @;"
};
const phases=["Lexer","Parser","Semantic","IR","Optimizer","Target","Execution"];
let stage=0, result={}, dirty=true, treeMode="ast", selection=null, execution=null;
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
function append(parent,...children){parent.append(...children.filter(Boolean));return parent;}
function button(text,fn,cls="ghost"){const b=el("button",cls,text);b.onclick=fn;return b;}
function trace(node,span){
  if(!span||!Number.isFinite(span.start))return node;
  node.dataset.start=span.start;node.dataset.end=span.end;
  node.addEventListener("click",e=>{e.stopPropagation();selection=span;source.focus({preventScroll:true});source.setSelectionRange(span.start,span.end);highlight();});
  return node;
}
function highlight(){
  const start=selection?.start??source.selectionStart,end=selection?.end??source.selectionEnd;
  document.querySelectorAll("[data-start]").forEach(e=>{
    const a=+e.dataset.start,b=+e.dataset.end;
    e.classList.toggle("trace-active",start<end && a<end && b>start);
  });
  $("selectionInfo").textContent=end>start?`Source offsets ${start}–${end}`:"Select a token or node to trace it.";
}
function updateLines(){const n=source.value.split("\n").length;$("lines").textContent=Array.from({length:n},(_,i)=>i+1).join("\n");$("sourceInfo").textContent=`${n} lines · ${source.value.length} characters`;}
source.addEventListener("scroll",()=>$("lines").scrollTop=source.scrollTop);
source.addEventListener("select",()=>{selection=null;highlight();});
source.addEventListener("input",()=>{dirty=true;result={};execution=null;selection=null;updateLines();render();showConsole(["Source changed. Compile to refresh results."],"dirty");});
source.addEventListener("keydown",e=>{if(e.key==="Tab"){e.preventDefault();source.setRangeText("  ",source.selectionStart,source.selectionEnd,"end");source.dispatchEvent(new Event("input"));}if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();compile();}});
$("copySource").onclick=async()=>{try{await navigator.clipboard.writeText(source.value);$("copySource").textContent="Copied";setTimeout(()=>$("copySource").textContent="Copy",1000);}catch{source.select();showConsole(["Select and copy the source with your browser."],"dirty");}};
$("example").onchange=()=>{source.value=examples[$("example").value];updateLines();compile();};
$("compile").onclick=()=>compile();
$("prev").onclick=()=>{stage=Math.max(0,stage-1);render();};
$("next").onclick=()=>{stage=Math.min(phases.length-1,stage+1);render();};
function showConsole(lines,status="ok"){
 $("consoleBody").replaceChildren(...lines.map(t=>el("div","line",t)));
 $("compileStatus").className="pill "+(status==="error"?"error":status==="dirty"?"dirty":"");
 $("compileStatus").textContent=status==="error"?"Error":status==="dirty"?"Not compiled":"Compiled";
 $("consoleMeta").textContent=status==="ok"?"Reference VM · not course ISA":"";
}
function compile(){
 result={};execution=null;dirty=false;selection=null;
 try{
   if(source.value.length>25000)throw new Error("Source exceeds the 25,000 character workbench limit.");
   result.tokens=tokenize(source.value);
   const parsed=parse(result.tokens);result.ast=parsed.ast;result.parseTree=parsed.parseTree;
   result.semantics=analyzeSemantics(result.ast);
   if(!result.semantics.valid){stage=2;showConsole(result.semantics.diagnostics.map(d=>`[${d.code}] Line ${d.span.line}:${d.span.column} · ${d.message}`),"error");render();return;}
   result.ir=generateIR(result.ast,result.semantics);
   result.opt=optimizeIR(result.ir);
   result.target=generateTarget(result.opt.program);
   showConsole([`Compiled successfully · ${result.tokens.length-1} tokens · ${result.ir.instructions.length} IR instructions.`,`Optimized to ${result.opt.afterCount} instructions. Run the reference stack VM in Execution.`]);
   if(stage===5)stage=0;
 }catch(e){
   const phase=!result.tokens?0:!result.ast?1:!result.semantics?2:!result.ir?3:4;
   stage=phase;
   result.error={phase,message:e.message,span:e.token??null};
   if(!result.error.span&&e.line&&e.column){let pos=0,line=1;while(line<e.line&&pos<source.value.length){if(source.value[pos++]==="\n")line++;}pos+=e.column-1;result.error.span={start:pos,end:pos+1,line:e.line,column:e.column};}
   showConsole([e.message],"error");
 }
 render();
}
function phaseStatus(i){
 if(dirty)return "";
 if(result.error?.phase===i || i===2&&result.semantics&&!result.semantics.valid)return "fail";
 if(i===0&&result.tokens||i===1&&result.ast||i===2&&result.semantics?.valid||i===3&&result.ir||i===4&&result.opt)return "pass";
 if(i===5&&result.target)return "pass";
 if(i===6&&execution)return execution.error?"fail":"pass";
 return "";
}
function render(){
 $("phases").replaceChildren(...phases.map((p,i)=>{
   const status=phaseStatus(i),b=button("",()=>{stage=i;render();},"phase"+(i===stage?" active":""));
   b.setAttribute("aria-current",i===stage?"step":"false");
   append(b,append(el("span","phase-top"),el("span","",String(i+1).padStart(2,"0")),el("span",status,status==="pass"?"✓":status==="fail"?"!":status==="pending"?"Pending":"")),el("span","phase-label",p));return b;
 }));
 $("panelTitle").textContent=phases[stage].toUpperCase();$("panelActions").replaceChildren();panel.replaceChildren();
 $("prev").disabled=stage===0;$("next").disabled=stage===phases.length-1;$("stageIndex").textContent=`Stage ${stage+1} of ${phases.length}`;
 if(stage===5){renderTarget();highlight();return;}
 if(dirty){panel.append(el("div","empty","Compile the source to inspect this stage."));return;}
 if(result.error?.phase===stage){heading("Compilation error","The compiler stopped at this stage.");panel.append(trace(el("div","diagnostic",result.error.message),result.error.span));return;}
 if(stage===0&&result.tokens)renderLexer();
 else if(stage===1&&result.ast)renderParser();
 else if(stage===2&&result.semantics)renderSemantic();
 else if(stage===3&&result.ir)renderIR();
 else if(stage===4&&result.opt)renderOptimizer();
 else if(stage===6&&result.opt)renderExecution();
 else panel.append(el("div","empty","This stage was not reached. Resolve errors in earlier stages first."));
 highlight();
}
function heading(title,desc){panel.append(el("h2","",title),el("p","lead",desc));}
function stats(items){const s=el("div","stats");items.forEach(([name,value,cls])=>s.append(append(el("div","stat"),el("span","",name),el("strong",cls,value))));return s;}
function table(headers,rows,cls=""){
 const t=el("table",cls), head=el("thead"),tr=el("tr");
 headers.forEach(h=>tr.append(el("th","",h)));head.append(tr);t.append(head);
 const body=el("tbody");
 rows.forEach(r=>{const row=el("tr");r.cells.forEach(c=>row.append(append(el("td"),c instanceof Node?c:document.createTextNode(String(c)))));if(r.span)trace(row,r.span);body.append(row);});
 t.append(body);return append(el("div","table-wrap"),t);
}
function renderLexer(){
 heading("Lexical analysis","Source characters are classified into tokens. Select any row to locate it in the editor.");
 panel.append(stats([["Tokens",result.tokens.length-1],["Token categories",new Set(result.tokens.filter(t=>t.type!=="EOF").map(t=>t.type)).size]]));
 panel.append(table(["#","Lexeme","Token type","Line:Col"],result.tokens.map((t,i)=>({cells:[i,el("code","mono token-"+t.type,t.lexeme||"EOF"),el("span","tag",t.type),t.line+":"+t.column],span:t}))));
}
function astChildren(n){return Object.entries(n).flatMap(([k,v])=>{
 if(k==="span"||k==="nameSpan")return [];
 if(Array.isArray(v))return v.filter(x=>x&&typeof x==="object"&&x.kind);
 return v&&typeof v==="object"&&v.kind?[v]:[];
});}
function tree(n,mode){
 const li=el("li"),label=mode==="cst"?(n.kind==="token"?n.token.type:n.name):n.kind;
 const detail=mode==="cst"?(n.kind==="token"?n.token.lexeme||"EOF":""):[n.name,n.operator,n.raw,n.valueType,typeof n.value==="boolean"?String(n.value):""].filter(Boolean).join(" · ");
 const node=button(label,()=>{},"node");if(detail)node.append(el("em","",detail));trace(node,mode==="cst"&&n.kind==="token"?n.token:n.span);li.append(node);
 const children=mode==="cst"?(n.children??[]):astChildren(n);
 if(children.length){const ul=el("ul");children.forEach(c=>ul.append(tree(c,mode)));li.append(ul);}return li;
}
function renderParser(){
 heading("Syntax analysis","The recursive-descent parser produces a concrete parse tree and a simplified AST.");
 const controls=el("div","inline-control");["ast","cst"].forEach(m=>controls.append(button(m==="ast"?"AST":"Parse tree",()=>{treeMode=m;render();},"ghost"+(treeMode===m?" active":""))));$("panelActions").append(controls);
 panel.append(append(el("div","tree"),append(el("ul"),tree(treeMode==="ast"?result.ast:result.parseTree,treeMode))));
}
function renderSemantic(){
 const s=result.semantics;
 heading("Semantic analysis","Checks declarations, scope, type compatibility and boolean conditions.");
 panel.append(stats([["Symbols",s.symbols.length],["Scopes",s.scopes.length],["Errors",s.diagnostics.length,s.valid?"good":"bad"]]));
 if(!s.valid)s.diagnostics.forEach(d=>panel.append(trace(append(el("div","diagnostic",d.message),el("small","",d.code+" · "+d.span.line+":"+d.span.column)),d.span)));
 panel.append(el("h3","","Symbol table"),table(["Slot","Name","Type","Scope"],s.symbols.map(v=>({cells:[v.id,v.name,v.type,v.scopeId],span:v.declaration}))));
 panel.append(el("h3","","Scopes"),table(["ID","Parent","Block"],s.scopes.map(v=>({cells:[v.id,v.parentId??"—",v.label],span:v.span}))));
 panel.append(el("h3","","Resolved references"),table(["Symbol","Access","Location"],s.references.map(v=>({cells:[v.symbolId,v.kind,v.span.line+":"+v.span.column],span:v.span}))));
}
function codeTable(program){return table(["#","Instruction"],program.instructions.map((i,n)=>({cells:[n,formatInstruction(i)],span:i.span})),"code-table");}
function renderIR(){
 heading("Intermediate representation","Three-address code with unique variable slots, temporaries and control-flow labels.");
 panel.append(stats([["Instructions",result.ir.instructions.length],["Slots",result.ir.slots.length]]),codeTable(result.ir),el("h3","","Slot map"),table(["Slot","Type","Source"],result.ir.slots.map(s=>({cells:[s.name,s.type,s.sourceName??"temporary"]}))));
}
function renderOptimizer(){
 const o=result.opt;
 heading("Code optimization","Constant propagation and folding, branch simplification, reachability and dead temporary elimination.");
 const reduction=o.beforeCount?Math.round(100*(o.beforeCount-o.afterCount)/o.beforeCount):0;
 panel.append(stats([["Before",o.beforeCount],["After",o.afterCount],["Reduction",reduction+"%","good"]]));
 panel.append(append(el("div","comparison"),append(el("div"),el("h3","","Before"),codeTable(result.ir)),append(el("div"),el("h3","","After"),codeTable(o.program))));
 panel.append(el("h3","","Transformations"));
 panel.append(o.changes.length?table(["Technique","Before","After"],o.changes.map(c=>({cells:[c.technique,c.before,c.after??"removed"],span:c.span}))):el("p","lead","No eligible transformations."));
}
function renderTarget(){
 heading("Target code generation","Lower optimized three-address code into executable stack-machine instructions.");
 panel.append(el("div","note","Reference stack VM ISA; the course-specific Simple Computer ISA has not been supplied and is not claimed to be compatible."));
 if(!result.target){panel.append(el("div","empty","Compile a valid program first."));return;}
 panel.append(stats([["Instructions",result.target.instructions.length],["Memory slots",result.target.slots.length]]));
 panel.append(table(["PC","Instruction","IR #"],result.target.instructions.map((i,n)=>({cells:[n,formatMachine(i),i.irIndex],span:i.span})),"code-table"));
}
function run(){
 try{
  const before=executeIR(result.ir,20000),after=executeIR(result.opt.program,20000),vm=executeTarget(result.target,80000);
  execution={before,after,vm,match:JSON.stringify(before.output)===JSON.stringify(after.output)&&JSON.stringify(after.output)===JSON.stringify(vm.output)};
  showConsole(["Reference VM output:",...after.output,`Before: ${before.steps} steps · After: ${after.steps} steps · Output ${execution.match?"matches":"differs"}.`],execution.match?"ok":"error");
 }catch(e){execution={error:e.message};showConsole([e.message],"error");}
 render();
}
function renderExecution(){
 heading("Execution","Compare the output of original IR, optimized IR, and reference stack VM.");
 $("panelActions").append(button("▶ Run VM",run,"primary"));
 if(!execution){panel.append(el("div","empty","Select Run VM to execute the compiled program."));return;}
 if(execution.error){panel.append(el("div","diagnostic",execution.error));return;}
 const {before,after,vm,match}=execution;
 panel.append(stats([["Original steps",before.steps],["Optimized steps",after.steps],["VM steps",vm.steps],["Output",match?"Matches":"Differs",match?"good":"bad"]]));
 panel.append(el("h3","","Program output"),el("div","execution-output",after.output.join("\n")||"(no output)"),el("h3","","Final variable values"),table(["Name","Slot","Before","After"],result.ir.slots.filter(s=>s.sourceName!==undefined).map(s=>({cells:[s.sourceName,s.name,before.values[s.name]??"—",after.values[s.name]??"—"]}))));
}
source.value=examples.basic;updateLines();compile();
