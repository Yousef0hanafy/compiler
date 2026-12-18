import test from "node:test";
import assert from "node:assert/strict";
import { tokenize, LexicalError } from "../src/compiler/lexer/lexer.ts";

test("declaration produces expected tokens", () => {
  assert.deepEqual(tokenize("int x = 5;").map(t => [t.type, t.lexeme]), [
    ["KEYWORD", "int"], ["IDENTIFIER", "x"], ["ASSIGN", "="],
    ["INTEGER", "5"], ["SEMICOLON", ";"], ["EOF", ""],
  ]);
});
test("longest match for comparison and logical operators", () => {
  assert.deepEqual(tokenize("a<=b && a!=5 || a==3").filter(t=>t.type==="OPERATOR").map(t=>t.lexeme), ["<=", "&&", "!=", "||", "=="]);
});
test("boolean literal and reserved keyword distinction", () => {
  assert.deepEqual(tokenize("bool true false trueValue").map(t=>t.type), ["KEYWORD", "BOOLEAN", "BOOLEAN", "IDENTIFIER", "EOF"]);
});
test("source positions across CRLF comments", () => {
  const source = "// comment\r\n  int x=5;";
  const t = tokenize(source)[0];
  assert.equal(t.line, 2);
  assert.equal(t.column, 3);
  assert.equal(source.slice(t.start, t.end), "int");
});
test("unknown symbol reports exact position", () => {
  assert.throws(() => tokenize("int x = @;"), e => e instanceof LexicalError && e.line===1 && e.column===9);
});
test("invalid mixed integer literal", () => {
  assert.throws(() => tokenize("123abc"), /Invalid integer literal/);
});
test("minus and division are operators; comment is skipped", () => {
  assert.deepEqual(tokenize("-5 / 2 // note").map(t=>t.lexeme), ["-", "5", "/", "2", ""]);
});
test("empty program contains EOF only", () => {
  assert.deepEqual(tokenize("").map(t=>t.type), ["EOF"]);
});
