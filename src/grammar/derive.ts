import { EPSILON, GrammarError, type Grammar, type Production } from "./grammar.ts";

export interface TreeNode { symbol:string; terminal:boolean; children:TreeNode[] }
export interface Derivation { form:string[]; from:number; count:number; rule:Production|null }
export interface ParseOutcome { accepted:boolean; trees:TreeNode[] }
export const MAX_TOKENS=40;

export function splitInput(text:string,g:Grammar):string[] {
  const terminals=[...g.terminals].sort((a,b)=>b.length-a.length), out:string[]=[];
  if(/^\s*(ε|λ)?\s*$/.test(text)) return out;
  for(let i=0;i<text.length;) {
    if(/\s/.test(text[i])) { i++; continue; }
    const t=terminals.find(t=>text.startsWith(t,i));
    if(!t) throw new GrammarError(`"${[...text.slice(i)][0]}" at position ${i+1} is not a terminal of this grammar.`);
    out.push(t); i+=t.length;
  }
  if(out.length>MAX_TOKENS) throw new GrammarError(`The string has more than ${MAX_TOKENS} symbols.`);
  return out;
}

interface Choice { rule:Production; cuts:number[] }
// Works for every context-free grammar, including ambiguous and left-recursive ones:
// decide for each rule and each part of the input whether it matches, shortest parts first.
export function parseString(g:Grammar,tokens:string[]):ParseOutcome {
  const n=tokens.length, rules=new Map(g.nonterminals.map(a=>[a,g.productions.filter(p=>p.left===a)]));
  const chosen=new Map<string,Choice>(), key=(a:string,i:number,j:number)=>`${i},${j},${a}`;
  function ways(rule:Production,i:number,j:number,limit:number):Choice[] {
    const found:Choice[]=[], dead=new Set<number>(), right=rule.right;
    const walk=(dot:number,at:number,cuts:number[]):boolean=>{
      if(dot===right.length) { if(at===j) found.push({rule,cuts:[...cuts]}); return at===j; }
      const id=dot*(n+1)+at; if(dead.has(id)) return false;
      let any=false;
      const go=(to:number)=>{cuts.push(to);if(walk(dot+1,to,cuts))any=true;cuts.pop();};
      if(!rules.has(right[dot])) { if(at<j&&tokens[at]===right[dot]) go(at+1); }
      else for(let to=dot===right.length-1?j:at;to<=j&&found.length<limit;to++) if(chosen.has(key(right[dot],at,to))) go(to);
      if(!any&&found.length<limit) dead.add(id);
      return any;
    };
    walk(0,i,[]); return found.slice(0,limit);
  }
  for(let length=0;length<=n;length++) for(let i=0;i+length<=n;i++) for(let changed=true;changed;) {
    changed=false;
    for(const a of g.nonterminals) if(!chosen.has(key(a,i,i+length))) for(const rule of rules.get(a)!) {
      const [way]=ways(rule,i,i+length,1);
      if(way) { chosen.set(key(a,i,i+length),way); changed=true; break; }
    }
  }
  if(!chosen.has(key(g.start,0,n))) return {accepted:false,trees:[]};

  function build(a:string,i:number,j:number,swap?:{at:string;choice:Choice;used:boolean}):TreeNode {
    const id=key(a,i,j); let choice=chosen.get(id)!;
    if(swap&&!swap.used&&swap.at===id) { choice=swap.choice; swap.used=true; }
    let at=i;
    const children=choice.rule.right.map((s,k)=>{const from=at;at=choice.cuts[k];return rules.has(s)?build(s,from,at,swap):{symbol:s,terminal:true,children:[]};});
    return {symbol:a,terminal:false,children:children.length?children:[{symbol:EPSILON,terminal:true,children:[]}]};
  }
  const trees=[build(g.start,0,n)];
  // A second way to match any part that the tree uses means a second tree.
  const seen=new Set<string>(), todo:[string,number,number][]=[[g.start,0,n]];
  while(todo.length) {
    const [a,i,j]=todo.pop()!, id=key(a,i,j); if(seen.has(id)) continue; seen.add(id);
    const all:Choice[]=[]; for(const rule of rules.get(a)!) { all.push(...ways(rule,i,j,2-all.length)); if(all.length>1) break; }
    if(all.length>1) {
      const first=chosen.get(id)!, other=all.find(c=>c.rule!==first.rule||c.cuts.join()!==first.cuts.join())!;
      trees.push(build(g.start,0,n,{at:id,choice:other,used:false})); break;
    }
    let at=i; all[0].rule.right.forEach((s,k)=>{const from=at;at=all[0].cuts[k];if(rules.has(s))todo.push([s,from,at]);});
  }
  return {accepted:true,trees};
}

export function derivation(tree:TreeNode,g:Grammar,side:"left"|"right"):Derivation[] {
  const byText=new Map(g.productions.map(p=>[JSON.stringify([p.left,p.right]),p]));
  let form=[tree]; const steps:Derivation[]=[{form:[tree.symbol],from:0,count:1,rule:null}];
  for(;;) {
    const at=side==="left"?form.findIndex(n=>!n.terminal):form.findLastIndex(n=>!n.terminal);
    if(at<0) return steps;
    const node=form[at], added=node.children.filter(c=>c.symbol!==EPSILON);
    form=[...form.slice(0,at),...added,...form.slice(at+1)];
    steps.push({form:form.length?form.map(n=>n.symbol):[EPSILON],from:at,count:added.length,rule:byText.get(JSON.stringify([node.symbol,added.map(c=>c.symbol)]))!});
  }
}
export const leaves=(n:TreeNode):string[]=>n.children.length?n.children.flatMap(leaves):n.symbol===EPSILON?[]:[n.symbol];
