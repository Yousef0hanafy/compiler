import type { MachineInstruction, MachineProgram } from "../src/compiler/target/machine.ts";

const SYMBOL:Record<string,string>={ADD:"+",SUB:"-",MUL:"*",DIV:"/",MOD:"%",LT:"<",LE:"<=",GT:">",GE:">=",EQ:"==",NE:"!="};
export const slotName=(program:MachineProgram,index:number)=>program.slots[index].sourceName??program.slots[index].name;

// What the next instruction is about to do, with the real values from the stack.
export function explain(i:MachineInstruction,program:MachineProgram,stack:readonly (bigint|boolean)[],memory:ReadonlyMap<number,bigint|boolean>):string {
  const top=stack.at(-1), under=stack.at(-2), slot=Number(i.arg);
  switch(i.op) {
    case "PUSHI": case "PUSHB": return `Push the value ${i.arg} on the stack.`;
    case "LOAD": return `Read ${slotName(program,slot)} from memory slot ${slot} (${memory.get(slot)}) and push it on the stack.`;
    case "STORE": return `Pop ${top} from the stack and store it in ${slotName(program,slot)}, memory slot ${slot}.`;
    case "NEG": return `Pop ${top} and push its negative.`;
    case "NOT": return `Pop ${top} and push the opposite.`;
    case "JMP": return `Jump to instruction ${i.arg}.`;
    case "JZ": return `Pop ${top}. ${top===false?`It is false, so jump to instruction ${i.arg}.`:"It is true, so continue with the next instruction."}`;
    case "PRINT": return `Pop ${top} and print it.`;
    case "HALT": return "Stop the program.";
    default: return `Pop ${top} and ${under}, then push the result of ${under} ${SYMBOL[i.op]} ${top}.`;
  }
}
