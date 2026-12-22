import test from "node:test";
import assert from "node:assert/strict";
import {colorize,visibleRange} from "../web/highlight.ts";
import {encodeSource,decodeSource} from "../web/share.ts";
import {compileTarget} from "../src/compiler/index.ts";
import {executeIR} from "../src/compiler/ir/interpreter.ts";
import {executeTarget} from "../src/compiler/target/machine.ts";

const join=(s:string,e:{start:number;end:number}[]=[])=>colorize(s,e).map(p=>p.text).join("");
test("colouring never changes the source text",()=>{
  for(const s of ["","int x = 5; // note\nprint(x);\n","@ é \t $\n\n","int 1a = <>"])assert.equal(join(s),s);
});
test("colouring classifies words, numbers and comments",()=>{
  const by=new Map(colorize("int x = 5; // int 7",[]).map(p=>[p.text,p.kind]));
  assert.equal(by.get("int"),"keyword");assert.equal(by.get("5"),"number");
  assert.equal(by.get("x"),"name");assert.equal(by.get("// int 7"),"comment");
});
test("only the error range is marked",()=>{
  const s="int x = true;",marked=colorize(s,[{start:8,end:12}]).filter(p=>p.error);
  assert.equal(marked.map(p=>p.text).join(""),"true");assert.equal(join(s,[{start:8,end:12}]),s);
});
test("share code round-trips any text",()=>{
  for(const s of ["int x = 5;\nprint(x);","// مرحبا 🎓\nprint(1);",""]){
    const code=encodeSource(s);assert.match(code,/^[A-Za-z0-9_-]*$/);assert.equal(decodeSource(code),s);
  }
});
test("damaged share codes are rejected",()=>{assert.equal(decodeSource("%%%"),null);assert.equal(decodeSource("_w"),null);});
test("output printed before a run-time error is kept",()=>{
  const c=compileTarget("print(1);\nprint(2);\nprint(1 / 0);");
  const check=(e:any)=>{assert.match(e.message,/Division by zero at line 3/);assert.deepEqual(e.output,["1","2"]);return true;};
  assert.throws(()=>executeIR(c.ir!),check);assert.throws(()=>executeTarget(c.target!),check);
});
test("output printed before the step limit is kept",()=>{
  const c=compileTarget("while (true) { print(7); }");
  const check=(e:any)=>{assert.match(e.message,/step limit/);assert.ok(e.output.length>0);return true;};
  assert.throws(()=>executeIR(c.ir!,50),check);assert.throws(()=>executeTarget(c.target!,50),check);
});
test("an error at the end of input marks the last visible character",()=>{
  assert.deepEqual(visibleRange("int x = 5\n\n",{start:11,end:11}),{start:8,end:9});
  assert.deepEqual(visibleRange("int x = @;",{start:8,end:9}),{start:8,end:9});
  assert.deepEqual(visibleRange("",{start:0,end:0}),{start:0,end:0});
});
