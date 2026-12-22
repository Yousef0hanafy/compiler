import test from "node:test";
import assert from "node:assert/strict";
import {compileTarget} from "../src/compiler/index.ts";
import {createMachine,executeTarget} from "../src/compiler/target/machine.ts";
import {explain} from "../web/explain.ts";

const program=(s:string)=>compileTarget(s).target!;
const loop="int x = 0;\nwhile (x < 3) { print(x * 2); x = x + 1; }\nprint(!(x == 3));\nprint(-x);";
test("stepping gives the same result as running",()=>{
  const p=program(loop),m=createMachine(p);while(!m.halted)m.step();
  const run=executeTarget(p);assert.deepEqual(m.output,run.output);assert.equal(m.steps,run.steps);assert.deepEqual(m.output,["0","2","4","false","-3"]);
  m.step();assert.equal(m.steps,run.steps);
});
test("the explanation of every step matches what the step does",()=>{
  const p=program(loop+"\nint q = 17;\nwhile (q > 5) { q = q % 7 + q / 9 - 1; }"),m=createMachine(p);
  while(!m.halted){
    const i=p.instructions[m.pc],text=explain(i,p,m.stack,m.memory),before=[...m.stack],pc=m.pc,printed=m.output.length;
    assert.doesNotMatch(text,/undefined|NaN/);m.step();
    const jump=text.match(/jump to instruction (\d+)/i);assert.equal(m.pc,jump?Number(jump[1]):pc+1);
    if(/print it/.test(text))assert.equal(m.output[printed],String(before.at(-1)));
    const math=text.match(/result of (\S+) (\S+) (\S+)\.$/);
    if(math){
      const [a,b]=[before.at(-2),before.at(-1)] as bigint[];assert.deepEqual([math[1],math[3]],[String(a),String(b)]);
      const value={"+":()=>a+b,"-":()=>a-b,"*":()=>a*b,"/":()=>a/b,"%":()=>a%b,"<":()=>a<b,">":()=>a>b,"==":()=>a===b}[math[2]]!();
      assert.equal(m.stack.at(-1),value);
    }
  }
});
