import test from "node:test";
import assert from "node:assert/strict";
import {parseGrammar,computeSets,buildLL1,predictiveParse,leftRecursive,removeLeftRecursion,formatGrammar,GrammarError,type Grammar} from "../src/grammar/grammar.ts";
import {parseString,splitInput,derivation,leaves,type TreeNode} from "../src/grammar/derive.ts";
import {SAMPLES} from "../src/grammar/samples.ts";
import {tokenize} from "../src/compiler/lexer/lexer.ts";
import {parse} from "../src/compiler/parser/parser.ts";
import type {Token} from "../src/compiler/lexer/token.ts";

const sample=(k:string)=>parseGrammar(SAMPLES[k].grammar);
const set=(s?:Set<string>)=>[...s!].sort().join(" ");
const accepts=(g:Grammar,text:string)=>parseString(g,splitInput(text,g)).accepted;
const show=(n:TreeNode):string=>n.symbol+(n.children.length?`(${n.children.map(show).join(" ")})`:"");
function* words(alphabet:string[],length:number):Generator<string[]> {
  if(!length){yield [];return;}
  for(const w of words(alphabet,length-1))for(const a of alphabet)yield [...w,a];
}
const language=(g:Grammar,alphabet:string[],max:number)=>{const out:string[]=[];for(let n=0;n<=max;n++)for(const w of words(alphabet,n))if(parseString(g,w).accepted)out.push(w.join(" "));return out;};

test("exam question: derivations and parse tree of +a*aa match the model answer",()=>{
  const g=sample("prefix"),{trees}=parseString(g,splitInput("+a*aa",g));
  const steps=(side:"left"|"right")=>derivation(trees[0],g,side).map(s=>s.form.join(" "));
  assert.deepEqual(steps("left"),["S","+ S S","+ a S","+ a * S S","+ a * a S","+ a * a a"]);
  assert.deepEqual(steps("right"),["S","+ S S","+ S * S S","+ S * S a","+ S * a a","+ a * a a"]);
  assert.equal(show(trees[0]),"S(+ S(a) S(* S(a) S(a)))");assert.equal(trees.length,1);
});
test("exam question: the listed example strings are accepted, others are not",()=>{
  const g=sample("prefix");
  for(const s of ["a","+aa","*aa","+a*aa","*a+aa"])assert.ok(accepts(g,s),s);
  for(const s of ["","aa","a+a","+a","+aaa"])assert.ok(!accepts(g,s),s);
});
test("FIRST and FOLLOW of the textbook expression grammar",()=>{
  const {first,follow}=computeSets(sample("ll1"));
  assert.deepEqual(["E","E'","T","T'","F"].map(n=>set(first.get(n))),["( id","+ ε","( id","* ε","( id"]);
  assert.deepEqual(["E","E'","T","T'","F"].map(n=>set(follow.get(n))),["$ )","$ )","$ ) +","$ ) +","$ ) * +"]);
});
test("LL(1) table: textbook grammar has no conflict, left-recursive and ambiguous ones do",()=>{
  assert.equal(buildLL1(sample("ll1")).conflicts.length,0);
  for(const k of ["recursive","ambiguous","dangling"])assert.ok(buildLL1(sample(k)).conflicts.length>0,k);
  const cell=buildLL1(sample("ll1")).table.get("T'")!.get("+")!;assert.deepEqual(cell.map(p=>p.right),[[]]);
});
test("predictive parsing records stack, input and action",()=>{
  const {accepted,steps}=predictiveParse(sample("ll1"),["id"]);
  assert.ok(accepted);assert.deepEqual(steps.map(s=>s.action),["E → T E'","T → F T'","F → id","match id","T' → ε","E' → ε","accept"]);
  assert.match(predictiveParse(sample("ll1"),["id","id"]).steps.at(-1)!.action,/^error/);
});
test("ambiguity: two different trees with the same leaves",()=>{
  for(const [k,text] of [["ambiguous","id+id*id"],["dangling","if c then if c then x else x"]]){
    const g=sample(k),tokens=splitInput(text,g),{trees}=parseString(g,tokens);
    assert.equal(trees.length,2);assert.notEqual(show(trees[0]),show(trees[1]));trees.forEach(t=>assert.deepEqual(leaves(t),tokens));
  }
  assert.equal(parseString(sample("recursive"),["id","+","id","*","id"]).trees.length,1);
});
test("cycles and empty rules end safely",()=>{
  const g=parseGrammar("S -> S | A S | a\nA -> ε"),{accepted,trees}=parseString(g,["a"]);
  assert.ok(accepted);assert.equal(trees.length,2);trees.forEach(t=>assert.deepEqual(leaves(t),["a"]));
  assert.ok(accepts(parseGrammar("S -> a S b | "),""));
});
test("left recursion is found and removed without changing the language",()=>{
  const cases:[string,string[],number][]=[[SAMPLES.recursive.grammar,["id","+","*"],5],["S -> A a | b\nA -> A c | S d | e",["a","b","c","d","e"],5],["E -> E + E | x",["+","x"],6]];
  for(const [text,alphabet,max] of cases){
    const g=parseGrammar(text),h=removeLeftRecursion(g);
    assert.ok(leftRecursive(g).length);assert.deepEqual(leftRecursive(h),[]);
    const words=language(g,alphabet,max);assert.ok(words.length>1);assert.deepEqual(language(h,alphabet,max),words);
  }
  assert.equal(formatGrammar(removeLeftRecursion(sample("recursive"))),"E → T E'\nE' → + T E' | ε\nT → F T'\nT' → * F T' | ε\nF → ( E ) | id");
  assert.equal(buildLL1(removeLeftRecursion(sample("recursive"))).conflicts.length,0);
});
test("grammar text: compact writing, continued lines and clear errors",()=>{
  assert.equal(formatGrammar(parseGrammar("E->E+T|T\nT->id\n  | (E)")),"E → E + T | T\nT → id | ( E )");
  assert.deepEqual(parseGrammar("S -> a || B").terminals,["a","||","B"]);
  assert.match(parseGrammar("S -> B").warnings[0],/B has no rule/);
  for(const bad of ["","S a","S -> $","S -> a ε"," 1 -> a"])assert.throws(()=>parseGrammar(bad),GrammarError,bad);
  assert.throws(()=>splitInput("a?",sample("prefix")),/position 2/);
});
test("MiniLang grammar is LL(1) and agrees with the app's real parser",()=>{
  const g=sample("minilang"),ll1=buildLL1(g);assert.deepEqual(ll1.conflicts,[]);
  const lexemes:Record<string,string>={id:"x",num:"1"},terminals=g.terminals;
  const real=(word:string[])=>{const source=word.map(t=>lexemes[t]??t).join(" ");try{parse(tokenize(source));return true;}catch{return false;}};
  let seed=7;const random=(n:number)=>(seed=(seed*1103515245+12345)%2147483648)%n;
  const valid=["int id = id + num * num ;","if ( id < num ) { print ( id ) ; } else { }","while ( ! id && true || false ) { id = - num % ( id ) ; { } }","bool id = id == num != id >= num ;",""].map(s=>s.split(" ").filter(Boolean));
  let yes=0,no=0;
  for(let i=0;i<4000;i++){
    const word=[...valid[random(valid.length)]];
    for(let k=random(3);k>0;k--){const at=random(word.length+1);[()=>word.splice(at,1),()=>word.splice(at,0,terminals[random(terminals.length)]),()=>word.splice(at,1,terminals[random(terminals.length)])][random(3)]();}
    const expected=real(word);expected?yes++:no++;
    assert.equal(predictiveParse(g,word,ll1).accepted,expected,word.join(" "));
    if(i%80===0)assert.equal(parseString(g,word).accepted,expected,word.join(" "));
  }
  assert.ok(yes>300&&no>300,`${yes}/${no}`);
});
