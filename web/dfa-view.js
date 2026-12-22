import {el,append,svg,svgText,table,button,select} from "./dom.js";
import {STATES,EDGES,runDfa} from "../src/compiler/lexer/dfa.ts";

const X=[56,300,520],ROW=50,at=(col,row)=>({x:X[col],y:36+row*ROW}),R=20;
const PLACE={q0:at(0,4),q1:at(1,0),q2:at(1,1),q3:at(1,2),q4:at(1,3),q6:at(1,4),q7:at(1,5),q8:at(1,6),q10:at(1,7),q11:at(1,8),q5:at(2,3.5),q9:at(2,6)};
function diagram(steps){
 const used=new Set(steps.map(s=>s.from+">"+s.to)),visited=new Set(["q0",...steps.map(s=>s.to)]),last=steps.at(-1)?.to;
 const root=svg("svg",{viewBox:"0 0 690 472",width:690,height:472,role:"img","aria-label":"DFA of the MiniLang tokens. The path is written above the diagram."});
 const defs=svg("defs",{});
 for(const cls of ["","on"]){const m=svg("marker",{id:"arrow"+cls,viewBox:"0 0 10 10",refX:9,refY:5,markerWidth:7,markerHeight:7,orient:"auto"});m.append(svg("path",{d:"M0 0L10 5L0 10z",class:"dfa-arrow "+cls}));defs.append(m);}
 root.append(defs);const labels=[];
 for(const e of EDGES){
  const a=PLACE[e.from],b=PLACE[e.to],on=used.has(e.from+">"+e.to)?"on":"";
  if(e.from===e.to){
   root.append(svg("path",{d:`M${a.x+16} ${a.y-13}C${a.x+62} ${a.y-32} ${a.x+62} ${a.y+32} ${a.x+17} ${a.y+13}`,class:"dfa-edge "+on,"marker-end":`url(#arrow${on})`}));
   const t=svgText(a.x+58,a.y,e.label,"dfa-label "+on);t.setAttribute("text-anchor","start");labels.push(t);continue;
  }
  const d=Math.hypot(b.x-a.x,b.y-a.y),ux=(b.x-a.x)/d,uy=(b.y-a.y)/d,r=STATES.find(s=>s.id===e.to).accepts?R+5:R+1;
  root.append(svg("line",{x1:a.x+ux*R,y1:a.y+uy*R,x2:b.x-ux*r,y2:b.y-uy*r,class:"dfa-edge "+on,"marker-end":`url(#arrow${on})`}));
  const k=e.from==="q0"?.72:.5;labels.push(svgText(a.x+(b.x-a.x)*k,a.y+(b.y-a.y)*k,e.label,"dfa-label "+on));
 }
 root.append(...labels);
 for(const s of STATES){
  const {x,y}=PLACE[s.id],g=svg("g",{class:"dfa-state"+(visited.has(s.id)?" on":"")+(s.id===last?" last":"")});
  if(s.accepts)g.append(svg("circle",{cx:x,cy:y,r:R+4}));
  g.append(svg("circle",{cx:x,cy:y,r:R}),svgText(x,y,s.id));root.append(g);
 }
 return append(el("div","tree"),root);
}
export function renderDfa(panel,source,tokens,index,choose,link){
 const real=tokens.filter(t=>t.type!=="EOF");
 if(!real.length){panel.append(el("div","empty","Write some code to follow a token through the DFA."));return;}
 const i=Math.min(index,real.length-1),token=real[i],run=runDfa(source,token.start);
 const bar=el("div","tree-bar"),prev=button("← Token",()=>choose(i-1)),next=button("Token →",()=>choose(i+1));
 prev.disabled=i===0;next.disabled=i===real.length-1;
 bar.append(select("Token to follow",real.map((t,n)=>[String(n),`${n}: ${t.lexeme}  (${t.type})`]),i,v=>choose(+v)),append(el("div","inline-control"),prev,next));
 const path=el("div","dfa-path");path.append(el("b","","q0"));
 run.steps.forEach(s=>path.append(el("span","dfa-char",s.char),el("b","",s.to)));
 path.append(el("span","dfa-result","accepts "+run.type));
 panel.append(bar,link(path,token),diagram(run.steps));
 panel.append(el("p","lead dfa-note","Double circles accept a token. The app's lexer is written by hand; this DFA has the same rules, and spaces are skipped before q0."));
 panel.append(el("h3","","States"),table(["State","Accepts","Meaning"],STATES.map(s=>({cells:[s.id,s.accepts||"—",s.meaning]}))));
 panel.append(el("h3","","Transitions"),table(["From","Input","To"],EDGES.map(e=>({cells:[e.from,e.label,e.to]}))));
}
