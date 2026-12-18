import type { Token, TokenType } from "../lexer/token.ts";
import type { Span, Expression, Statement, Block, Program, ValueType } from "../ast/nodes.ts";

export type ParseTree = { kind: "rule"; name: string; children: ParseTreeNode[]; span: Span };
export type ParseTreeNode = ParseTree | { kind: "token"; token: Token };
export interface ParseResult { ast: Program; parseTree: ParseTree }

function spanOf(first: Token, end = first.end): Span {
  return { start: first.start, end, line: first.line, column: first.column };
}

export class SyntaxError extends Error {
  readonly token: Token;
  constructor(message: string, token: Token) {
    super(`${message} at line ${token.line}, column ${token.column}`);
    this.name = "MiniLangSyntaxError";
    this.token = token;
  }
}

export class Parser {
  private position = 0;
  private readonly tokens: Token[];
  private readonly ruleStack: ParseTree[] = [];
  private root?: ParseTree;
  constructor(tokens: Token[]) {
    if (!tokens.length || tokens.at(-1)?.type !== "EOF" || tokens.slice(0, -1).some(t => t.type === "EOF")) {
      throw new Error("Parser requires a token stream ending in a single EOF.");
    }
    this.tokens = tokens;
  }

  private current(): Token { return this.tokens[Math.min(this.position, this.tokens.length - 1)]; }
  private spanFrom(start: Token): Span {
    return spanOf(start, this.position ? Math.max(start.start, this.tokens[this.position - 1].end) : start.end);
  }
  private take(): Token {
    const token = this.current();
    this.position++;
    this.ruleStack.at(-1)?.children.push({ kind: "token", token });
    return token;
  }
  private at(type: TokenType, lexeme?: string): boolean {
    return this.current().type === type && (lexeme === undefined || this.current().lexeme === lexeme);
  }
  private expect(type: TokenType, lexeme?: string): Token {
    if (!this.at(type, lexeme)) {
      const found = this.current().type === "EOF" ? "end of input" : `'${this.current().lexeme}'`;
      throw new SyntaxError(`Expected ${lexeme ? "'" + lexeme + "'" : type}, found ${found}`, this.current());
    }
    return this.take();
  }
  private rule<T>(name: string, parse: () => T): T {
    const start = this.current();
    const node: ParseTree = { kind: "rule", name, children: [], span: spanOf(start) };
    if (this.ruleStack.length) this.ruleStack.at(-1)!.children.push(node);
    else this.root = node;
    this.ruleStack.push(node);
    try {
      const result = parse();
      node.span = this.spanFrom(start);
      return result;
    } finally { this.ruleStack.pop(); }
  }

  parse(): ParseResult {
    if (this.position !== 0) throw new Error("Parser instances can parse only once.");
    const ast: Program = this.rule("program", () => {
      const start = this.current();
      const statements: Statement[] = [];
      while (!this.at("EOF")) statements.push(this.statement());
      this.expect("EOF");
      return { kind: "Program", statements, span: this.spanFrom(start) };
    });
    return { ast, parseTree: this.root! };
  }

  private statement(): Statement {
    return this.rule("statement", () => {
      const token = this.current();
      if (this.at("KEYWORD", "int") || this.at("KEYWORD", "bool")) return this.declaration();
      if (this.at("IDENTIFIER")) return this.assignment();
      if (this.at("KEYWORD", "print")) return this.printStatement();
      if (this.at("KEYWORD", "if")) return this.ifStatement();
      if (this.at("KEYWORD", "while")) return this.whileStatement();
      if (this.at("LBRACE")) return this.block();
      throw new SyntaxError("Expected statement", token);
    });
  }
  private declaration(): Statement {
    return this.rule("declaration", () => {
      const start = this.current();
      const valueType = this.rule("type", () => this.take().lexeme as ValueType);
      const name = this.expect("IDENTIFIER");
      this.expect("ASSIGN", "=");
      const initializer = this.expression();
      this.expect("SEMICOLON", ";");
      return { kind: "Declaration", valueType, name: name.lexeme, nameSpan: spanOf(name), initializer, span: this.spanFrom(start) };
    });
  }
  private assignment(): Statement {
    return this.rule("assignment", () => {
      const name = this.expect("IDENTIFIER");
      this.expect("ASSIGN", "=");
      const value = this.expression();
      this.expect("SEMICOLON", ";");
      return { kind: "Assignment", name: name.lexeme, nameSpan: spanOf(name), value, span: this.spanFrom(name) };
    });
  }
  private printStatement(): Statement {
    return this.rule("printStmt", () => {
      const start = this.expect("KEYWORD", "print");
      this.expect("LPAREN", "(");
      const expression = this.expression();
      this.expect("RPAREN", ")");
      this.expect("SEMICOLON", ";");
      return { kind: "Print", expression, span: this.spanFrom(start) };
    });
  }
  private ifStatement(): Statement {
    return this.rule("ifStmt", () => {
      const start = this.expect("KEYWORD", "if");
      this.expect("LPAREN", "(");
      const condition = this.expression();
      this.expect("RPAREN", ")");
      const thenBlock = this.block();
      let elseBlock: Block | undefined;
      if (this.at("KEYWORD", "else")) { this.take(); elseBlock = this.block(); }
      return { kind: "If", condition, thenBlock, elseBlock, span: this.spanFrom(start) };
    });
  }
  private whileStatement(): Statement {
    return this.rule("whileStmt", () => {
      const start = this.expect("KEYWORD", "while");
      this.expect("LPAREN", "(");
      const condition = this.expression();
      this.expect("RPAREN", ")");
      const body = this.block();
      return { kind: "While", condition, body, span: this.spanFrom(start) };
    });
  }
  private block(): Block {
    return this.rule("block", () => {
      const start = this.expect("LBRACE", "{");
      const statements: Statement[] = [];
      while (!this.at("RBRACE") && !this.at("EOF")) statements.push(this.statement());
      this.expect("RBRACE", "}");
      return { kind: "Block", statements, span: this.spanFrom(start) };
    });
  }

  private expression(): Expression { return this.rule("expression", () => this.logicalOr()); }

  // Each layer consumes a tighter-binding subexpression first,
  // then folds same-precedence operators left-to-right.
  private binaryRule(name: string, next: () => Expression, operators: string[]): Expression {
    return this.rule(name, () => {
      let left = next();
      while (this.at("OPERATOR") && operators.includes(this.current().lexeme)) {
        const operator = this.take().lexeme;
        const right = next();
        left = { kind: "BinaryExpression", operator, left, right,
          span: { ...left.span, end: right.span.end } };
      }
      return left;
    });
  }
  private logicalOr(): Expression { return this.binaryRule("logicalOr", () => this.logicalAnd(), ["||"]); }
  private logicalAnd(): Expression { return this.binaryRule("logicalAnd", () => this.equality(), ["&&"]); }
  private equality(): Expression { return this.binaryRule("equality", () => this.relation(), ["==", "!="]); }
  private relation(): Expression { return this.binaryRule("relation", () => this.term(), ["<", "<=", ">", ">="]); }
  private term(): Expression { return this.binaryRule("term", () => this.factor(), ["+", "-"]); }
  private factor(): Expression { return this.binaryRule("factor", () => this.unary(), ["*", "/", "%"]); }
  private unary(): Expression {
    return this.rule("unary", () => {
      if (this.at("OPERATOR", "!") || this.at("OPERATOR", "-")) {
        const op = this.take();
        const operand = this.unary();
        return { kind: "UnaryExpression", operator: op.lexeme, operand, span: this.spanFrom(op) };
      }
      return this.primary();
    });
  }
  private primary(): Expression {
    return this.rule("primary", () => {
      const token = this.current();
      if (this.at("INTEGER")) {
        this.take(); return { kind: "IntegerLiteral", raw: token.lexeme, span: spanOf(token) };
      }
      if (this.at("BOOLEAN")) {
        this.take(); return { kind: "BooleanLiteral", value: token.lexeme === "true", span: spanOf(token) };
      }
      if (this.at("IDENTIFIER")) {
        this.take(); return { kind: "Identifier", name: token.lexeme, span: spanOf(token) };
      }
      if (this.at("LPAREN")) {
        const start = this.take();
        const inner = this.expression();
        this.expect("RPAREN", ")");
        return { ...inner, span: this.spanFrom(start) };
      }
      throw new SyntaxError("Expected expression", token);
    });
  }
}
export function parse(tokens: Token[]): ParseResult { return new Parser(tokens).parse(); }
