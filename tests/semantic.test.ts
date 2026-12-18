import test from "node:test";
import assert from "node:assert/strict";
import { compileFrontend } from "../src/compiler/index.ts";

const semantic = (source: string) => compileFrontend(source).semantics;
const codes = (source: string) => semantic(source).diagnostics.map(d=>d.code);

test("valid arithmetic, declarations, assignment and print", () => {
  const r = semantic("int x=5; int y=3; int result=x+y*2; print(result);");
  assert.equal(r.valid,true);
  assert.deepEqual(r.symbols.map(s=>[s.name,s.type,s.scopeId]), [["x","int","scope0"],["y","int","scope0"],["result","int","scope0"]]);
});
test("reject mismatched initializer and assignment", () => {
  assert.deepEqual(codes("int x=true; bool y=false; y=1;"),["TYPE_MISMATCH","TYPE_MISMATCH"]);
});
test("use-before-declaration and unknown assignment", () => {
  assert.deepEqual(codes("print(x); x=1; int x=2;"),["UNDECLARED_VARIABLE","UNDECLARED_VARIABLE"]);
});
test("duplicate declarations in same block", () => {
  const r=semantic("int x=1; bool x=true;");
  assert.deepEqual(r.diagnostics.map(d=>d.code),["DUPLICATE_DECLARATION"]);
  assert.equal(r.symbols.length,1);
});
test("shadowing resolves reads and writes to correct symbol", () => {
  const r=semantic("int x=1; { bool x=true; print(x); x=false; } print(x); x=2;");
  assert.equal(r.valid,true);
  assert.deepEqual(r.references.map(x=>[x.symbolId,x.kind]),[["v1","read"],["v1","write"],["v0","read"],["v0","write"]]);
  assert.equal(r.scopes[1].parentId,"scope0");
});
test("sibling scopes cannot see each other's variables", () => {
  assert.deepEqual(codes("if(true){ int x=1; } else { print(x); } print(x);"),["UNDECLARED_VARIABLE","UNDECLARED_VARIABLE"]);
});
test("inner initializer reads outer binding", () => {
  const r=semantic("int x=1; { int x=x+1; print(x); }");
  assert.equal(r.valid,true);
  assert.deepEqual(r.references.map(x=>x.symbolId),["v0","v1"]);
});
test("self-initialization without outer binding fails", () => {
  assert.deepEqual(codes("int x=x+1;"),["UNDECLARED_VARIABLE"]);
});
test("requires boolean condition in if/while", () => {
  assert.deepEqual(codes("if(1){} while(0){}"),["INVALID_CONDITION","INVALID_CONDITION"]);
});
test("valid nested control flow and comparisons", () => {
  assert.equal(semantic("int x=0; while(x<3){ if(x==1){print(x);} else {print(x*2);} x=x+1; }").valid,true);
});
test("arithmetic on bool rejected and no downstream cascade", () => {
  assert.deepEqual(codes("int x=true+5;"),["INVALID_OPERAND"]);
});
test("logical and relational operators require correct types", () => {
  assert.deepEqual(codes("bool p=1&&true; bool q=false<2;"),["INVALID_OPERAND","INVALID_OPERAND"]);
});
test("equality requires matching types", () => {
  assert.deepEqual(codes("bool eq=1==true;"),["INVALID_OPERAND"]);
  assert.equal(semantic("bool eq=true==false;").valid,true);
});
test("unary operator checks", () => {
  assert.deepEqual(codes("bool a=!5; int b=-false;"),["INVALID_OPERAND","INVALID_OPERAND"]);
  assert.equal(semantic("bool a=!false; int b=-5;").valid,true);
});
test("multiple independent diagnostics retain source location", () => {
  const r=semantic("int x=true;\nprint(y);");
  assert.deepEqual(r.diagnostics.map(d=>[d.code,d.span.line,d.span.column]),[["TYPE_MISMATCH",1,7],["UNDECLARED_VARIABLE",2,7]]);
});
test("valid expression types emitted for visualizer", () => {
  const r=semantic("bool answer=1<2;");
  assert.equal(r.expressionTypes.find(x=>x.kind==="BinaryExpression")?.type,"bool");
});
test("loop block variable not accessible outside", () => {
  assert.deepEqual(codes("while(false) { int x=2; } print(x);"),["UNDECLARED_VARIABLE"]);
});
test("analyze both operands for independent unknown variables", () => {
  assert.deepEqual(codes("print(a+b);"),["UNDECLARED_VARIABLE","UNDECLARED_VARIABLE"]);
});
test("empty program still includes global scope", () => {
  const r=semantic("");
  assert.equal(r.valid,true);
  assert.equal(r.scopes.length,1);
});
