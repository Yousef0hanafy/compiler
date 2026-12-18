import test from "node:test";
import assert from "node:assert/strict";
import {compileTarget} from "../src/compiler/index.ts";
import {executeTarget} from "../src/compiler/target/machine.ts";
import {executeIR} from "../src/compiler/ir/interpreter.ts";
for(const [name,source,expected] of [
 ["arithmetic","int x=5;int y=3;print(x+y*2);",["11"]],
 ["loop","int x=0;while(x<3){print(x);x=x+1;}",["0","1","2"]],
 ["branches","int x=0;while(x<3){if(x==1){print(9);}else{print(x);}x=x+1;}",["0","9","2"]],
 ["shadowing","int x=1;{int x=x+1;print(x);}print(x);",["2","1"]],
 ["logic","print(false&&(1/0==0));print(true||(1/0==0));",["false","true"]],
 ["empty","",[]],
 ["negative","print(-7/3);print(-7%3);",["-2","-1"]],
 ["large","print(99999999999999999999+1);",["100000000000000000000"]]
] as const)test("target "+name,()=>{
 const r=compileTarget(source);assert.ok(r.target&&r.optimization);
 const vm=executeTarget(r.target);assert.deepEqual(vm.output,expected);assert.deepEqual(vm.output,executeIR(r.optimization.program).output);assert.equal(vm.stackDepth,0);
});
test("target division by zero preserved",()=>{const r=compileTarget("print(1/0);");assert.ok(r.target);assert.throws(()=>executeTarget(r.target),/Division by zero/);});
test("target infinite loop bounded",()=>{const r=compileTarget("while(true){}");assert.ok(r.target);assert.throws(()=>executeTarget(r.target,50),/step limit/);});
test("semantic errors block target",()=>assert.equal(compileTarget("int x=true;").target,null));
