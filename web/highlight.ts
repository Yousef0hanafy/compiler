// Colours source text for the editor. Works on unfinished code, so it does not use the real lexer.
export interface Range { start:number; end:number }
export interface Piece { text:string; kind:string; error:boolean; traced:boolean }
const PATTERN=/(\/\/[^\r\n]*)|\b(int|bool|if|else|while|print)\b|\b(true|false)\b|\b([0-9]+)\b|([A-Za-z_][A-Za-z0-9_]*)|([-+*\/%=<>!&|]+)/g;
const KINDS=["comment","keyword","number","number","name","operator"];

export function colorize(source:string,errors:Range[]=[],trace:Range|null=null):Piece[] {
  const spans:{start:number;end:number;kind:string}[]=[];
  let last=0;
  for(const m of source.matchAll(PATTERN)) {
    if(m.index>last) spans.push({start:last,end:m.index,kind:"plain"});
    last=m.index+m[0].length;
    spans.push({start:m.index,end:last,kind:KINDS[m.slice(1).findIndex(g=>g!==undefined)]});
  }
  if(last<source.length) spans.push({start:last,end:source.length,kind:"plain"});
  const ranges=trace?[...errors,trace]:errors;
  const cuts=[...new Set(ranges.flatMap(r=>[r.start,r.end]))].sort((a,b)=>a-b);
  const covers=(r:Range,start:number,end:number)=>r.start<=start&&r.end>=end;
  return spans.flatMap(({start,end,kind})=>{
    const edges=[start,...cuts.filter(c=>c>start&&c<end),end];
    return edges.slice(1).map((to,i)=>({text:source.slice(edges[i],to),kind,
      error:errors.some(r=>covers(r,edges[i],to)),traced:!!trace&&covers(trace,edges[i],to)}));
  });
}

// An error at the end of input has no character of its own: mark the last visible one instead.
export function visibleRange(source:string,span:Range):Range {
  const end=Math.min(span.end,source.length);
  if(span.start<end&&source.slice(span.start,end).trim()) return {start:span.start,end};
  const last=source.slice(0,span.start).trimEnd().length;
  return {start:Math.max(0,last-1),end:last};
}
