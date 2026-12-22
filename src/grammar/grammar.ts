// Context-free grammar tools for the Grammar lab: FIRST, FOLLOW, LL(1), left recursion.
export const EPSILON="ε", END="$";
export interface Production { index:number; left:string; right:string[] }
export interface Grammar { start:string; nonterminals:string[]; terminals:string[]; productions:Production[]; warnings:string[] }
export class GrammarError extends Error { constructor(message:string){super(message);this.name="GrammarError";} }

const NAME=/^[A-Za-z_]\w*'*$/, MAX_TEXT=5000, MAX_PRODUCTIONS=200;
const PAIRS=new Set(["&&","||","==","!=","<=",">=","++","--"]);

export function buildGrammar(rules:[string,string[]][]):Grammar {
  if(rules.length>MAX_PRODUCTIONS) throw new GrammarError(`The grammar has more than ${MAX_PRODUCTIONS} productions.`);
  const nonterminals=[...new Set(rules.map(r=>r[0]))], known=new Set(nonterminals), seen=new Set<string>();
  const productions:Production[]=[];
  for(const [left,right] of rules) {
    const key=JSON.stringify([left,right]);
    if(!seen.has(key)) { seen.add(key); productions.push({index:productions.length+1,left,right}); }
  }
  const terminals=[...new Set(productions.flatMap(p=>p.right).filter(s=>!known.has(s)))];
  const warnings=terminals.filter(t=>/^[A-Z]\w*'*$/.test(t)).map(t=>`${t} has no rule, so it is treated as a terminal.`);
  return {start:nonterminals[0],nonterminals,terminals,productions,warnings};
}

// Accepts "S -> + S S | a" and also symbols written together, such as "E -> E+T".
export function parseGrammar(source:string):Grammar {
  if(source.length>MAX_TEXT) throw new GrammarError(`The grammar is longer than ${MAX_TEXT} characters.`);
  const lines=source.replace(/[′’]/g,"'").split(/\r?\n/).map((text,i)=>({text:text.trim(),line:i+1})).filter(l=>l.text&&!l.text.startsWith("#"));
  const raw:{left:string;body:string;line:number}[]=[];
  for(const {text,line} of lines) {
    if(/^\|(?!\|)/.test(text)&&raw.length) { raw.push({left:raw.at(-1)!.left,body:text.slice(1),line}); continue; }
    const m=text.match(/^(\S+?)\s*(?:->|→|::=)\s*(.*)$/);
    if(!m) throw new GrammarError(`Line ${line}: write a rule as  A -> x B | y`);
    if(!NAME.test(m[1])) throw new GrammarError(`Line ${line}: "${m[1]}" is not a valid name for a rule.`);
    raw.push({left:m[1],body:m[2],line});
  }
  if(!raw.length) throw new GrammarError("Write at least one rule, for example  S -> a S | b");
  const known=new Set(raw.map(r=>r.left));
  const rules=raw.flatMap(({left,body,line})=>body.split(/(?<!\|)\|(?!\|)/).map(part=>{
    const symbols=part.trim().split(/\s+/).filter(Boolean).flatMap(chunk=>splitChunk(chunk,known));
    if(symbols.includes(END)) throw new GrammarError(`Line ${line}: $ is reserved for the end of the input.`);
    if(symbols.length>1&&symbols.includes(EPSILON)) throw new GrammarError(`Line ${line}: ε must stand alone.`);
    return [left,symbols.filter(s=>s!==EPSILON)] as [string,string[]];
  }));
  return buildGrammar(rules);
}

function splitChunk(chunk:string,known:Set<string>):string[] {
  if(known.has(chunk)) return [chunk];
  if(/^(ε|λ|epsilon)$/i.test(chunk)) return [EPSILON];
  const out:string[]=[];
  for(let i=0;i<chunk.length;) {
    const rest=chunk.slice(i);
    const word=rest.match(/^[A-Z]'*/)?.[0];
    const next=word&&known.has(word)?word
      :rest.match(/^[a-z0-9_]+/)?.[0]??rest.match(/^[A-Za-z_]\w*'*/)?.[0]??(PAIRS.has(rest.slice(0,2))?rest.slice(0,2):[...rest][0]);
    out.push(next==="λ"?EPSILON:next); i+=next.length;
  }
  return out;
}

export function formatGrammar(g:Grammar):string {
  return g.nonterminals.map(n=>`${n} → ${g.productions.filter(p=>p.left===n).map(p=>p.right.join(" ")||EPSILON).join(" | ")}`).join("\n");
}
export const formatProduction=(p:Production)=>`${p.left} → ${p.right.join(" ")||EPSILON}`;

export interface Sets { first:Map<string,Set<string>>; follow:Map<string,Set<string>> }
export function firstOf(symbols:string[],first:Map<string,Set<string>>):Set<string> {
  const out=new Set<string>();
  for(const s of symbols) {
    const f=first.get(s)??new Set([s]);
    for(const t of f) if(t!==EPSILON) out.add(t);
    if(!f.has(EPSILON)) return out;
  }
  return out.add(EPSILON);
}
export function computeSets(g:Grammar):Sets {
  const first=new Map(g.nonterminals.map(n=>[n,new Set<string>()])), follow=new Map(g.nonterminals.map(n=>[n,new Set<string>()]));
  const settle=(pass:(add:(to:Set<string>,items:Iterable<string>)=>void)=>void)=>{
    for(let changed=true;changed;) { changed=false; pass((to,items)=>{for(const i of items) if(!to.has(i)) { to.add(i); changed=true; }}); }
  };
  settle(add=>g.productions.forEach(p=>add(first.get(p.left)!,firstOf(p.right,first))));
  follow.get(g.start)!.add(END);
  settle(add=>g.productions.forEach(p=>p.right.forEach((s,i)=>{
    const to=follow.get(s); if(!to) return;
    const after=firstOf(p.right.slice(i+1),first);
    add(to,[...after].filter(t=>t!==EPSILON));
    if(after.has(EPSILON)) add(to,follow.get(p.left)!);
  })));
  return {first,follow};
}

export interface LL1 { table:Map<string,Map<string,Production[]>>; conflicts:{left:string;terminal:string;productions:Production[]}[] }
export function buildLL1(g:Grammar,{first,follow}=computeSets(g)):LL1 {
  const table=new Map(g.nonterminals.map(n=>[n,new Map<string,Production[]>()]));
  for(const p of g.productions) {
    const f=firstOf(p.right,first), on=new Set([...f].filter(t=>t!==EPSILON));
    if(f.has(EPSILON)) for(const t of follow.get(p.left)!) on.add(t);
    for(const t of on) { const row=table.get(p.left)!; row.set(t,[...(row.get(t)??[]),p]); }
  }
  const conflicts=[...table].flatMap(([left,row])=>[...row].filter(([,ps])=>ps.length>1).map(([terminal,productions])=>({left,terminal,productions})));
  return {table,conflicts};
}

export interface TraceStep { stack:string[]; input:string[]; action:string }
export function predictiveParse(g:Grammar,tokens:string[],{table}:LL1=buildLL1(g)):{accepted:boolean;steps:TraceStep[]} {
  const stack=[END,g.start], input=[...tokens,END], known=new Set(g.nonterminals), steps:TraceStep[]=[];
  // Left recursion never reaches a table without conflicts, but a conflicted one could loop.
  for(let i=0,guard=0;guard<5000;guard++) {
    const top=stack.at(-1)!, next=input[i], note=(action:string)=>steps.push({stack:[...stack],input:input.slice(i),action});
    if(top===END&&next===END) { note("accept"); return {accepted:true,steps}; }
    if(known.has(top)) {
      const p=table.get(top)!.get(next)?.[0];
      if(!p) { note(`error: no rule for ${top} on ${next}`); return {accepted:false,steps}; }
      note(formatProduction(p)); stack.pop(); stack.push(...[...p.right].reverse());
    } else if(top===next) { note("match "+next); stack.pop(); i++; }
    else { note(`error: expected ${top}, found ${next}`); return {accepted:false,steps}; }
  }
  return {accepted:false,steps};
}

function leftEdges(g:Grammar):Map<string,Set<string>> {
  const {first}=computeSets(g), edges=new Map(g.nonterminals.map(n=>[n,new Set<string>()]));
  for(const p of g.productions) for(const s of p.right) {
    if(!edges.has(s)) break;
    edges.get(p.left)!.add(s);
    if(!first.get(s)!.has(EPSILON)) break;
  }
  return edges;
}
function reachable(from:string,edges:Map<string,Set<string>>):Set<string> {
  const seen=new Set<string>(), todo=[...edges.get(from)!];
  while(todo.length) { const n=todo.pop()!; if(!seen.has(n)) { seen.add(n); todo.push(...edges.get(n)!); } }
  return seen;
}
export function leftRecursive(g:Grammar):string[] {
  const edges=leftEdges(g); return g.nonterminals.filter(n=>reachable(n,edges).has(n));
}
export function removeLeftRecursion(g:Grammar):Grammar {
  const edges=leftEdges(g), reach=new Map(g.nonterminals.map(n=>[n,reachable(n,edges)]));
  const sameLoop=(a:string,b:string)=>reach.get(a)!.has(b)&&reach.get(b)!.has(a);
  const rules=new Map(g.nonterminals.map(n=>[n,g.productions.filter(p=>p.left===n).map(p=>p.right)]));
  const out:[string,string[]][]=[], names=new Set([...g.nonterminals,...g.terminals]);
  g.nonterminals.forEach((a,i)=>{
    // Indirect recursion: replace an earlier rule of the same loop by its alternatives.
    for(const b of g.nonterminals.slice(0,i)) if(sameLoop(a,b)) {
      const next=rules.get(a)!.flatMap(r=>r[0]===b?rules.get(b)!.map(x=>[...x,...r.slice(1)]):[r]);
      if(next.length>MAX_PRODUCTIONS) throw new GrammarError("Removing the left recursion makes this grammar too large.");
      rules.set(a,next);
    }
    const again=rules.get(a)!.filter(r=>r[0]===a&&r.length>1).map(r=>r.slice(1)), base=rules.get(a)!.filter(r=>r[0]!==a);
    if(!again.length) { rules.set(a,base.length?base:rules.get(a)!); rules.get(a)!.forEach(r=>out.push([a,r])); return; }
    if(!base.length) throw new GrammarError(`${a} never ends: every rule of ${a} starts with ${a}.`);
    let extra=a+"'"; while(names.has(extra)) extra+="'"; names.add(extra);
    rules.set(a,base.map(r=>[...r,extra]));
    rules.get(a)!.forEach(r=>out.push([a,r]));
    again.forEach(r=>out.push([extra,[...r,extra]])); out.push([extra,[]]);
  });
  const result=buildGrammar(out);
  if(leftRecursive(result).length) throw new GrammarError("This left recursion goes through an empty rule, which this tool cannot remove.");
  return result;
}
