import { readFileSync } from "node:fs";
import { compileOptimized } from "./compiler/index.ts";
import { formatInstruction } from "./compiler/ir/types.ts";
import { executeIR } from "./compiler/ir/interpreter.ts";
import type { ParseTreeNode } from "./compiler/parser/parser.ts";

function printTree(node: ParseTreeNode, indent = ""): void {
  if (node.kind === "token") {
    console.log(indent + node.token.type + ": " + JSON.stringify(node.token.lexeme));
  } else {
    console.log(indent + node.name);
    node.children.forEach(child => printTree(child, indent + "  "));
  }
}

const path = process.argv[2] ?? "examples/basic.mini";
try {
  const source = readFileSync(path, "utf8");
  const { tokens, ast, parseTree, semantics, ir, optimization } = compileOptimized(source);
  console.log("Source code:\n" + source);
  console.log("--- TOKENS ---");
  console.table(tokens);
  console.log("--- PARSE TREE ---");
  printTree(parseTree);
  console.log("--- AST ---");
  console.log(JSON.stringify(ast, null, 2));
  console.log("--- SYMBOL TABLE ---");
  console.table(semantics.symbols.map(s => ({
    id: s.id, name: s.name, type: s.type, scope: s.scopeId,
    line: s.declaration.line, column: s.declaration.column
  })));
  console.log("--- SCOPES ---");
  console.table(semantics.scopes.map(s => ({ id: s.id, parent: s.parentId, label: s.label })));
  console.log("--- SEMANTIC ANALYSIS ---");
  if (semantics.valid && ir) {
    console.log("Passed: no semantic errors.");
    console.log("--- THREE-ADDRESS CODE ---");
    console.table(ir.slots);
    ir.instructions.forEach((i,n)=>console.log(String(n).padStart(3),formatInstruction(i)));
    console.log("--- REFERENCE IR EXECUTION (not target ISA) ---");
    const result=executeIR(ir);
    result.output.forEach(line=>console.log(line));
    console.log("Executed IR steps:",result.steps);
    if (optimization) {
      console.log("--- OPTIMIZED TAC ---");
      optimization.program.instructions.forEach((i,n)=>console.log(String(n).padStart(3),formatInstruction(i)));
      console.log(`Instructions: ${optimization.beforeCount} -> ${optimization.afterCount}`);
      console.table(optimization.changes.map(c=>({technique:c.technique,before:c.before,after:c.after})));
      const optimized=executeIR(optimization.program);
      console.log("Optimized output:",optimized.output.join(", "));
      console.log("Reference outputs match:",JSON.stringify(result.output)===JSON.stringify(optimized.output));
    }
  }
  else {
    for (const d of semantics.diagnostics) {
      console.error(`[${d.code}] ${d.message} (line ${d.span.line}, column ${d.span.column})`);
    }
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
