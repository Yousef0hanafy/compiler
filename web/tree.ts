import type { Block, Expression, Program, Span, Statement } from "../src/compiler/ast/nodes.ts";
import type { ParseTreeNode } from "../src/compiler/parser/parser.ts";

// Drawing model shared by the AST and the parse tree.
export interface ViewNode { label:string; kind:"rule"|"operator"|"leaf"; span:Span; children:ViewNode[] }
export interface PlacedNode { node:ViewNode; x:number; y:number; w:number }
export interface TreeEdge { x1:number; y1:number; x2:number; y2:number }

const node=(label:string,kind:ViewNode["kind"],span:Span,children:ViewNode[]=[]):ViewNode=>({label,kind,span,children});
const blockView=(label:string,block:Block)=>node(label,"rule",block.span,block.statements.map(astView));

export function astView(n:Program|Statement|Expression):ViewNode {
  switch(n.kind) {
    case "Program": return node("program","rule",n.span,n.statements.map(astView));
    case "Block": return blockView("block",n);
    case "Declaration": return node(n.valueType+" =","operator",n.span,[node(n.name,"leaf",n.nameSpan),astView(n.initializer)]);
    case "Assignment": return node("=","operator",n.span,[node(n.name,"leaf",n.nameSpan),astView(n.value)]);
    case "Print": return node("print","rule",n.span,[astView(n.expression)]);
    case "While": return node("while","rule",n.span,[astView(n.condition),blockView("body",n.body)]);
    case "If": return node("if","rule",n.span,[astView(n.condition),blockView("then",n.thenBlock),
      ...(n.elseBlock?[blockView("else",n.elseBlock)]:[])]);
    case "BinaryExpression": return node(n.operator,"operator",n.span,[astView(n.left),astView(n.right)]);
    case "UnaryExpression": return node(n.operator,"operator",n.span,[astView(n.operand)]);
    case "Identifier": return node(n.name,"leaf",n.span);
    case "IntegerLiteral": return node(n.raw,"leaf",n.span);
    case "BooleanLiteral": return node(String(n.value),"leaf",n.span);
  }
}

// hideSingle skips a rule whose only child is another rule (expression → logicalOr → …).
export function parseView(n:ParseTreeNode,hideSingle:boolean):ViewNode {
  if(n.kind==="token") return node(n.token.lexeme||"EOF","leaf",n.token);
  if(hideSingle) while(n.children.length===1&&n.children[0].kind==="rule") n=n.children[0];
  return node(n.name,"rule",n.span,n.children.map(c=>parseView(c,hideSingle)));
}

export const countNodes=(n:ViewNode):number=>1+n.children.reduce((sum,c)=>sum+countNodes(c),0);

const CHAR=8, PAD=22, GAP=14, LEVEL=64, BOX=28, MARGIN=16;
export function layoutTree(root:ViewNode) {
  const nodes:PlacedNode[]=[], edges:TreeEdge[]=[], widths=new Map<ViewNode,number>();
  const own=(n:ViewNode)=>Math.max(30,n.label.length*CHAR+PAD);
  const below=(n:ViewNode)=>n.children.reduce((sum,c)=>sum+widths.get(c)!,0)+GAP*Math.max(0,n.children.length-1);
  function measure(n:ViewNode) { n.children.forEach(measure); widths.set(n,Math.max(own(n),below(n))); }
  let bottom=0;
  function place(n:ViewNode,left:number,y:number):PlacedNode {
    // Each subtree owns a column at least as wide as its label, so nothing can overlap.
    let cursor=left+(widths.get(n)!-below(n))/2;
    const kids=n.children.map(c=>{const p=place(c,cursor,y+LEVEL);cursor+=widths.get(c)!+GAP;return p;});
    const w=own(n), middle=kids.length?(kids[0].x+kids.at(-1)!.x)/2:left+widths.get(n)!/2;
    const x=Math.min(Math.max(middle,left+w/2),left+widths.get(n)!-w/2);
    const placed={node:n,x,y,w};
    nodes.push(placed); bottom=Math.max(bottom,y+BOX/2);
    kids.forEach(k=>edges.push({x1:x,y1:y+BOX/2,x2:k.x,y2:k.y-BOX/2}));
    return placed;
  }
  measure(root); place(root,MARGIN,MARGIN+BOX/2);
  nodes.sort((a,b)=>a.y-b.y||a.x-b.x);
  return {nodes,edges,width:widths.get(root)!+2*MARGIN,height:bottom+MARGIN,box:BOX};
}
