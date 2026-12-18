import type { Program, Expression, Statement, Span, ValueType } from "../ast/nodes.ts";
import type { SemanticResult } from "../semantic/analyzer.ts";
import type { IRProgram, Instruction, Operand } from "./types.ts";

const key = (s: Span) => s.start + ":" + s.end;
const slot = (name: string): Operand => ({kind:"slot",name});
const boolean = (value: boolean): Operand => ({kind:"bool",value});

export function generateIR(program: Program, semantics: SemanticResult): IRProgram {
  if (!semantics.valid) throw new Error("IR generation requires successful semantic analysis.");
  const instructions: Instruction[] = [];
  const slots: IRProgram["slots"] = semantics.symbols.map(s=>({name:s.id,type:s.type,sourceName:s.name}));
  const references = new Map(semantics.references.map(r=>[key(r.span)+":"+r.kind,r.symbolId]));
  const declarations = new Map(semantics.symbols.map(s=>[key(s.declaration),s.id]));
  const types = new Map(semantics.expressionTypes.map(t=>[key(t.span),t.type]));
  let tempCount = 0, labelCount = 0;
  const label = () => "L" + labelCount++;
  function temp(type: ValueType): string {
    const name = "t" + tempCount++;
    slots.push({name,type});
    return name;
  }
  function lookup(map: Map<string,string>, id: string): string {
    const result = map.get(id);
    if (!result) throw new Error("Missing symbol binding for " + id);
    return result;
  }
  function expression(node: Expression): Operand {
    const span = node.span;
    switch(node.kind) {
      case "IntegerLiteral": return {kind:"int",value:node.raw};
      case "BooleanLiteral": return boolean(node.value);
      case "Identifier": return slot(lookup(references,key(span)+":read"));
      case "UnaryExpression": {
        const operand = expression(node.operand);
        const dest = temp(types.get(key(span))!);
        instructions.push({op:"unary",dest,operator:node.operator,operand,span});
        return slot(dest);
      }
      case "BinaryExpression": {
        if (node.operator === "&&" || node.operator === "||") {
          // Lower short-circuit logic to branches; RHS is evaluated only when needed.
          const left = expression(node.left);
          const dest = temp("bool");
          const end = label();
          if (node.operator === "&&") {
            instructions.push({op:"copy",dest,value:boolean(false),span});
            instructions.push({op:"branchFalse",condition:left,target:end,span:node.left.span});
            const right=expression(node.right);
            instructions.push({op:"copy",dest,value:right,span});
          } else {
            const rhs = label();
            instructions.push({op:"copy",dest,value:boolean(true),span});
            instructions.push({op:"branchFalse",condition:left,target:rhs,span:node.left.span});
            instructions.push({op:"jump",target:end,span});
            instructions.push({op:"label",name:rhs,span});
            const right=expression(node.right);
            instructions.push({op:"copy",dest,value:right,span});
          }
          instructions.push({op:"label",name:end,span});
          return slot(dest);
        }
        const left = expression(node.left), right = expression(node.right);
        const dest = temp(types.get(key(span))!);
        instructions.push({op:"binary",dest,operator:node.operator,left,right,span});
        return slot(dest);
      }
    }
  }
  function statement(node: Statement): void {
    const span=node.span;
    switch(node.kind) {
      case "Declaration": {
        const value=expression(node.initializer);
        instructions.push({op:"copy",dest:lookup(declarations,key(node.nameSpan)),value,span});
        break;
      }
      case "Assignment": {
        const value=expression(node.value);
        instructions.push({op:"copy",dest:lookup(references,key(node.nameSpan)+":write"),value,span});
        break;
      }
      case "Print": {
        const value=expression(node.expression);
        instructions.push({op:"print",value,span});
        break;
      }
      case "Block": node.statements.forEach(statement); break;
      case "If": {
        const condition=expression(node.condition), otherwise=label();
        instructions.push({op:"branchFalse",condition,target:otherwise,span:node.condition.span});
        statement(node.thenBlock);
        if(node.elseBlock) {
          const end=label();
          instructions.push({op:"jump",target:end,span});
          instructions.push({op:"label",name:otherwise,span});
          statement(node.elseBlock);
          instructions.push({op:"label",name:end,span});
        } else instructions.push({op:"label",name:otherwise,span});
        break;
      }
      case "While": {
        const start=label(), end=label();
        instructions.push({op:"label",name:start,span});
        const condition=expression(node.condition);
        instructions.push({op:"branchFalse",condition,target:end,span:node.condition.span});
        statement(node.body);
        instructions.push({op:"jump",target:start,span});
        instructions.push({op:"label",name:end,span});
        break;
      }
    }
  }
  program.statements.forEach(statement);
  return {instructions,slots};
}
