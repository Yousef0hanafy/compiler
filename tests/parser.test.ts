import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/compiler/index.ts";
import { SyntaxError } from "../src/compiler/parser/parser.ts";
import type { Expression } from "../src/compiler/ast/nodes.ts";
import type { ParseTreeNode } from "../src/compiler/parser/parser.ts";

const expr = (source: string): Expression => {
  const stmt = analyze("print(" + source + ");").ast.statements[0];
  assert.equal(stmt.kind, "Print");
  if (stmt.kind !== "Print") throw new Error("Expected print");
  return stmt.expression;
};
function shape(node: Expression): unknown {
  switch (node.kind) {
    case "BinaryExpression": return [node.operator, shape(node.left), shape(node.right)];
    case "UnaryExpression": return [node.operator, shape(node.operand)];
    case "Identifier": return node.name;
    case "IntegerLiteral": return node.raw;
    case "BooleanLiteral": return node.value;
  }
}
test("multiplication binds before addition", () => {
  assert.deepEqual(shape(expr("x + y * 2")), ["+", "x", ["*", "y", "2"]]);
});
test("parentheses override precedence", () => {
  assert.deepEqual(shape(expr("(x + y) * 2")), ["*", ["+", "x", "y"], "2"]);
});
test("subtraction associates left to right", () => {
  assert.deepEqual(shape(expr("9 - 3 - 2")), ["-", ["-", "9", "3"], "2"]);
});
test("logical, equality and relational precedence", () => {
  assert.deepEqual(shape(expr("!flag || a < 5 && b == 1")), ["||", ["!", "flag"], ["&&", ["<","a","5"], ["==","b","1"]]]);
});
test("recursive unary operators and modulo", () => {
  assert.deepEqual(shape(expr("--x % 3")), ["%", ["-", ["-", "x"]], "3"]);
});
test("declaration, assignment and print", () => {
  const {ast}=analyze("int x=1; x=x+1; print(x);");
  assert.deepEqual(ast.statements.map(s=>s.kind), ["Declaration","Assignment","Print"]);
});
test("nested while, if, else and block", () => {
  const stmt=analyze("while (x<5) { if (x==2) { print(x); } else { x=x+1; } }").ast.statements[0];
  assert.equal(stmt.kind,"While");
  if(stmt.kind!=="While") return;
  const inner=stmt.body.statements[0];
  assert.equal(inner.kind,"If");
  if(inner.kind==="If") assert.equal(inner.elseBlock?.statements[0].kind,"Assignment");
});
test("concrete parse tree preserves every token in order", () => {
  const {tokens,parseTree}=analyze("int x=(5+2);");
  function flatten(node:ParseTreeNode):string[] {
    return node.kind==="token"?[node.token.lexeme]:node.children.flatMap(flatten);
  }
  assert.deepEqual(flatten(parseTree),tokens.map(t=>t.lexeme));
});
test("AST source span includes parentheses", () => {
  const source="print((1+2)*3);";
  const stmt=analyze(source).ast.statements[0];
  if(stmt.kind!=="Print" || stmt.expression.kind!=="BinaryExpression") throw Error("Unexpected AST");
  assert.equal(source.slice(stmt.expression.left.span.start,stmt.expression.left.span.end),"(1+2)");
});
test("missing semicolon reports location", () => {
  assert.throws(()=>analyze("int x=5\nprint(x);"),e=>e instanceof SyntaxError && e.token.line===2 && e.token.column===1 && /Expected ';'/.test(e.message));
});
test("missing closing brace reports EOF", () => {
  assert.throws(()=>analyze("if (true) { print(1);"),e=>e instanceof SyntaxError && /Expected '}'/.test(e.message));
});
test("missing operand reports syntax error", () => {
  assert.throws(()=>analyze("int x = 5 + ;"),/Expected expression/);
});
test("unbraced control body rejected", () => {
  assert.throws(()=>analyze("while(true) print(1);"),/Expected '\{'/);
});
test("semantic errors deliberately left for next stage", () => {
  assert.doesNotThrow(()=>analyze("int x = true; print(missing);"));
});
test("integer text preserved without lossy JS number conversion", () => {
  assert.deepEqual(shape(expr("9999999999999999999999")), "9999999999999999999999");
});
test("empty program parses correctly", () => {
  assert.deepEqual(analyze("").ast.statements, []);
});
