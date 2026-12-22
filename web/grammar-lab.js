import {$,el,append,button,toggle,select,table,drawTree,zoomBar,keepFocus} from "./dom.js";
import {parseGrammar,computeSets,buildLL1,predictiveParse,leftRecursive,removeLeftRecursion,formatGrammar,formatProduction,END,EPSILON} from "../src/grammar/grammar.ts";
import {parseString,splitInput,derivation} from "../src/grammar/derive.ts";
import {SAMPLES} from "../src/grammar/samples.ts";

const TABS=[["derive","Derivation & tree"],["sets","FIRST & FOLLOW"],["table","LL(1) table"],["trace","LL(1) steps"]];
let tab="derive",which=0,zoom=null,store,timer,mine=null;
const view=(n)=>({label:n.symbol,kind:n.terminal?"leaf":"operator",span:null,children:n.children.map(view)});

export function openLab(sample,nextTab){
 if(sample)load(sample);
 if(nextTab)tab=nextTab;
 draw();
}
function load(name){
 const [grammar,input]=name==="mine"?mine:[SAMPLES[name].grammar,SAMPLES[name].input];
 $("grammarText").value=grammar;$("grammarInput").value=input;
 $("grammarSample").value=name;which=0;zoom=null;store.set("lab.open",name);
}
// The user's own grammar is kept apart, so opening an example never replaces it.
function keepMine(){
 mine=[$("grammarText").value,$("grammarInput").value];store.set("lab.mine",JSON.stringify(mine));store.set("lab.open","mine");
 mineOption.disabled=false;$("grammarSample").value="mine";which=0;zoom=null;
}
let mineOption;
export function initLab(savedStore){
 store=savedStore;
 $("grammarSample").replaceChildren(...[["mine","My grammar"],...Object.entries(SAMPLES).map(([k,s])=>[k,s.name])].map(([v,t])=>{const o=el("option","",t);o.value=v;if(v==="mine")mineOption=o;return o;}));
 $("grammarSample").onchange=()=>{load($("grammarSample").value);draw();};
 for(const id of ["grammarText","grammarInput"])$(id).addEventListener("input",()=>{
  // Trying another string on an example is not a new grammar.
  if(id==="grammarText"||$("grammarSample").value==="mine")keepMine();
  which=0;zoom=null;clearTimeout(timer);timer=setTimeout(draw,150);
 });
 for(const [id,text] of [["addArrow","→ "],["addEpsilon","ε"]])$(id).onclick=()=>{
  const t=$("grammarText");t.setRangeText(text,t.selectionStart,t.selectionEnd,"end");t.focus();t.dispatchEvent(new Event("input"));
 };
 try{const saved=JSON.parse(store.get("lab.mine"));if(Array.isArray(saved)&&saved.length===2&&saved.every(s=>typeof s==="string"))mine=saved;}catch{/* nothing usable was saved */}
 mineOption.disabled=!mine;
 const last=store.get("lab.open")??"";load(last==="mine"&&mine||Object.hasOwn(SAMPLES,last)?last:"prefix");
}
const symbols=list=>[...list].sort((a,b)=>(a===EPSILON||a===END)-(b===EPSILON||b===END)).join("  ");
function draw(){keepFocus(redraw);}
function redraw(){
 const panel=$("labPanel"),tools=$("labTools"),notes=$("labNotes");
 $("labTabs").replaceChildren(...TABS.map(([id,name])=>toggle(name,tab===id,()=>{tab=id;draw();})));
 panel.replaceChildren();tools.replaceChildren();notes.replaceChildren();
 let g;
 try{g=parseGrammar($("grammarText").value);}catch(e){panel.append(el("div","diagnostic",e.message));return;}
 g.warnings.forEach(w=>notes.append(el("div","note",w)));
 const recursive=leftRecursive(g);
 if(recursive.length){
  notes.append(el("div","note",`Left-recursive: ${recursive.join(", ")}. A top-down LL(1) parser cannot use this grammar as it is.`));
  tools.append(button("Remove left recursion",()=>{
   try{$("grammarText").value=formatGrammar(removeLeftRecursion(g));keepMine();draw();}
   catch(e){notes.append(el("div","diagnostic",e.message));}
  }));
 }
 if(tab==="sets")drawSets(panel,g);else if(tab==="table")drawTable(panel,g);else{
  let tokens;
  try{tokens=splitInput($("grammarInput").value,g);}catch(e){panel.append(el("div","diagnostic",e.message));return;}
  (tab==="derive"?drawDerivation:drawTrace)(panel,g,tokens);
 }
}
function title(panel,text,lead){panel.append(el("h2","",text),el("p","lead",lead));}
function drawDerivation(panel,g,tokens){
 const {accepted,trees}=parseString(g,tokens),text=tokens.join(" ")||EPSILON;
 title(panel,"Derivation and parse tree",`Starting from ${g.start}, one rule is applied at each step.`);
 if(!accepted){panel.append(el("div","diagnostic",`${text}  is not in the language of this grammar.`));return;}
 panel.append(el("div",trees.length>1?"note":"success",trees.length>1?`${text}  is in the language, and it has more than one parse tree, so this grammar is ambiguous.`:`${text}  is in the language, with exactly one parse tree.`));
 which=Math.min(which,trees.length-1);
 const known=new Set(g.nonterminals),grid=el("div","comparison");
 for(const [side,name] of [["left","Leftmost derivation"],["right","Rightmost derivation"]]){
  const list=el("ol","derivation");
  derivation(trees[which],g,side).forEach((s,n)=>{
   const line=el("li");line.append(el("span","arrow",n?"⇒":""));
   const form=el("span","form");
   s.form.forEach((x,i)=>form.append(el("span",(known.has(x)?"nt":"t")+(n&&i>=s.from&&i<s.from+s.count?" new":""),x)));
   line.append(form);if(s.rule)line.append(el("small","",formatProduction(s.rule)));list.append(line);
  });
  grid.append(append(el("div"),el("h3","",name),append(el("div","derivation-box"),list)));
 }
 const bar=el("div","tree-bar");bar.append(el("h3","","Parse tree"));
 if(trees.length>1)bar.append(append(el("div","inline-control"),...trees.map((_,i)=>toggle("Tree "+(i+1),which===i,()=>{which=i;zoom=null;draw();}))));
 panel.append(bar);
 const scale=drawTree(panel,view(trees[which]),{zoom,label:"Parse tree of "+text});
 bar.append(zoomBar(scale,z=>{zoom=z;draw();}));panel.append(grid);
}
function drawSets(panel,g){
 const {first,follow}=computeSets(g);
 title(panel,"FIRST and FOLLOW","FIRST: the terminals a rule can begin with. FOLLOW: the terminals that can come right after it. $ is the end of the input.");
 panel.append(table(["Rule","FIRST","FOLLOW"],g.nonterminals.map(n=>({cells:[n,symbols(first.get(n)),symbols(follow.get(n))]})),"code-table sets"));
 panel.append(el("h3","","Productions"),table(["#","Production"],g.productions.map(p=>({cells:[p.index,formatProduction(p)]})),"code-table"));
}
function verdict(conflicts){
 return conflicts.length?el("div","note",`Not LL(1): ${conflicts.length} ${conflicts.length===1?"cell has":"cells have"} more than one production.`):el("div","success","This grammar is LL(1): no cell has more than one production.");
}
function drawTable(panel,g){
 const {table:cells,conflicts}=buildLL1(g),columns=[...g.terminals,END];
 title(panel,"LL(1) parsing table","Row: the rule on top of the stack. Column: the next input symbol. An empty cell is a syntax error.");
 panel.append(verdict(conflicts));
 panel.append(table(["",...columns],g.nonterminals.map(n=>({cells:[el("b","",n),...columns.map(c=>{
  const rules=cells.get(n).get(c)??[],box=el("div",rules.length>1?"conflict":"");rules.forEach(p=>box.append(el("div","",formatProduction(p))));return box;
 })]})),"code-table ll1"));
}
function drawTrace(panel,g,tokens){
 const ll1=buildLL1(g);
 title(panel,"LL(1) parsing steps","The top of the stack is on the right.");
 panel.append(verdict(ll1.conflicts));
 if(ll1.conflicts.length){panel.append(el("div","empty","The steps need a grammar without conflicts. Remove left recursion if it is offered, or see the LL(1) table for the cells to fix."));return;}
 const {accepted,steps}=predictiveParse(g,tokens,ll1);
 panel.append(table(["#","Stack","Input","Action"],steps.map((s,i)=>({cells:[i+1,s.stack.join(" "),s.input.join(" "),s.action],cls:i===steps.length-1?(accepted?"row-good":"row-bad"):""})),"code-table trace"));
}
