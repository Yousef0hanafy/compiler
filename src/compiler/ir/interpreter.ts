// Reference IR interpreter for validation, not the course's target computer.
// BigInt arithmetic intentionally leaves target word width unresolved.
import type { IRProgram, Operand } from "./types.ts";
import { RuntimeError } from "../runtime-error.ts";
type Value = bigint | boolean;
export function executeIR(program: IRProgram, maxSteps=100000): {output:string[]; steps:number; values:Record<string,string>} {
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw new Error("Invalid step limit.");
  const values=new Map<string,Value>();
  const labels=new Map<string,number>();
  const output:string[]=[];
  for(const [index,i] of program.instructions.entries()) {
    if(i.op==="label") {
      if(labels.has(i.name)) throw new Error("Duplicate label: "+i.name);
      labels.set(i.name,index);
    }
  }
  function read(o:Operand):Value {
    if(o.kind==="int") return BigInt(o.value);
    if(o.kind==="bool") return o.value;
    const value=values.get(o.name);
    if(value===undefined) throw new Error("Uninitialized slot: "+o.name);
    return value;
  }
  function int(v:Value):bigint { if(typeof v!=="bigint") throw new Error("Expected integer"); return v; }
  function bool(v:Value):boolean { if(typeof v!=="boolean") throw new Error("Expected boolean"); return v; }
  function target(name:string):number {const index=labels.get(name); if(index===undefined) throw new Error("Unknown label: "+name);return index;}
  let pc=0, steps=0;
  while(pc<program.instructions.length) {
    if(steps>=maxSteps) throw new RuntimeError("Execution step limit exceeded.",output);
    steps++;
    const i=program.instructions[pc++];
    try {
      switch(i.op) {
        case "label": break;
        case "copy": values.set(i.dest,read(i.value)); break;
        case "print": output.push(String(read(i.value))); break;
        case "jump": pc=target(i.target); break;
        case "branchFalse": if(!bool(read(i.condition))) pc=target(i.target); break;
        case "unary": {
          const v=read(i.operand);
          if(i.operator==="!") values.set(i.dest,!bool(v));
          else if(i.operator==="-") values.set(i.dest,-int(v));
          else throw new Error("Unknown unary operator");
          break;
        }
        case "binary": {
          const a=read(i.left), b=read(i.right);
          let v:Value;
          switch(i.operator) {
            case "+": v=int(a)+int(b); break;
            case "-": v=int(a)-int(b); break;
            case "*": v=int(a)*int(b); break;
            case "/": if(int(b)===0n) throw new Error("Division by zero"); v=int(a)/int(b); break;
            case "%": if(int(b)===0n) throw new Error("Modulo by zero"); v=int(a)%int(b); break;
            case "<": v=int(a)<int(b); break;
            case "<=": v=int(a)<=int(b); break;
            case ">": v=int(a)>int(b); break;
            case ">=": v=int(a)>=int(b); break;
            case "==": v=a===b; break;
            case "!=": v=a!==b; break;
            default: throw new Error("Unknown binary operator");
          }
          values.set(i.dest,v); break;
        }
      }
    } catch(error) {
      throw new RuntimeError(`${error instanceof Error ? error.message : String(error)} at line ${i.span.line}, column ${i.span.column}`,output,i.span);
    }
  }
  return {output,steps,values:Object.fromEntries(Array.from(values,([k,v])=>[k,String(v)]))};
}
