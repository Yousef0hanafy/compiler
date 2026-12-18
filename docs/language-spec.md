# MiniLang — language specification (v1.0)

MiniLang is a small, case-sensitive, statically typed language designed to demonstrate compiler phases. The lexer, recursive-descent parser, and semantic analyzer implement the compiler frontend. Three-address code now lowers valid programs; optimization is implemented; target code follows.

## Language features planned
- Types: int (signed integer) and bool (true or false).
- Variables must be declared before use; declarations require initialization.
- Statements end with a semicolon, except control-flow blocks.
- Arithmetic: +, -, *, /, %; relational: <, <=, >, >=; equality: ==, !=; logical: !, &&, ||.
- Assignment uses =, not ==.
- If/else and while require parentheses and braces.
- print(expression); writes a value to the output.
- Lexical comments begin with // and continue to end of line.
- Identifiers use ASCII letters, digits and underscores, starting with a letter or underscore. Keywords are reserved.
- Integer literals are decimal nonnegative digit sequences. Negative values use unary minus. Integer range, overflow semantics, and target instruction mapping remain to be specified against the course ISA.
- Blocks introduce nested lexical scopes. For simplicity, redeclaration in the same scope is prohibited. Inner-block shadowing is allowed. A declaration becomes visible after its initializer, so an inner initializer may reference an outer binding of the same name.
- Condition expressions must be bool; arithmetic operates on int, logical operators on bool, relational operators on int, and equality on matching types. Division by zero is an execution error. Logical operators short-circuit; the reference IR interpreter uses arbitrary-precision integers and division truncates toward zero pending the target ISA specification.
- No implicit conversions, functions, strings or arrays in the first release.

## Example
```c
int x = 5;
int y = 3;
int result = x + y * 2;
print(result);
```

Expected output after full implementation: 11.

## Grammar (EBNF; implemented parser)

```ebnf
program     = { statement }, EOF ;
statement   = declaration | assignment | printStmt | ifStmt | whileStmt | block ;
declaration = type, IDENTIFIER, "=", expression, ";" ;
type        = "int" | "bool" ;
assignment  = IDENTIFIER, "=", expression, ";" ;
printStmt   = "print", "(", expression, ")", ";" ;
ifStmt      = "if", "(", expression, ")", block, [ "else", block ] ;
whileStmt   = "while", "(", expression, ")", block ;
block       = "{", { statement }, "}" ;

expression  = logicalOr ;
logicalOr   = logicalAnd, { "||", logicalAnd } ;
logicalAnd  = equality, { "&&", equality } ;
equality    = relation, { ("==" | "!="), relation } ;
relation    = term, { ("<" | "<=" | ">" | ">="), term } ;
term        = factor, { ("+" | "-"), factor } ;
factor      = unary, { ("*" | "/" | "%"), unary } ;
unary       = ("!" | "-"), unary | primary ;
primary     = INTEGER | "true" | "false" | IDENTIFIER | "(", expression, ")" ;
```

## Current completion
Lexer, recursive-descent parser with concrete parse tree and AST, and semantic analyzer with scoped symbol tables, expression types and symbol references. TAC generation and reference IR execution are implemented. Optimization is implemented; the browser workbench is implemented; a reference stack-VM target generator and execution engine are implemented; the particular course ISA is pending. Simple Computer ISA must be supplied before code generation.
