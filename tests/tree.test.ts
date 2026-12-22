import test from "node:test";
import assert from "node:assert/strict";
import {analyze} from "../src/compiler/index.ts";
import {astView,parseView,layoutTree,countNodes,type ViewNode} from "../web/tree.ts";

const shape=(n:ViewNode):string=>n.label+(n.children.length?`(${n.children.map(shape).join(" ")})`:"");
const statement=(source:string)=>analyze(source).ast.statements[0];
const parsed=(source:string)=>analyze(source).parseTree.children[0];

test("AST view puts operators above their operands",()=>{
  assert.equal(shape(astView(statement("int r = x + y * 2;"))),"int =(r +(x *(y 2)))");
});
test("AST view labels loop body and assignment target",()=>{
  assert.equal(shape(astView(statement("while (x < 3) { x = x + 1; }"))),"while(<(x 3) body(=(x +(x 1))))");
});
test("AST view separates then and else branches",()=>{
  assert.equal(shape(astView(statement("if (a) { print(1); } else { print(-b); }"))),"if(a then(print(1)) else(print(-(b))))");
});
test("parse view keeps every rule and token",()=>{
  const text=shape(parseView(parsed("print(1);"),false));
  assert.match(text,/^statement\(printStmt\(print \( expression\(logicalOr\(/);
  assert.match(text,/primary\(1\)/);
});
test("hiding single steps keeps all tokens in order",()=>{
  const leaves=(n:ViewNode):string[]=>n.children.length?n.children.flatMap(leaves):[n.label];
  const node=parsed("int r = (x + y) * 2;"),full=parseView(node,false),short=parseView(node,true);
  assert.deepEqual(leaves(short),leaves(full));
  assert.ok(countNodes(short)<countNodes(full));
});
test("layout centres parents, orders children and never overlaps a level",()=>{
  const {nodes,edges,width,height}=layoutTree(parseView(parsed("int result = x + y * (2 - z);"),false));
  const levels=new Map<number,typeof nodes>();
  for(const n of nodes){assert.ok(n.x-n.w/2>=0&&n.x+n.w/2<=width&&n.y<=height);levels.set(n.y,[...(levels.get(n.y)??[]),n]);}
  for(const row of levels.values()){row.sort((a,b)=>a.x-b.x);row.slice(1).forEach((n,i)=>assert.ok(n.x-n.w/2>row[i].x+row[i].w/2));}
  assert.equal(edges.length,nodes.length-1);
  assert.ok(edges.every(e=>e.y2>e.y1));
});
