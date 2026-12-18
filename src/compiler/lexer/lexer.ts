import type { Token, TokenType } from "./token.ts";

const KEYWORDS = new Set(["int", "bool", "if", "else", "while", "print"]);
const BOOLEAN = new Set(["true", "false"]);
const TWO_CHAR = new Set(["==", "!=", "<=", ">=", "&&", "||"]);
const ONE_CHAR: Record<string, TokenType> = {
  "+": "OPERATOR", "-": "OPERATOR", "*": "OPERATOR",
  "/": "OPERATOR", "%": "OPERATOR", "!": "OPERATOR",
  "<": "OPERATOR", ">": "OPERATOR", "=": "ASSIGN",
  "(": "LPAREN", ")": "RPAREN", "{": "LBRACE", "}": "RBRACE",
  ";": "SEMICOLON",
};

export class LexicalError extends Error {
  readonly line: number;
  readonly column: number;

  constructor(message: string, line: number, column: number) {
    super(`${message} at line ${line}, column ${column}`);
    this.name = "LexicalError";
    this.line = line;
    this.column = column;
  }
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  let line = 1;
  let column = 1;

  const peek = (offset = 0) => source[index + offset] ?? "";

  function advance() {
    const c = source[index++];
    if (c === "\r") {
      if (peek() === "\n") index++;
      line++;
      column = 1;
    } else if (c === "\n") {
      line++;
      column = 1;
    } else {
      column++;
    }
    return c;
  }

  while (index < source.length) {
    const c = peek();
    if (/\s/.test(c)) {
      advance();
      continue;
    }
    if (c === "/" && peek(1) === "/") {
      while (index < source.length && peek() !== "\n" && peek() !== "\r") advance();
      continue;
    }
    const start = index;
    const tokenLine = line;
    const tokenColumn = column;

    function emit(type: TokenType) {
      tokens.push({ type, lexeme: source.slice(start, index), line: tokenLine,
        column: tokenColumn, start, end: index });
    }

    if (/[A-Za-z_]/.test(c)) {
      advance();
      while (/[A-Za-z0-9_]/.test(peek())) advance();
      const word = source.slice(start, index);
      emit(KEYWORDS.has(word) ? "KEYWORD" : BOOLEAN.has(word) ? "BOOLEAN" : "IDENTIFIER");
      continue;
    }

    if (/[0-9]/.test(c)) {
      while (/[0-9]/.test(peek())) advance();
      if (/[A-Za-z_]/.test(peek())) {
        throw new LexicalError("Invalid integer literal", tokenLine, tokenColumn);
      }
      emit("INTEGER");
      continue;
    }

    if (TWO_CHAR.has(c + peek(1))) {
      advance();
      advance();
      emit("OPERATOR");
      continue;
    }

    if (ONE_CHAR[c]) {
      advance();
      emit(ONE_CHAR[c]);
      continue;
    }

    throw new LexicalError(`Unexpected character '${c}'`, tokenLine, tokenColumn);
  }

  tokens.push({ type: "EOF", lexeme: "", line, column, start: index, end: index });
  return tokens;
}
