export interface Sample { name:string; grammar:string; input:string }
// MiniLang in LL(1) form: each loop in the parser becomes a rule whose name ends with '.
export const MINILANG=`program → statements
statements → statement statements | ε
statement → type id = expression ; | id = expression ; | print ( expression ) ; | if ( expression ) block elsePart | while ( expression ) block | block
type → int | bool
elsePart → else block | ε
block → { statements }
expression → and or'
or' → || and or' | ε
and → equality and'
and' → && equality and' | ε
equality → relation equality'
equality' → == relation equality' | != relation equality' | ε
relation → term relation'
relation' → < term relation' | <= term relation' | > term relation' | >= term relation' | ε
term → factor term'
term' → + factor term' | - factor term' | ε
factor → unary factor'
factor' → * unary factor' | / unary factor' | % unary factor' | ε
unary → ! unary | - unary | primary
primary → num | true | false | id | ( expression )`;
export const SAMPLES:Record<string,Sample>={
  prefix:{name:"Exam: prefix notation",grammar:"S → + S S | * S S | a",input:"+a*aa"},
  ll1:{name:"Expressions, LL(1)",grammar:"E → T E'\nE' → + T E' | ε\nT → F T'\nT' → * F T' | ε\nF → ( E ) | id",input:"id + id * id"},
  recursive:{name:"Expressions, left-recursive",grammar:"E → E + T | T\nT → T * F | F\nF → ( E ) | id",input:"id + id * id"},
  ambiguous:{name:"Ambiguous expressions",grammar:"E → E + E | E * E | ( E ) | id",input:"id + id * id"},
  dangling:{name:"Dangling else",grammar:"S → if c then S | if c then S else S | x",input:"if c then if c then x else x"},
  minilang:{name:"MiniLang (this app)",grammar:MINILANG,input:"int id = id + num * num ; print ( id ) ;"},
};
