import {el,append,button,table,select} from "./dom.js";
import {createMachine,formatMachine} from "../src/compiler/target/machine.ts";
import {explain,slotName} from "./explain.ts";

const LIMIT=100000,SPEEDS=[["1200","Slow"],["600","Normal"],["150","Fast"]];
let program=null,machine=null,error=null,timer=null,speed=600;
export function stopPlaying(){clearInterval(timer);timer=null;}
function restart(steps=0){machine=createMachine(program);error=null;for(let i=0;i<steps;i++)machine.step();}
function advance(){
 if(machine.steps>=LIMIT){error="The stepper stops after 100,000 steps.";return;}
 try{machine.step();}catch(e){error=e.message;}
}
// follow(span,failed) marks the matching source text.
export function renderStepper(panel,target,follow,quote){
 if(program!==target){program=target;restart();}
 const first=button("Reset",()=>{stopPlaying();restart();update();}),back=button("← Back",()=>{stopPlaying();restart(machine.steps-1);update();}),
  next=button("Next →",()=>{stopPlaying();advance();update();},"primary"),play=button("Play",()=>{
   if(timer)stopPlaying();else timer=setInterval(()=>{advance();if(machine.halted||error)stopPlaying();update();},speed);
   update();
  });
 const pace=select("Speed",SPEEDS,speed,v=>{speed=+v;if(timer){stopPlaying();play.onclick();}});
 const say=el("div","step-say");say.setAttribute("role","status");
 const code=table(["PC","Instruction"],program.instructions.map((i,n)=>({cells:[n,formatMachine(i)]})),"code-table"),rows=[...code.children[0].children[1].children];
 code.className+=" step-code";
 const stack=el("div","step-stack"),memory=el("div"),output=el("div","execution-output");
 panel.append(append(el("div","tree-bar"),append(el("div","inline-control"),first,back,next,play),pace),say,
  append(el("div","step-grid"),append(el("div"),el("h3","","Program"),code),append(el("div"),el("h3","","Stack (top first)"),stack,el("h3","","Memory"),memory,el("h3","","Output"),output)));
 let changed=null;
 function update(){
  const done=machine.halted||!!error,i=program.instructions[machine.pc];
  first.disabled=back.disabled=machine.steps===0;next.disabled=play.disabled=done;play.textContent=timer?"Pause":"Play";
  say.className="step-say"+(error?" bad":"");
  say.textContent=error??(machine.halted?`Finished after ${machine.steps} steps.`:`Step ${machine.steps+1} · ${formatMachine(i)}: ${explain(i,program,machine.stack,machine.memory)}`);
  if(!machine.halted||error)say.append(el("small","",quote(program.instructions[error?machine.pc-1:machine.pc].span)));
  const current=error?machine.pc-1:machine.halted?-1:machine.pc;
  rows.forEach((r,n)=>{r.className=n===current?"step-now":"";});
  const row=rows[current];if(row&&code.clientHeight)code.scrollTop=row.offsetTop-code.clientHeight/2;
  stack.replaceChildren(...(machine.stack.length?[...machine.stack].reverse().map(v=>el("span","",String(v))):[el("i","","empty")]));
  const now=JSON.stringify([...machine.memory].map(([k,v])=>[k,String(v)])),before=new Map(changed?JSON.parse(changed):[]);
  memory.replaceChildren(machine.memory.size?table(["Slot","Name","Value"],[...machine.memory].sort((a,b)=>a[0]-b[0]).map(([k,v])=>({cells:[k,slotName(program,k),String(v)],cls:before.get(k)!==String(v)?"step-new":""}))):el("i","muted","empty"));
  changed=now;output.textContent=machine.output.slice(-200).join("\n")||"(no output yet)";
  follow(current>=0&&i?program.instructions[current].span:null,!!error);
 }
 update();
}
