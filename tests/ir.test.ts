import test from "node:test";
import assert from "node:assert/strict";
import {compileToIR} from "../src/compiler/index.ts";
import {executeIR} from "../src/compiler/ir/interpreter.ts";
import {formatInstruction} from "../src/compiler/ir/types.ts";
const compile=(source:string)=>{
  const result=compileToIR(source);
  assert.ok(result.ir);
  return result.ir;
};
const run=(s:string)=>executeIR(compile(s)).output;
test("expected arithmetic TAC",()=>{
  const ir=compile("int x=5; int y=3; int result=x+y*2; print(result);");
  assert.deepEqual(ir.instructions.map(formatInstruction),["v0 = 5","v1 = 3","t0 = v1 * 2","t1 = v0 + t0","v2 = t1","print v2"]);
  assert.deepEqual(executeIR(ir).output,["11"]);
});
test("precedence, unary, integer division and modulo",()=>assert.deepEqual(run("print((5+3)*2); print(-5/2); print(8%3);"),["16","-2","2"]));
test("if/else takes only selected branch",()=>assert.deepEqual(run("if(false){print(1/0);}else{print(2);} if(true){print(3);}"),["2","3"]));
test("while loop updates state and checks condition on each iteration",()=>assert.deepEqual(run("int x=0; while(x<3){print(x);x=x+1;}"),["0","1","2"]));
test("nested loops and branches",()=>assert.deepEqual(run("int x=0;while(x<3){if(x==1){print(10);}else{print(x);}x=x+1;}"),["0","10","2"]));
test("shadowed bindings have distinct slots",()=>assert.deepEqual(run("int x=1;{int x=x+1;print(x);x=9;print(x);}print(x);"),["2","9","1"]));
test("parenthesized identifiers resolve to symbol",()=>assert.deepEqual(run("int x=3;print((x));"),["3"]));
test("short circuit AND skips trapping RHS",()=>assert.deepEqual(run("print(false && (1/0==0));"),["false"]));
test("short circuit OR skips trapping RHS",()=>assert.deepEqual(run("print(true || (1/0==0));"),["true"]));
test("logical operands evaluate when necessary",()=>assert.deepEqual(run("print(true && false);print(false || true);print(!false);"),["false","true","true"]));
test("short circuit conditions inside loop",()=>assert.deepEqual(run("int x=0;while(x<2 && true){print(x);x=x+1;}"),["0","1"]));
test("runtime division by zero has location",()=>assert.throws(()=>run("print(1/0);"),/Division by zero at line 1/));
test("step limit protects from infinite loops",()=>assert.throws(()=>executeIR(compile("while(true){}"),20),/step limit/));
test("semantic errors block IR generation",()=>assert.equal(compileToIR("int x=true;").ir,null));
test("large integer precision preserved in reference interpreter",()=>assert.deepEqual(run("print(99999999999999999999+1);"),["100000000000000000000"]));
test("all generated jumps have labels",()=>{
  const ir=compile("while(false){if(true){print(1);}else{print(2);}}");
  const labels=ir.instructions.filter(i=>i.op==="label").map(i=>i.name);
  for(const i of ir.instructions)if(i.op==="jump"||i.op==="branchFalse")assert.ok(labels.includes(i.target));
});
test("empty program executes zero instructions",()=>assert.equal(executeIR(compile("")).steps,0));
test("boolean comparison and equality",()=>assert.deepEqual(run("print(1<=2);print(true!=false);print(3>=4);"),["true","true","false"]));
