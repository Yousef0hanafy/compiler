import {tokenize} from "../src/compiler/lexer/lexer.ts";
import {parse} from "../src/compiler/parser/parser.ts";
import {analyzeSemantics} from "../src/compiler/semantic/analyzer.ts";
import {generateIR} from "../src/compiler/ir/generator.ts";
import {optimizeIR} from "../src/compiler/optimizer/optimizer.ts";
import {formatInstruction} from "../src/compiler/ir/types.ts";
import {generateTarget,formatMachine,executeTarget} from "../src/compiler/target/machine.ts";
import {executeIR} from "../src/compiler/ir/interpreter.ts";
import {astView,parseView,countNodes} from "./tree.ts";
import {$,el,append,button,toggle,select,table as plainTable,drawTree,zoomBar,keepFocus} from "./dom.js";
import {renderDfa} from "./dfa-view.js";
import {renderStepper,stopPlaying} from "./stepper-view.js";
import {initLab,openLab} from "./grammar-lab.js";
import {colorize,visibleRange} from "./highlight.ts";
import {encodeSource,decodeSource} from "./share.ts";

const source=$("source"), panel=$("panel");
const examples={
 basic:"// Arithmetic and operator precedence\nint x = 5;\nint y = 3;\nint result = x + y * 2;\nprint(result);",
 loop:"int x = 0;\nwhile (x < 3) {\n  if (x == 1) {\n    print(x);\n  } else {\n    print(x * 2);\n  }\n  x = x + 1;\n}",
 logic:"bool flag = false;\nprint(flag && (1 / 0 == 0));\nprint(true || (1 / 0 == 0));",
 scope:"int x = 5;\n{\n  int x = x + 1;\n  print(x);\n}\nprint(x);",
 error:"int x = true;\nprint(unknown);\nbool flag = false;\nflag = 12;\nwhile (x) {\n  print(x);\n}",
 syntax:"int x = 5\nprint(x);",
 lex:"int x = @;",
 runtime:"int x = 10;\nint y = 2;\nprint(x / y);\ny = y - 2;\nprint(x / y);"
};
const phases=["Lexer","Parser","Semantic","IR","Optimizer","Target","Execution"];
const SOURCE_LIMIT=25000, TREE_LIMIT=1500, OUTPUT_LINES=500;
let stage=0, result={}, dirty=true, treeMode="ast", selection=null, execution=null;
let treePart="all", treeShort=true, treeZoom=null, errors=[], compileErrors=[], traced=null;
let lexMode="tokens", dfaToken=0, stepMode=false, stepShown=false;
const table=(headers,rows,cls="")=>plainTable(headers,rows,cls,trace);
function trace(node,span){
  if(!span||!Number.isFinite(span.start))return node;
  node.dataset.start=span.start;node.dataset.end=span.end;
  node.addEventListener("click",e=>{e.stopPropagation();selection=span;traced=span.end>span.start?span:null;source.setSelectionRange(span.start,span.end);paint();showLine(span.line);highlight();});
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
function lineOf(offset){return source.value.slice(0,offset).split("\n").length;}
function showLine(line){
 if(!line||!source.clientHeight)return;
 const y=(line-1)*24;
 if(y<source.scrollTop||y+24>source.scrollTop+source.clientHeight)source.scrollTop=Math.max(0,y-source.clientHeight/2);
}
function paint(){
 const text=source.value;
 const pieces=text.length>SOURCE_LIMIT?[{text,kind:"plain"}]:colorize(text,errors,traced);
 $("colors").replaceChildren(...pieces.map(p=>el("span","c-"+p.kind+(p.error?" c-error":"")+(p.traced?" c-traced":""),p.text)));
 const bad=new Set(errors.map(r=>lineOf(r.start)));
 $("lines").replaceChildren(...text.split("\n").map((_,i)=>el("div",bad.has(i+1)?"bad-line":"",i+1)));
}
function markErrors(spans){
 errors=spans.filter(s=>s&&Number.isFinite(s.start)).map(s=>visibleRange(source.value,s));
 paint();if(errors.length)showLine(lineOf(errors[0].start));
}
function updateLines(){const n=source.value.split("\n").length;errors=compileErrors=[];traced=null;paint();$("sourceInfo").textContent=`${n} lines · ${source.value.length} characters`;}
source.addEventListener("scroll",()=>{$("lines").scrollTop=source.scrollTop;$("colors").style.transform=`translate(${-source.scrollLeft}px,${-source.scrollTop}px)`;});
source.addEventListener("select",()=>{
 if(traced&&source.selectionStart===traced.start&&source.selectionEnd===traced.end)return;
 selection=null;if(traced){traced=null;paint();}highlight();
});
source.addEventListener("input",()=>{remember();dirty=true;result={};execution=null;selection=null;updateLines();render();showConsole(["Source changed. Compile to refresh results."],"dirty");});
source.addEventListener("keydown",e=>{if(e.key==="Tab"){e.preventDefault();source.setRangeText("  ",source.selectionStart,source.selectionEnd,"end");source.dispatchEvent(new Event("input"));}if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();compileAndShow();}});
$("copySource").onclick=async()=>{try{await navigator.clipboard.writeText(source.value);$("copySource").textContent="Copied";setTimeout(()=>$("copySource").textContent="Copy",1000);}catch{source.select();showConsole(["Select and copy the source with your browser."],"dirty");}};
// Saved in this browser only: the user's own code, and which program was open.
const store={
 get(key){try{return localStorage.getItem("compilerlab."+key);}catch{return null;}},
 set(key,value){try{localStorage.setItem("compilerlab."+key,value);}catch{/* private mode or full: keep working unsaved */}}
};
let mine=store.get("mine");
function remember(){
 mine=source.value;store.set("mine",mine);store.set("open","mine");
 $("mine").disabled=false;$("example").value="mine";clearLink();
}
function clearLink(){
 if(!globalThis.location?.hash?.startsWith("#code="))return;
 try{history.replaceState(null,"",location.href.split("#")[0]);}catch{/* some previews forbid address changes; the link then just stays visible */}
}
function open(name){
 source.value=name==="mine"?mine??"":examples[name];
 $("example").value=name;store.set("open",name);clearLink();treePart="all";updateLines();compile();
}
$("example").onchange=()=>open($("example").value);
function openLink(){
 const hash=globalThis.location?.hash??"";
 if(!hash.startsWith("#code="))return false;
 const code=decodeSource(hash.slice(6));
 if(code===null){clearLink();return false;}
 // The shared program stays in the link; it replaces saved code only if the user edits it.
 source.value=code;$("example").value="";treePart="all";updateLines();compile();return true;
}
globalThis.addEventListener?.("hashchange",openLink);
$("share").onclick=async()=>{
 const link=location.href.split("#")[0]+"#code="+encodeSource(source.value);
 const note=location.protocol==="file:"?" This is the offline copy, so the link opens only on this computer.":"";
 try{await navigator.clipboard.writeText(link);$("share").textContent="Link copied";setTimeout(()=>$("share").textContent="Share",1500);if(note)$("selectionInfo").textContent=note.trim();}
 catch{history.replaceState(null,"","#code="+encodeSource(source.value));$("selectionInfo").textContent="Copy the link from the address bar."+note;}
};
function compileAndShow(){
 compile();
 // On narrow screens the results are below the editor, so bring them into view.
 if(globalThis.matchMedia?.("(max-width:980px)").matches)
  $("results").scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"});
}
$("compile").onclick=compileAndShow;
$("prev").onclick=()=>{stage=Math.max(0,stage-1);render();};
$("next").onclick=()=>{stage=Math.min(phases.length-1,stage+1);render();};
function showConsole(lines,status="ok"){
 $("consoleBody").replaceChildren(...lines.map(t=>el("div","line",t)));
 $("compileStatus").className="pill "+(status==="error"?"error":status==="dirty"?"dirty":"");
 $("compileStatus").textContent=status==="error"?"Error":status==="dirty"?"Not compiled":"Compiled";
 $("consoleMeta").textContent=status==="ok"?"Reference VM · not course ISA":"";
}
function compile(){
 result={};execution=null;dirty=false;selection=null;traced=null;errors=compileErrors=[];
 try{
   if(source.value.length>SOURCE_LIMIT)throw new Error("Source exceeds the 25,000 character workbench limit.");
   result.tokens=tokenize(source.value);
   const parsed=parse(result.tokens);result.ast=parsed.ast;result.parseTree=parsed.parseTree;
   result.semantics=analyzeSemantics(result.ast);
   if(!result.semantics.valid){stage=2;showConsole(result.semantics.diagnostics.map(d=>`[${d.code}] Line ${d.span.line}:${d.span.column} · ${d.message}`),"error");markErrors(result.semantics.diagnostics.map(d=>d.span));compileErrors=errors;render();return;}
   result.ir=generateIR(result.ast,result.semantics);
   result.opt=optimizeIR(result.ir);
   result.target=generateTarget(result.opt.program);
   showConsole([`Compiled successfully · ${result.tokens.length-1} tokens · ${result.ir.instructions.length} IR instructions.`,`Optimized to ${result.opt.afterCount} instructions. Run the reference stack VM in Execution.`]);
   if(treePart!=="all"&&!result.ast.statements[treePart])treePart="all";
   paint();
 }catch(e){
   const phase=!result.tokens?0:!result.ast?1:!result.semantics?2:!result.ir?3:4;
   stage=phase;
   result.error={phase,message:e.message,span:e.token??null};
   if(!result.error.span&&e.line&&e.column){let pos=0,line=1;while(line<e.line&&pos<source.value.length){if(source.value[pos++]==="\n")line++;}pos+=e.column-1;result.error.span={start:pos,end:pos+1,line:e.line,column:e.column};}
   markErrors([result.error.span]);compileErrors=errors;showConsole([e.message],"error");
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
function render(){keepFocus(draw);}
function draw(){
 stopPlaying();
 if(stepShown){stepShown=false;follow(null);}
 $("phases").replaceChildren(...phases.map((p,i)=>{
   const status=phaseStatus(i),b=button("",()=>{stage=i;render();},"phase"+(i===stage?" active":""));
   b.dataset.key="phase-"+i;b.setAttribute("aria-current",i===stage?"step":"false");
   append(b,append(el("span","phase-top"),el("span","",String(i+1).padStart(2,"0")),el("span",status,status==="pass"?"✓":status==="fail"?"!":status==="pending"?"Pending":"")),el("span","phase-label",p));return b;
 }));
 const active=$("phases").children[stage];if(active?.offsetLeft!==undefined)$("phases").scrollLeft=active.offsetLeft-$("phases").offsetLeft-60;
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
function renderLexer(){
 const modes=el("div","inline-control");
 [["tokens","Tokens"],["dfa","DFA"]].forEach(([m,name])=>modes.append(toggle(name,lexMode===m,()=>{lexMode=m;render();})));$("panelActions").append(modes);
 if(lexMode==="dfa"){
  heading("Lexical analysis as a DFA","Choose a token and follow it character by character, from q0 to the state that accepts it.");
  renderDfa(panel,source.value,result.tokens,dfaToken,i=>{dfaToken=i;render();const t=result.tokens[i];follow(t);},trace);return;
 }
 heading("Lexical analysis","Source characters are classified into tokens. Select any row to locate it in the editor.");
 panel.append(stats([["Tokens",result.tokens.length-1],["Token categories",new Set(result.tokens.filter(t=>t.type!=="EOF").map(t=>t.type)).size]]));
 panel.append(table(["#","Lexeme","Token type","Line:Col"],result.tokens.map((t,i)=>({cells:[i,el("code","mono token-"+t.type,t.lexeme||"EOF"),el("span","tag",t.type),t.line+":"+t.column],span:t}))));
}
// Shows a piece of source without moving the user's cursor.
function follow(span,failed=false){
 traced=span&&span.end>span.start?{start:span.start,end:span.end}:null;
 errors=failed&&span?[visibleRange(source.value,span)]:compileErrors;
 paint();if(span)showLine(span.line);
}
function treeModel(){
 const short=treeMode==="cst"&&treeShort;
 if(treeMode==="ast")return astView(treePart==="all"?result.ast:result.ast.statements[treePart]);
 return parseView(treePart==="all"?result.parseTree:result.parseTree.children[treePart],short);
}
function renderParser(){
 heading("Syntax analysis",treeMode==="ast"?"The AST keeps only the meaning: each operator sits above its operands.":"The parse tree shows how the grammar rules produce every token.");
 const modes=el("div","inline-control");
 [["ast","AST"],["cst","Parse tree"]].forEach(([m,name])=>modes.append(toggle(name,treeMode===m,()=>{treeMode=m;treeZoom=null;render();})));
 modes.append(button("FIRST & FOLLOW",()=>{show("grammar");openLab("minilang","sets");}));
 $("panelActions").append(modes);
 const parts=[["all","Whole program"],...result.ast.statements.map((s,i)=>[String(i),`Line ${s.span.line}: ${source.value.slice(s.span.start,s.span.end).split("\n")[0].slice(0,34)}`])];
 const bar=append(el("div","tree-bar"),select("Part of the program to draw",parts,treePart,v=>{treePart=v==="all"?"all":+v;treeZoom=null;render();}));
 if(treeMode==="cst")bar.append(toggle("Skip single steps",treeShort,()=>{treeShort=!treeShort;treeZoom=null;render();}));
 panel.append(bar);
 const model=treeModel();
 if(countNodes(model)>TREE_LIMIT){panel.append(el("div","empty","This tree is too large to draw at once. Choose one statement from the list above."));return;}
 const scale=drawTree(panel,model,{zoom:treeZoom,label:treeMode==="ast"?"Abstract syntax tree":"Parse tree",link:trace});
 bar.append(zoomBar(scale,z=>{treeZoom=z;render();}));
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
function attempt(execute){
 try{return execute();}
 catch(e){return {error:e.message,span:e.span??null,output:e.output??[],steps:null,values:{}};}
}
function run(){
 const before=attempt(()=>executeIR(result.ir)),after=attempt(()=>executeIR(result.opt.program)),vm=attempt(()=>executeTarget(result.target));
 const failed=[vm,after,before].find(r=>r.error);
 const same=(a,b)=>JSON.stringify(a.output)===JSON.stringify(b.output);
 execution={before,after,vm,error:failed?.error??null,match:same(before,after)&&same(after,vm)};
 if(failed){
  markErrors([failed.span]);
  showConsole([...(vm.output.length?["Output before the error:",...clip(vm.output)]:[]),failed.error],"error");
 }else showConsole(["Reference VM output:",...clip(vm.output),`Before: ${before.steps} steps · After: ${after.steps} steps · Output ${execution.match?"matches":"differs"}.`],execution.match?"ok":"error");
 render();
}
function clip(lines){return lines.length>OUTPUT_LINES?[...lines.slice(0,OUTPUT_LINES),`… ${lines.length-OUTPUT_LINES} more lines`]:lines;}
function renderExecution(){
 $("panelActions").append(append(el("div","inline-control"),toggle("Step by step",stepMode,()=>{stepMode=!stepMode;render();}),button("▶ Run VM",()=>{stepMode=false;render();run();},"primary")));
 if(stepMode){
  stepShown=true;
  heading("Step by step","See what each machine instruction does to the stack and the memory. The matching code is marked in the editor.");
  renderStepper(panel,result.target,follow,span=>`Line ${span.line}: ${source.value.slice(span.start,span.end).split("\n")[0]}`);return;
 }
 heading("Execution","Compare the output of original IR, optimized IR, and reference stack VM.");
 if(!execution){panel.append(el("div","empty","Select Run VM to execute the compiled program."));return;}
 const {before,after,vm,match,error}=execution;
 const output=el("div","execution-output",clip(vm.output).join("\n")||"(no output)");
 if(error){
  const span=[vm,after,before].find(r=>r.error).span;
  panel.append(trace(el("div","diagnostic",error),span),el("h3","","Output before the error"),output);return;
 }
 panel.append(stats([["Original steps",before.steps],["Optimized steps",after.steps],["VM steps",vm.steps],["Output",match?"Matches":"Differs",match?"good":"bad"]]));
 panel.append(el("h3","","Program output"),output,el("h3","","Final variable values"),table(["Name","Slot","Before","After"],result.ir.slots.filter(s=>s.sourceName!==undefined).map(s=>({cells:[s.sourceName,s.name,before.values[s.name]??"—",after.values[s.name]??"—"]}))));
}
const VIEWS=["compiler","grammar","about"];
function show(name){
 if(name!=="compiler")stopPlaying();
 VIEWS.forEach(v=>{$("view-"+v).hidden=v!==name;$("tab-"+v).setAttribute("aria-current",v===name?"page":"false");});
 $("programTools").hidden=name!=="compiler";
}
VIEWS.forEach(v=>{$("tab-"+v).onclick=()=>{show(v);if(v==="grammar")openLab();else if(v==="compiler")render();};});
function theme(name){
 if(document.documentElement)document.documentElement.dataset.theme=name;
 $("theme").textContent=name==="light"?"Dark":"Light";$("theme").setAttribute("aria-label",`Switch to ${name==="light"?"dark":"light"} theme`);
 $("theme").onclick=()=>{const next=name==="light"?"dark":"light";store.set("theme",next);theme(next);};
}
theme(store.get("theme")==="light"?"light":"dark");
initLab(store);show("compiler");
$("mine").disabled=mine===null;
if(!openLink()){const last=store.get("open");open(last==="mine"&&mine!==null||Object.hasOwn(examples,last??"")?last:"basic");}
