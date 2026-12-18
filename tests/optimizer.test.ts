import test from "node:test";
import assert from "node:assert/strict";
import { compileOptimized } from "../src/compiler/index.ts";
import { executeIR } from "../src/compiler/ir/interpreter.ts";
import { formatInstruction } from "../src/compiler/ir/types.ts";
import { optimizeIR } from "../src/compiler/optimizer/optimizer.ts";
import type { IRProgram } from "../src/compiler/ir/types.ts";

function compile(source:string){
  const result=compileOptimized(source);
  assert.ok(result.ir && result.optimization);
  return {ir:result.ir,opt:result.optimization};
}
function equivalent(source:string, expected?:string[]){
  const {ir,opt}=compile(source);
  const before=executeIR(ir), after=executeIR(opt.program);
  assert.deepEqual(after.output,before.output);
  if(expected) assert.deepEqual(after.output,expected);
  for(const slot of ir.slots.filter(s=>s.sourceName!==undefined)) assert.equal(after.values[slot.name],before.values[slot.name]);
  assert.ok(opt.afterCount<=opt.beforeCount);
  return opt;
}
test("constant folding propagation and dead temporaries",()=>{
  const opt=equivalent("int x=5;int y=3;int result=x+y*2;print(result);",["11"]);
  assert.deepEqual(opt.program.instructions.map(formatInstruction),["v0 = 5","v1 = 3","v2 = 11","print 11"]);
  assert.equal(opt.beforeCount,6);assert.equal(opt.afterCount,4);
  for(const technique of ["Constant propagation","Constant folding","Dead temporary elimination"])assert.ok(opt.changes.some(c=>c.technique===technique));
});
test("pure print expression collapses to one instruction",()=>{
  const opt=equivalent("print(5+3*2);",["11"]);
  assert.deepEqual(opt.program.instructions.map(formatInstruction),["print 11"]);
});
test("constant branch removes unreachable trapping code",()=>{
  const opt=equivalent("if(false){print(1/0);}else{print(7);}",["7"]);
  assert.ok(!opt.program.instructions.some(i=>i.op==="binary"&&i.operator==="/"));
  assert.ok(opt.changes.some(c=>c.technique==="Unreachable code elimination"));
});
test("true branch never executes else",()=>equivalent("if(true){print(1);}else{print(2);}",["1"]));
test("short-circuit control flow retained",()=>equivalent("print(false&&(1/0==0));print(true||(1/0==0));",["false","true"]));
test("loop condition not folded from initial variable value",()=>equivalent("int x=0;while(x<4){print(x);x=x+1;}",["0","1","2","3"]));
test("loop-carried assignment and branch merge",()=>equivalent("int x=0;int y=10;while(x<3){if(x==1){y=y+5;}else{y=y-2;}x=x+1;}print(y);",["11"]));
test("shadowing preserves distinct user slots",()=>equivalent("int x=1;{int x=x+1;print(x);}print(x);",["2","1"]));
test("negative division and remainder preserve reference semantics",()=>equivalent("print(-7/3);print(-7%3);",["-2","-1"]));
test("large and leading-zero integer operations",()=>equivalent("print(0005==5);print(999999999999999999999+1);",["true","1000000000000000000000"]));
test("reachable division by zero is not folded away",()=>{
  const {ir,opt}=compile("print(3/0);");
  assert.throws(()=>executeIR(ir),/Division by zero/);
  assert.throws(()=>executeIR(opt.program),/Division by zero/);
});
test("dead temporary that might trap is preserved",()=>{
  const span={start:0,end:0,line:1,column:1};
  const ir:IRProgram={slots:[{name:"t0",type:"int"}],instructions:[{op:"binary",dest:"t0",operator:"/",left:{kind:"int",value:"1"},right:{kind:"int",value:"0"},span}]};
  const opt=optimizeIR(ir);
  assert.equal(opt.afterCount,1);
  assert.throws(()=>executeIR(opt.program),/Division by zero/);
});
test("optimizer is idempotent and does not mutate input",()=>{
  const {ir,opt}=compile("print(2+3*4);");
  assert.equal(ir.instructions.length,3);
  const second=optimizeIR(opt.program);
  assert.deepEqual(second.program,opt.program);
  assert.equal(second.changes.length,0);
});
test("semantic errors block optimization",()=>assert.equal(compileOptimized("int x=true;").optimization,null));
test("zero-iteration while and infinite loop preserve behavior",()=>{
  equivalent("while(false){print(1/0);}print(9);",["9"]);
  const {opt}=compile("while(true){}");
  assert.throws(()=>executeIR(opt.program,20),/step limit/);
});
test("empty input",()=>equivalent("",[]));
test("several deterministic mixed programs remain equivalent",()=>{
  for(let a=0;a<8;a++)for(let b=1;b<5;b++){
    equivalent(`int x=${a};int y=${b};print(x*y+2);if(x<y){print(x-y);}else{print(x/y);}`);
  }
});
