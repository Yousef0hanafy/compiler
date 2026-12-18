import { tokenize } from "./lexer/lexer.ts";
import { parse } from "./parser/parser.ts";
import { analyzeSemantics } from "./semantic/analyzer.ts";

// Syntax-only API, useful for inspecting independently of semantic errors.
export function analyze(source: string) {
  const tokens = tokenize(source);
  const { ast, parseTree } = parse(tokens);
  return { tokens, ast, parseTree };
}

export function compileFrontend(source: string) {
  const syntax = analyze(source);
  const semantics = analyzeSemantics(syntax.ast);
  return { ...syntax, semantics };
}

import { generateIR } from "./ir/generator.ts";

export function compileToIR(source: string) {
  const frontend=compileFrontend(source);
  return { ...frontend, ir: frontend.semantics.valid ? generateIR(frontend.ast,frontend.semantics) : null };
}

import { optimizeIR } from "./optimizer/optimizer.ts";

export function compileOptimized(source: string) {
  const compiled=compileToIR(source);
  return {...compiled, optimization:compiled.ir?optimizeIR(compiled.ir):null};
}

import {generateTarget} from "./target/machine.ts";
export function compileTarget(source:string){
 const compiled=compileOptimized(source);
 return {...compiled,target:compiled.optimization?generateTarget(compiled.optimization.program):null};
}
