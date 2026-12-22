# CompilerLab — v1.0

Interactive MiniLang compiler course-project checkpoint. The hand-written lexer and recursive-descent parser are implemented, with a concrete parse tree and abstract syntax tree (AST). The semantic analyzer produces scopes, symbol tables, resolved references, expression types and diagnostics. TAC generation lowers valid programs and a reference IR interpreter validates behavior. The optimizer performs block-local constant propagation, constant folding, branch simplification, reachability analysis, and backward liveness to remove dead temporaries. The standalone browser workbench is implemented. The reference stack-VM target generator and emulator are implemented. The exact course-specific Simple Computer ISA remains unverified.

## Run
Install Node.js 24 or newer. No npm dependencies are required.

```bash
npm test
npm run demo
npm run demo -- examples/control-flow.mini
npm run build
node scripts/smoke-ui.mjs
```

The demo prints tokens, the concrete parse tree, AST JSON, and semantic results. Try `npm run demo -- examples/semantic-errors.mini` to see errors (nonzero exit is expected). It also prints TAC and executes it using a reference BigInt IR interpreter (not the Simple Computer simulator).

Open `dist/CompilerLab.html` in a modern desktop browser. It embeds the compiler modules and requires no server or external dependencies. The UI smoke test uses a DOM harness, not a real browser.

## Workbench features
- **Compiler:** seven stages with coloured source, marked errors, saved code and share links.
- **DFA:** follow any token through a DFA of the token rules (Lexer stage). The lexer itself is hand-written; a test checks that both agree.
- **Trees:** AST and parse tree drawn with branches (Parser stage).
- **Step by step:** run the stack VM one instruction at a time, forwards or backwards (Execution stage).
- **Grammar lab:** for any context-free grammar: derivations, parse trees, ambiguity, FIRST and FOLLOW, LL(1) table and steps, and left-recursion removal. Strings are limited to 40 symbols.
- Dark and light themes.

## Structure
- src/grammar/: grammar tools used by the Grammar lab.
- src/compiler/lexer/dfa.ts: the token rules as a DFA.
- docs/language-spec.md: language grammar, rules and semantics.
- src/compiler/lexer/: token types and tokenizer.
- src/compiler/ast/nodes.ts: AST types and source spans.
- src/compiler/parser/parser.ts: recursive descent and concrete parse tree.
- src/compiler/semantic/analyzer.ts: scope resolution, type checking, symbol table and diagnostics.
- src/compiler/ir/: typed three-address instructions, generator, formatter and reference interpreter.
- src/compiler/optimizer/: optimization engine and transformation log.
- src/compiler/target/: reference stack-machine generator and emulator.
- web/: responsive workbench HTML, CSS and browser logic.
- scripts/build.mjs: packages the real compiler into a standalone HTML file.
- dist/CompilerLab.html: offline workbench build.
- src/compiler/index.ts: integrated frontend API (`analyze` for syntax only; `compileFrontend` for all three phases).
- src/demo.ts: command-line demonstration.
- tests/: automated lexer and parser tests.
- examples/: sample programs.

## Parser design
Every grammar rule maps to a method. Expression grammar layers encode precedence; loops produce left-associative binary operators. The concrete parse tree preserves every consumed token. The AST removes punctuation and grammar wrappers but retains source spans. Integer literals remain strings until numeric width is decided for the target ISA.

Optimization preserves user-variable slots for debugger inspection and does not discard potentially trapping division/remainder. It uses the reference BigInt semantics; target-width semantics may require changes. Target: reference stack-machine ISA with memory slots, stack operations, arithmetic, jumps, printing and HALT. This is not the course Simple Computer ISA; replace the target backend when its specification becomes available. The final target code must use the course's Simple Computer architecture (ISA not provided yet).

## Deploy to Vercel
Use Node.js 24, run npm install and npm run build, deploy the dist directory. The root vercel.json configures the static build.
