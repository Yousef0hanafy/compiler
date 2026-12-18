export type TokenType =
  | "KEYWORD" | "IDENTIFIER" | "INTEGER" | "BOOLEAN"
  | "OPERATOR" | "ASSIGN" | "LPAREN" | "RPAREN"
  | "LBRACE" | "RBRACE" | "SEMICOLON" | "EOF";

export interface Token {
  type: TokenType;
  lexeme: string;
  line: number;
  column: number;
  start: number;
  end: number; // Exclusive source offset.
}
