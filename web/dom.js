import {layoutTree} from "./tree.ts";

export const $=id=>document.getElementById(id);
export const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
export function append(parent,...children){parent.append(...children.filter(Boolean));return parent;}
export function button(text,fn,cls="ghost"){const b=el("button",cls,text);b.dataset.key=text;b.onclick=fn;return b;}
export function toggle(text,on,fn){const b=button(text,fn,"ghost"+(on?" active":""));b.setAttribute("aria-pressed",String(on));return b;}
export function select(label,options,value,fn){
 const s=el("select");s.setAttribute("aria-label",label);s.dataset.key=label;
 s.append(...options.map(([v,text])=>{const o=el("option","",text);o.value=v;return o;}));
 s.value=String(value);s.onchange=()=>fn(s.value);return s;
}
export const svg=(tag,attrs)=>{const e=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
export const svgText=(x,y,text,cls="")=>{const t=svg("text",{x,y,class:cls,"text-anchor":"middle","dominant-baseline":"central"});t.textContent=text;return t;};

// One Tab stop per table or tree; arrow keys move inside it, Enter or Space selects.
export function roving(items){
 items.forEach((item,i)=>{
  item.setAttribute("tabindex",i?"-1":"0");
  item.addEventListener("keydown",e=>{
   if(e.key==="Enter"||e.key===" "){e.preventDefault();item.dispatchEvent(new MouseEvent("click",{bubbles:true}));return;}
   const to={ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i-1,ArrowLeft:i-1,Home:0,End:items.length-1}[e.key];
   if(to===undefined||!items[to])return;
   e.preventDefault();item.setAttribute("tabindex","-1");items[to].setAttribute("tabindex","0");items[to].focus();
  });
 });
}
// link(element,span) connects a row to the source; leave it out for tables without one.
export function table(headers,rows,cls="",link){
 const t=el("table",cls),head=el("thead"),tr=el("tr");
 headers.forEach(h=>tr.append(el("th","",h)));head.append(tr);t.append(head);
 const body=el("tbody");
 rows.forEach(r=>{const row=el("tr",r.cls??"");r.cells.forEach(c=>row.append(append(el("td"),c instanceof Node?c:document.createTextNode(String(c)))));if(link&&r.span)link(row,r.span);body.append(row);});
 roving([...body.children].filter(r=>r.dataset.start!==undefined));
 t.append(body);return append(el("div","table-wrap"),t);
}
export function drawTree(host,model,{zoom,label,link}){
 const {nodes,edges,width,height,box}=layoutTree(model),wrap=el("div","tree"),room=(host.clientWidth||width)-34;
 // Start readable; "Fit" shows the whole tree however small that makes it.
 const scale=zoom==="fit"?Math.min(1,room/width):zoom??Math.max(.7,Math.min(1,room/width));
 const root=svg("svg",{viewBox:`0 0 ${width} ${height}`,width:width*scale,height:height*scale,role:"group","aria-label":label});
 edges.forEach(e=>root.append(svg("line",{...e,class:"tree-edge"})));
 const items=nodes.map(({node,x,y,w})=>{
  const g=svg("g",{class:"tree-node tree-"+node.kind,role:link?"button":"img","aria-label":node.label+(node.span?", line "+node.span.line:"")});
  g.append(svg("rect",{x:x-w/2,y:y-box/2,width:w,height:box,rx:7}),svgText(x,y,node.label));
  return link?link(g,node.span):g;
 });
 root.append(...items);if(link)roving(items);wrap.append(root);host.append(wrap);
 if(wrap.scrollWidth>wrap.clientWidth)wrap.scrollLeft=nodes[0].x*scale-wrap.clientWidth/2;
 return scale;
}
export function zoomBar(scale,set){
 const bar=el("div","inline-control");
 [["−","Zoom out",()=>Math.max(.2,scale/1.25)],["Fit","Fit to width",()=>"fit"],["+","Zoom in",()=>Math.min(2.5,scale*1.25)]]
  .forEach(([text,label,next])=>{const b=button(text,()=>set(next()));b.setAttribute("aria-label",label);bar.append(b);});
 return bar;
}
// Redrawing replaces the buttons, so give keyboard focus back to the same one.
export function keepFocus(redraw){
 const key=document.activeElement?.dataset?.key;redraw();
 if(key)[...document.querySelectorAll("[data-key]")].find(e=>e.dataset.key===key)?.focus({preventScroll:true});
}
