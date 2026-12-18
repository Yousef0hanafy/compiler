import type { Span, ValueType } from "../ast/nodes.ts";
export type Operand =
  | { kind: "int"; value: string }
  | { kind: "bool"; value: boolean }
  | { kind: "slot"; name: string };

type InstructionBody =
  | { op: "copy"; dest: string; value: Operand }
  | { op: "unary"; dest: string; operator: string; operand: Operand }
  | { op: "binary"; dest: string; operator: string; left: Operand; right: Operand }
  | { op: "label"; name: string }
  | { op: "jump"; target: string }
  | { op: "branchFalse"; condition: Operand; target: string }
  | { op: "print"; value: Operand };

export type Instruction = InstructionBody & { span: Span };
export interface IRProgram {
  instructions: Instruction[];
  slots: { name: string; type: ValueType; sourceName?: string }[];
}

export function formatOperand(operand: Operand): string {
  return operand.kind === "slot" ? operand.name : String(operand.value);
}
export function formatInstruction(i: Instruction): string {
  const f = formatOperand;
  switch (i.op) {
    case "copy": return `${i.dest} = ${f(i.value)}`;
    case "unary": return `${i.dest} = ${i.operator}${f(i.operand)}`;
    case "binary": return `${i.dest} = ${f(i.left)} ${i.operator} ${f(i.right)}`;
    case "label": return i.name + ":";
    case "jump": return "goto " + i.target;
    case "branchFalse": return `ifFalse ${f(i.condition)} goto ${i.target}`;
    case "print": return "print " + f(i.value);
  }
}
