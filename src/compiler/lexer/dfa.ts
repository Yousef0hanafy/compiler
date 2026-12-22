import type { TokenType } from "./token.ts";

// The lexer is hand-written. This table is the same set of token rules as a DFA,
// for teaching; tests/dfa.test.ts checks that both split text in the same way.
export interface DfaState { id:string; accepts:string; meaning:string }
export interface DfaEdge { from:string; to:string; label:string; test:(c:string)=>boolean }
const letter=(c:string)=>/[A-Za-z_]/.test(c), digit=(c:string)=>/[0-9]/.test(c), is=(set:string)=>(c:string)=>c!==""&&set.includes(c);

export const STATES:DfaState[]=[
  {id:"q0",accepts:"",meaning:"Start"},
  {id:"q1",accepts:"IDENTIFIER",meaning:"Name; a keyword or true/false if the word is reserved"},
  {id:"q2",accepts:"INTEGER",meaning:"Whole number"},
  {id:"q3",accepts:"ASSIGN",meaning:"="},
  {id:"q4",accepts:"OPERATOR",meaning:"! < >"},
  {id:"q5",accepts:"OPERATOR",meaning:"Two-character operator"},
  {id:"q6",accepts:"",meaning:"One & so far"},
  {id:"q7",accepts:"",meaning:"One | so far"},
  {id:"q8",accepts:"OPERATOR",meaning:"/"},
  {id:"q9",accepts:"comment",meaning:"Comment, skipped"},
  {id:"q10",accepts:"OPERATOR",meaning:"+ - * %"},
  {id:"q11",accepts:"punctuation",meaning:"( ) { } ;"},
];
export const EDGES:DfaEdge[]=[
  {from:"q0",to:"q1",label:"letter, _",test:letter},
  {from:"q1",to:"q1",label:"letter, digit, _",test:c=>letter(c)||digit(c)},
  {from:"q0",to:"q2",label:"digit",test:digit},
  {from:"q2",to:"q2",label:"digit",test:digit},
  {from:"q0",to:"q3",label:"=",test:is("=")},
  {from:"q3",to:"q5",label:"=",test:is("=")},
  {from:"q0",to:"q4",label:"! < >",test:is("!<>")},
  {from:"q4",to:"q5",label:"=",test:is("=")},
  {from:"q0",to:"q6",label:"&",test:is("&")},
  {from:"q6",to:"q5",label:"&",test:is("&")},
  {from:"q0",to:"q7",label:"|",test:is("|")},
  {from:"q7",to:"q5",label:"|",test:is("|")},
  {from:"q0",to:"q8",label:"/",test:is("/")},
  {from:"q8",to:"q9",label:"/",test:is("/")},
  {from:"q9",to:"q9",label:"not newline",test:c=>c!==""&&c!=="\n"&&c!=="\r"},
  {from:"q0",to:"q10",label:"+ - * %",test:is("+-*%")},
  {from:"q0",to:"q11",label:"( ) { } ;",test:is("(){};")},
];
const RESERVED:Record<string,TokenType>={int:"KEYWORD",bool:"KEYWORD",if:"KEYWORD",else:"KEYWORD",while:"KEYWORD",print:"KEYWORD",true:"BOOLEAN",false:"BOOLEAN"};
const PUNCTUATION:Record<string,TokenType>={"(":"LPAREN",")":"RPAREN","{":"LBRACE","}":"RBRACE",";":"SEMICOLON"};

export interface DfaStep { from:string; char:string; to:string }
export interface DfaRun { steps:DfaStep[]; end:number; type:TokenType|"comment"|null }
// Longest match: keep moving while an edge fits, then look at the state we stopped in.
export function runDfa(source:string,start=0):DfaRun {
  const steps:DfaStep[]=[]; let state="q0", at=start;
  for(;;) {
    const c=source[at]??"", edge=EDGES.find(e=>e.from===state&&e.test(c));
    if(!edge) break;
    steps.push({from:state,char:c,to:edge.to}); state=edge.to; at++;
  }
  const text=source.slice(start,at), accepts=STATES.find(s=>s.id===state)!.accepts;
  // A number may not run into a name, so 12ab is an error and not two tokens.
  const type=!accepts||(state==="q2"&&letter(source[at]??""))?null
    :accepts==="punctuation"?PUNCTUATION[text]:accepts==="IDENTIFIER"?(Object.hasOwn(RESERVED,text)?RESERVED[text]:"IDENTIFIER"):accepts as TokenType|"comment";
  return {steps,end:at,type};
}
