import type { IRProgram, Instruction, Operand } from "../ir/types.ts";
import { formatInstruction } from "../ir/types.ts";

type Constant = Exclude<Operand, {kind:"slot"}>;
export interface OptimizationChange {
  technique: "Constant propagation" | "Constant folding" | "Branch simplification" | "Unreachable code elimination" | "Dead temporary elimination";
  before: string;
  after: string | null;
  span: Instruction["span"];
}
export interface OptimizationResult {
  program: IRProgram;
  changes: OptimizationChange[];
  beforeCount: number;
  afterCount: number;
}
const isConstant = (o: Operand): o is Constant => o.kind !== "slot";

function fold(operator: string, a: Constant, b?: Constant): Constant | undefined {
  const int = (x: bigint): Constant => ({kind:"int",value:String(x)});
  const bool = (x: boolean): Constant => ({kind:"bool",value:x});
  if (!b) {
    if(operator==="-" && a.kind==="int") return int(-BigInt(a.value));
    if(operator==="!" && a.kind==="bool") return bool(!a.value);
    return;
  }
  if (operator==="==" || operator==="!=") {
    if(a.kind!==b.kind) return;
    const equal = a.kind==="int" && b.kind==="int" ? BigInt(a.value)===BigInt(b.value) : a.value===b.value;
    return bool(operator==="==" ? equal : !equal);
  }
  if(a.kind!=="int" || b.kind!=="int") return;
  const x=BigInt(a.value), y=BigInt(b.value);
  switch(operator) {
    case "+": return int(x+y);
    case "-": return int(x-y);
    case "*": return int(x*y);
    case "/": if(y!==0n) return int(x/y); return;
    case "%": if(y!==0n) return int(x%y); return;
    case "<": return bool(x<y);
    case "<=": return bool(x<=y);
    case ">": return bool(x>y);
    case ">=": return bool(x>=y);
  }
}
function successors(instructions: Instruction[]): number[][] {
  const labels = new Map<string,number>();
  instructions.forEach((i,n)=>{if(i.op==="label") labels.set(i.name,n);});
  function target(name:string):number {
    const n=labels.get(name);
    if(n===undefined) throw new Error("Optimizer: unknown label "+name);
    return n;
  }
  return instructions.map((i,n)=>{
    const next=n+1<instructions.length?[n+1]:[];
    if(i.op==="jump") return [target(i.target)];
    if(i.op==="branchFalse") return [...new Set([...next,target(i.target)])];
    return next;
  });
}
function reads(i: Instruction): string[] {
  const operands: Operand[] = i.op==="copy"||i.op==="print"?[i.value]:i.op==="unary"?[i.operand]:i.op==="binary"?[i.left,i.right]:i.op==="branchFalse"?[i.condition]:[];
  return operands.flatMap(o=>o.kind==="slot"?[o.name]:[]);
}
function destination(i: Instruction): string | undefined {
  return i.op==="copy"||i.op==="unary"||i.op==="binary"?i.dest:undefined;
}
function same(a:Set<string>,b:Set<string>):boolean {return a.size===b.size && [...a].every(x=>b.has(x));}

export function optimizeIR(input:IRProgram):OptimizationResult {
  const changes:OptimizationChange[]=[];
  let instructions=input.instructions.slice();
  const temporaries=new Set(input.slots.filter(s=>s.sourceName===undefined).map(s=>s.name));
  function log(technique:OptimizationChange["technique"],before:Instruction,after:Instruction|null) {
    changes.push({technique,before:formatInstruction(before),after:after?formatInstruction(after):null,span:before.span});
  }
  // Repeat until convergence. Propagate constants only within basic blocks;
  // clearing facts at labels makes joins and loop back-edges conservative.
  for (;;) {
    const changesBefore=changes.length;
    const constants=new Map<string,Constant>();
    const propagated:Instruction[]=[];
    function replace(o:Operand):Operand {
      return o.kind==="slot"?(constants.get(o.name)??o):o;
    }
    for(const original of instructions) {
      let i=original;
      if(i.op==="label") constants.clear();
      switch(i.op) {
        case "copy": case "print": i={...i,value:replace(i.value)}; break;
        case "unary": i={...i,operand:replace(i.operand)}; break;
        case "binary": i={...i,left:replace(i.left),right:replace(i.right)}; break;
        case "branchFalse": i={...i,condition:replace(i.condition)}; break;
      }
      if(formatInstruction(i)!==formatInstruction(original)) log("Constant propagation",original,i);
      let result:Constant|undefined;
      if(i.op==="unary"&&isConstant(i.operand)) result=fold(i.operator,i.operand);
      if(i.op==="binary"&&isConstant(i.left)&&isConstant(i.right)) result=fold(i.operator,i.left,i.right);
      if(result && (i.op==="unary"||i.op==="binary")) {
        const next:Instruction={op:"copy",dest:i.dest,value:result,span:i.span};
        log("Constant folding",i,next);
        i=next;
      }
      const dest=destination(i);
      if(dest) {
        constants.delete(dest);
        if(i.op==="copy"&&isConstant(i.value)) constants.set(dest,i.value);
      }
      if(i.op==="branchFalse"&&i.condition.kind==="bool") {
        const next:Instruction|null=i.condition.value?null:{op:"jump",target:i.target,span:i.span};
        log("Branch simplification",i,next);
        constants.clear();
        if(next) propagated.push(next);
        continue;
      }
      propagated.push(i);
      if(i.op==="jump"||i.op==="branchFalse") constants.clear();
    }
    // Graph reachability from the entry, including both arms of unknown branches.
    const edges=successors(propagated);
    const reachable=new Set<number>();
    const work=propagated.length?[0]:[];
    while(work.length) {
      const n=work.pop()!;
      if(reachable.has(n)) continue;
      reachable.add(n);
      work.push(...edges[n]);
    }
    instructions=propagated.filter((i,n)=>{
      if(reachable.has(n)) return true;
      log("Unreachable code elimination",i,null);
      return false;
    });
    // Backward liveness over the instruction-level CFG, including loop edges.
    const flow=successors(instructions);
    const liveIn=instructions.map(()=>new Set<string>());
    const liveOut=instructions.map(()=>new Set<string>());
    let changed=true;
    while(changed) {
      changed=false;
      for(let n=instructions.length-1;n>=0;n--) {
        const out=new Set(flow[n].flatMap(next=>[...liveIn[next]]));
        const entry=new Set(out);
        const dest=destination(instructions[n]);
        if(dest) entry.delete(dest);
        reads(instructions[n]).forEach(x=>entry.add(x));
        if(!same(out,liveOut[n])||!same(entry,liveIn[n])) changed=true;
        liveOut[n]=out;
        liveIn[n]=entry;
      }
    }
    instructions=instructions.filter((i,n)=>{
      const dest=destination(i);
      // Preserve user-visible variables for debugger inspection. Never delete
      // potentially trapping division/remainder, even when the result is dead.
      const mayTrap=i.op==="binary"&&(i.operator==="/"||i.operator==="%")&&!(i.right.kind==="int"&&BigInt(i.right.value)!==0n);
      if(dest&&temporaries.has(dest)&&!liveOut[n].has(dest)&&!mayTrap) {
        log("Dead temporary elimination",i,null);
        return false;
      }
      return true;
    });
    if(changes.length===changesBefore) break;
  }
  return {program:{instructions,slots:input.slots.slice()},changes,beforeCount:input.instructions.length,afterCount:instructions.length};
}
