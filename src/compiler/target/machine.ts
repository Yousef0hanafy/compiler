import type { Span } from "../ast/nodes.ts";
import type { IRProgram, Operand } from "../ir/types.ts";
import { RuntimeError } from "../runtime-error.ts";

// Reference stack VM: deliberately distinct from the unspecified course ISA.
type Op = "PUSHI"|"PUSHB"|"LOAD"|"STORE"|"ADD"|"SUB"|"MUL"|"DIV"|"MOD"|"NEG"|"NOT"|"LT"|"LE"|"GT"|"GE"|"EQ"|"NE"|"JMP"|"JZ"|"PRINT"|"HALT";
export interface MachineInstruction { op:Op; arg?:string|number|boolean; span:Span; irIndex:number }
export interface MachineProgram { instructions:MachineInstruction[]; slots:IRProgram["slots"] }
const binary:Record<string,Op>={"+":"ADD","-":"SUB","*":"MUL","/":"DIV","%":"MOD","<":"LT","<=":"LE",">":"GT",">=":"GE","==":"EQ","!=":"NE"};
export function generateTarget(ir:IRProgram):MachineProgram{
 const instructions:MachineInstruction[]=[];
 const labels=new Map<string,number>();
 const fixups:{index:number;target:string}[]=[];
 const slotIndex=new Map(ir.slots.map((s,n)=>[s.name,n]));
 function address(name:string){const n=slotIndex.get(name);if(n===undefined)throw Error("Unknown slot "+name);return n;}
 ir.instructions.forEach((i,irIndex)=>{
   const emit=(op:Op,arg?:MachineInstruction["arg"])=>instructions.push({op,arg,span:i.span,irIndex});
   function load(o:Operand){if(o.kind==="int")emit("PUSHI",o.value);else if(o.kind==="bool")emit("PUSHB",o.value);else emit("LOAD",address(o.name));}
   switch(i.op){
    case "label":labels.set(i.name,instructions.length);break;
    case "copy":load(i.value);emit("STORE",address(i.dest));break;
    case "unary":load(i.operand);emit(i.operator==="!"?"NOT":"NEG");emit("STORE",address(i.dest));break;
    case "binary":load(i.left);load(i.right);if(!binary[i.operator])throw Error("Unsupported operator");emit(binary[i.operator]);emit("STORE",address(i.dest));break;
    case "print":load(i.value);emit("PRINT");break;
    case "jump":case "branchFalse":
      if(i.op==="branchFalse")load(i.condition);
      fixups.push({index:instructions.length,target:i.target});emit(i.op==="jump"?"JMP":"JZ",0);break;
   }
 });
 instructions.push({op:"HALT",span:ir.instructions.at(-1)?.span??{start:0,end:0,line:1,column:1},irIndex:ir.instructions.length});
 for(const f of fixups){const pc=labels.get(f.target);if(pc===undefined)throw Error("Unknown label "+f.target);instructions[f.index].arg=pc;}
 return {instructions,slots:ir.slots};
}
export const formatMachine=(i:MachineInstruction)=>i.op+(i.arg===undefined?"":" "+String(i.arg));
type Value=bigint|boolean;
// One instruction at a time, so the workbench can show the stack and memory between steps.
export function createMachine(program:MachineProgram){
 const stack:Value[]=[],memory=new Map<number,Value>(),output:string[]=[];
 let pc=0,steps=0,halted=false;
 const pop=()=>{const v=stack.pop();if(v===undefined)throw Error("Stack underflow");return v;};
 const int=(v:Value)=>{if(typeof v!=="bigint")throw Error("Expected int");return v;};
 const bool=(v:Value)=>{if(typeof v!=="boolean")throw Error("Expected bool");return v;};
 function step(){
  if(halted)return;
  steps++;
  const i=program.instructions[pc++];if(!i)throw Error("Invalid program counter");
  try{
   switch(i.op){
    case "PUSHI":stack.push(BigInt(String(i.arg)));break;
    case "PUSHB":stack.push(Boolean(i.arg));break;
    case "LOAD":{const v=memory.get(Number(i.arg));if(v===undefined)throw Error("Uninitialized memory");stack.push(v);break;}
    case "STORE":memory.set(Number(i.arg),pop());break;
    case "NEG":stack.push(-int(pop()));break;
    case "NOT":stack.push(!bool(pop()));break;
    case "JMP":pc=Number(i.arg);break;
    case "JZ":if(!bool(pop()))pc=Number(i.arg);break;
    case "PRINT":output.push(String(pop()));break;
    case "HALT":halted=true;break;
    default:{const b=pop(),a=pop();switch(i.op){
      case "ADD":stack.push(int(a)+int(b));break;
      case "SUB":stack.push(int(a)-int(b));break;
      case "MUL":stack.push(int(a)*int(b));break;
      case "DIV":if(int(b)===0n)throw Error("Division by zero");stack.push(int(a)/int(b));break;
      case "MOD":if(int(b)===0n)throw Error("Modulo by zero");stack.push(int(a)%int(b));break;
      case "LT":stack.push(int(a)<int(b));break;
      case "LE":stack.push(int(a)<=int(b));break;
      case "GT":stack.push(int(a)>int(b));break;
      case "GE":stack.push(int(a)>=int(b));break;
      case "EQ":stack.push(a===b);break;
      case "NE":stack.push(a!==b);break;
      default:throw Error("Unknown instruction");
    }}
   }
  }catch(e){throw new RuntimeError(`${e instanceof Error?e.message:String(e)} at line ${i.span.line}, column ${i.span.column}`,output,i.span);}
 }
 return {step,stack,memory,output,get pc(){return pc;},get steps(){return steps;},get halted(){return halted;}};
}
export function executeTarget(program:MachineProgram,maxSteps=100000){
 const machine=createMachine(program);
 while(!machine.halted){
  if(machine.steps>=maxSteps)throw new RuntimeError("Target execution step limit exceeded.",machine.output);
  machine.step();
 }
 return {output:machine.output,steps:machine.steps,values:Object.fromEntries([...machine.memory].map(([index,v])=>[program.slots[index].name,String(v)])),stackDepth:machine.stack.length};
}
