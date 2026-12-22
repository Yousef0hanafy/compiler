import test from "node:test";
import assert from "node:assert/strict";
import {EDGES,STATES,runDfa} from "../src/compiler/lexer/dfa.ts";
import {tokenize} from "../src/compiler/lexer/lexer.ts";

const byDfa=(source:string)=>{
  const out:string[]=[];
  for(let at=0;at<source.length;){
    if(/\s/.test(source[at])){at++;continue;}
    const run=runDfa(source,at);if(!run.type)return null;
    if(run.type!=="comment")out.push(run.type+":"+source.slice(at,run.end));at=run.end;
  }
  return out;
};
const byLexer=(source:string)=>{try{return tokenize(source).filter(t=>t.type!=="EOF").map(t=>t.type+":"+t.lexeme);}catch{return null;}};

test("DFA is deterministic: at most one edge fits any character",()=>{
  for(const s of STATES)for(let c=1;c<256;c++)assert.ok(EDGES.filter(e=>e.from===s.id&&e.test(String.fromCharCode(c))).length<=1,s.id+" "+c);
});
test("DFA records the path of a token",()=>{
  assert.deepEqual(runDfa("x1 = 2").steps.map(s=>s.from+s.char+s.to),["q0xq1","q11q1"]);
  assert.equal(runDfa("<=").type,"OPERATOR");assert.equal(runDfa("while").type,"KEYWORD");assert.equal(runDfa("&").type,null);assert.equal(runDfa("12ab").type,null);
  assert.equal(runDfa("constructor").type,"IDENTIFIER");
});
test("DFA and the real lexer split 20,000 random texts the same way",()=>{
  const parts=["int","x","_a1","true","12","0","=","==","!","!=","<","<=",">","&","&&","|","||","/","//","+","-","*","%","(",")","{","}",";"," ","\n","\r\n","@","9z"];
  let seed=3,ok=0,bad=0;const random=(n:number)=>(seed=(seed*1103515245+12345)%2147483648)%n;
  for(let i=0;i<20000;i++){
    const s=Array.from({length:1+random(7)},()=>parts[random(parts.length)]).join("");
    const expected=byLexer(s);expected?ok++:bad++;assert.deepEqual(byDfa(s),expected,JSON.stringify(s));
  }
  assert.ok(ok>1000&&bad>1000,`${ok}/${bad}`);
});
